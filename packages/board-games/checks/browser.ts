/**
 * Drives the built page in a real browser. `BROWSER` picks chromium, firefox or webkit; CI runs all three.
 *
 *   node checks/browser.ts [part of a check's name]
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContextOptions, Page } from 'playwright-core';
import sharp from 'sharp';
import type { GameId } from '@nepenthe/board-core';
import { writeCube } from '../tests/cube.ts';
import { NAME, openSite } from './open.ts';
import { playOn, start } from './player.ts';

type Token = { side: 0 | 1; place: number; kind: string };
type Check = { here(): { now(): { tokens: Token[] }; moves(): number[]; cursor(): number; link(): string }; view(): string; room(): null | { where(p: number, high?: number): { x: number; y: number }; stats(): { frames: number; asleep: boolean; script: number; triangles: number; calls: number } }; setThemeId(id: string): void; setStone(id: string): void; setTable(id: GameId): void };
declare const check: Check;

const site = await openSite(), only = process.argv[2] ?? '', failed: string[] = [], numbers: Record<string, unknown> = {};
const jobs: [name: string, run: () => Promise<unknown>][] = [];
const test = (name: string, run: () => Promise<unknown>) => { if (name.includes(only)) jobs.push([name, run]); };
/** One page, closed afterwards, that must not raise an error. */
const on = async (query: string, options: BrowserContextOptions, run: (p: Page) => Promise<unknown>) => {
  const p = await site.page(query, options);
  try { await run(p); assert.deepEqual(p.errors, []); } finally { await p.context().close(); }
};
const quick = { reducedMotion: 'reduce' } as const, phone = (width: number, height: number): BrowserContextOptions => ({ viewport: { width, height }, hasTouch: true, ...(NAME === 'firefox' ? {} : { isMobile: true }) });
const THEMES = ['marble', 'wooden', 'precious-stones'], STONES = ['onyx', 'emerald', 'tiger'], GAMES: GameId[] = ['chess', 'checkers', 'backgammon'];
/** Waits for the 3D board. A page that settled for the flat one stops the check at once, with the browser's reason. */
const solid = async (p: Page) => {
  await p.waitForFunction(() => document.querySelector('main.solid') || check.view() === 'flat', null, { timeout: 60_000 });
  if (await p.evaluate(() => check.view() === 'flat')) throw new Error(`no 3D board: ${await p.evaluate(() => { const c = document.createElement('canvas'); let why = 'WebGL 2 works, so the fault is in the page'; c.addEventListener('webglcontextcreationerror', (e) => { why = (e as WebGLContextEvent).statusMessage; }); return c.getContext('webgl2') ? why : why.replace(/^WebGL 2 works.*/, 'no WebGL 2'); })}`);
};
/** Waits until the room has nothing left to draw. One drawing can take longer than a wait on a slow machine, so the count alone won't do. */
const still = async (p: Page) => { let last = -1; for (let i = 0; i < 150; i++) { const { frames, asleep } = await p.evaluate(() => check.room()!.stats()); if (asleep && frames === last) return frames; last = asleep ? frames : -1; await p.waitForTimeout(400); } throw new Error('the board never came to rest'); };

/**
 * Waits until the page has finished sliding and has shown the result. A window that Firefox takes to be behind another
 * one stops drawing, and then neither ever comes, so it is brought to the front first and asked for no longer than 5 s.
 */
const settled = async (p: Page) => {
  await p.bringToFront(); await p.waitForTimeout(100);
  const shown = await p.evaluate(() => Promise.race([
    (async () => { await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); return true; })(),
    new Promise<boolean>((late) => setTimeout(late, 5000, false)),
  ]));
  if (!shown) console.log('      (the window was not drawing, so this look is of the page as it stands)');
};

// A whole game with keys alone and the 3D board off. The bot's every answer must be the one worked out in Node, and
// switching the theme on the way must change none of them.
for (const [game, seed, you] of [['chess', 41, 0], ['checkers', 42, 1], ['backgammon', 43, 0]] as const)
  test(`${game} is played to its end by keyboard, with 3D off and the theme changing`, () => on(`?check&view=flat#${start(game, seed, 0, you)}`, quick, async (p) => {
    const { turns, moves, result } = await playOn(p, { game, seed, level: 0, you, between: async (n) => { if (n % 6 < 2) await p.evaluate((id) => check.setThemeId(id), THEMES[(n / 6 | 0) % 3]!); } });
    numbers[`${game}, whole game`] = { turns, reason: result?.reason };
    // The link of the finished game opens as the same game.
    const link = await p.evaluate(() => check.here().link());
    await on(`?check&view=flat#${link}`, quick, async (q) => { assert.deepEqual(await q.evaluate(() => check.here().moves()), moves); assert.ok(await q.evaluate(() => check.here().cursor()) < moves.length, 'a shared game starts from its beginning'); });
  }));
test('the stronger bots answer as they do in Node', async () => {
  await Promise.all(([['chess', 51, 0, 2], ['checkers', 52, 1, 3], ['backgammon', 53, 1, 2]] as const).map(([game, seed, you, level]) => on(`?check&view=flat#${start(game, seed, level, you)}`, quick, (p) => playOn(p, { game, seed, level, you, most: 12 }))));
});

test('pieces can be tapped and dragged on both boards', async () => {
  for (const view of ['flat', '3d']) await on(`?check&view=${view}&game=chess#${start('chess', 7, 0, 0)}`, quick, async (p) => {
    if (view === '3d') { await solid(p); await still(p); }
    const where = (n: number) => p.evaluate(([n, flat]) => { if (!flat) return check.room()!.where(n as number, check.here().now().tokens.some((t) => t.place === n) ? 0.6 : 0); const r = document.querySelector(`.slot:not([inert]) [data-place="${n}"]`)!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [n, view === 'flat'] as const);
    const e2 = await where(12), e4 = await where(28);
    await p.mouse.move(e2.x, e2.y); await p.mouse.down(); await p.mouse.move((e2.x + e4.x) / 2, (e2.y + e4.y) / 2, { steps: 4 }); await p.mouse.move(e4.x, e4.y, { steps: 4 }); await p.mouse.up();
    await p.waitForFunction(() => check.here().moves().length >= 2);
    const g1 = await where(6), f3 = await where(21);
    await p.mouse.click(g1.x, g1.y); await p.mouse.click(f3.x, f3.y);
    await p.waitForFunction(() => check.here().moves().length >= 4);
    // An illegal move puts the piece back and says why.
    for (const [from, to, says] of [[1, 32, /^A knight cannot make that move/], [0, 32, /^That piece has no legal move/]] as const) {
      const a = await where(from), b = await where(to);
      await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 6 }); await p.mouse.up();
      assert.equal(await p.evaluate(() => check.here().moves().length), 4);
      assert.match(await p.locator('.status p').innerText(), says);
    }
  });
});

test('a focused square never hides the piece on it', async () => {
  for (const [game, place] of [['chess', 12], ['checkers', 9], ['backgammon', 5]] as const) await on(`?check&view=flat&game=${game}`, quick, async (p) => {
    await p.waitForSelector('main.drawn'); await p.waitForLoadState('networkidle'); await settled(p); // the pictures arrive after the board
    const square = p.locator(`.slot:not([inert]) [data-place="${place}"]`), b = (await square.boundingBox())!;
    // The middle of the piece, well inside the ring that shows the focus.
    const piece = await p.evaluate((n) => { const all = check.here().now().tokens, r = document.querySelectorAll('.slot:not([inert]) .token')[all.findIndex((t) => t.place === n)]!.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, place);
    const look = async () => sharp(await p.screenshot({ clip: { x: piece.x - 5, y: piece.y - 5, width: 10, height: 10 } })).removeAlpha().raw().toBuffer();
    const before = await look();
    await square.focus(); await settled(p);
    assert.ok(await square.evaluate((e) => e.matches(':focus-visible')) && b.width > 20);
    assert.deepEqual(await look(), before, game);
  });
});

/** Lightness, 0 to 1, of the middle of every piece on a side, from a picture of the page. */
async function sides(p: Page, game: GameId, flat: boolean) {
  const at = await p.evaluate((flat) => check.here().now().tokens.filter((t) => t.place < 64).map((t) => { if (!flat) return { side: t.side, ...check.room()!.where(t.place) }; const r = document.querySelector(`.slot:not([inert]) [data-place="${t.place}"]`)!.getBoundingClientRect(); return { side: t.side, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), flat);
  const { data, info } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true }), all: [number[], number[]] = [[], []];
  const line = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  // The widest part of the body: low on a drawn chess piece, just above the foot of a standing one.
  const up = game === 'chess' ? (flat ? 20 : -14) : -2;
  for (const t of at) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const i = (Math.round(t.y + up + dy) * info.width + Math.round(t.x + dx)) * info.channels; all[t.side].push(0.2126 * line(data[i]!) + 0.7152 * line(data[i + 1]!) + 0.0722 * line(data[i + 2]!)); }
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  return (mean(all[0]) + 0.05) / (mean(all[1]) + 0.05);
}
for (const theme of THEMES) test(`${theme}: the two sides differ by 4.5 to 1 or more`, async () => {
  for (const view of ['flat', '3d']) await on(`?check&view=${view}&theme=${theme}&game=chess`, quick, async (p) => {
    for (const stone of theme === 'precious-stones' ? STONES : ['']) for (const game of ['chess', 'checkers'] as const) {
      await p.evaluate(([g, s]) => { check.setTable(g); if (s) check.setStone(s); }, [game, stone] as const);
      if (view === '3d') { await solid(p); await p.waitForLoadState('networkidle'); await still(p); } else { await p.waitForSelector('main.drawn'); await p.waitForLoadState('networkidle'); }
      await settled(p);
      const ratio = await sides(p, game, view === 'flat'), name = [theme, stone, game, view].filter(Boolean).join(', ');
      numbers[name] = +ratio.toFixed(1);
      assert.ok(ratio >= 4.5, `${name} is ${ratio.toFixed(2)} to 1`);
    }
  });
});

test('a still board draws nothing, and one drawing is light', () => on('?check&view=3d', {}, async (p) => {
  await solid(p);
  const n = await still(p);
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => check.room()!.stats().frames), n);
  const s = await p.evaluate(() => check.room()!.stats());
  numbers['chess in marble, one drawing'] = { triangles: s.triangles, calls: s.calls };
}));
test('the lift window replays by itself, without a bot, inside 2 ms of script a refresh', async () => {
  for (const game of GAMES) await on(`?check&lift&view=3d&game=${game}`, { viewport: { width: 360, height: 300 } }, async (p) => {
    let bots = 0; p.on('worker', () => bots++);
    await solid(p);
    const from = await p.evaluate(() => check.here().cursor());
    await p.waitForFunction((n) => check.here().cursor() >= n + 3, from);
    assert.equal(bots, 0);
    assert.ok(await p.evaluate(() => document.querySelector('aside')!.getBoundingClientRect().height === 0));
    if (NAME !== 'chromium') return;
    // Only the page's own work counts. This machine draws in software, and that wait would hide it.
    const c = await p.context().newCDPSession(p), frames = () => p.evaluate(() => check.room()!.stats().frames);
    await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 });
    const before = await frames(); await c.send('Profiler.start'); await p.waitForTimeout(5000);
    const { profile } = await c.send('Profiler.stop'), drawn = (await frames()) - before, names = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName]));
    const ms = profile.samples!.reduce((sum, id, i) => sum + (/^\((program|idle|root)\)$/.test(names.get(id)!) ? 0 : profile.timeDeltas![i]! / 1000), 0);
    // A second has 60 refreshes, whether or not there was anything to draw.
    numbers[`lift window, ${game}, script in ms`] = { 'each refresh': +(ms / 300).toFixed(2), 'each drawing': +(ms / drawn).toFixed(2) };
    assert.ok(drawn > 5 && ms / 300 < 2, `${ms.toFixed(0)} ms in 5 seconds over ${drawn} drawings`);
  });
});

test('cubes can stand in for the pieces with nothing changed outside a theme folder', async () => {
  const room = fileURLToPath(new URL('..', import.meta.url)), work = mkdtempSync(join(tmpdir(), 'cubes-')), themes = join(work, 'themes'), out = join(work, 'out');
  cpSync(join(room, 'themes'), themes, { recursive: true });
  mkdirSync(join(themes, 'marble/pieces/phone'), { recursive: true });
  for (const [name, high] of Object.entries({ king: 1.2, queen: 1.1, rook: 0.8, bishop: 0.9, knight: 0.9, pawn: 0.6, man: 0.2, crown: 0.4, checker: 0.2 })) writeCube(join(themes, `marble/pieces/${name}.glb`), { size: 0.6, high });
  execFileSync(process.execPath, [fileURLToPath(new URL('../../../node_modules/vite/bin/vite.js', import.meta.url)), 'build', '--logLevel', 'error'], { cwd: room, env: { ...process.env, THEMES_DIR: themes, OUT_DIR: out } });
  const cubes = await openSite(out);
  try {
    const p = await cubes.page('?check&view=3d', quick), before = await site.page('?check&view=3d', quick);
    for (const q of [p, before]) { await solid(q); await still(q); }
    const [a, b] = await Promise.all([p, before].map((q) => q.evaluate(() => check.room()!.stats().triangles)));
    assert.ok(a! < b! / 3, `${a} triangles with cubes, ${b} without`);
    if (process.env.PICTURES) await p.screenshot({ path: join(process.env.PICTURES, 'cubes.png') });
    // The game underneath is the same one.
    await p.evaluate(() => { const g = check.here() as never as { tap(n: number): boolean }; g.tap(12); g.tap(28); });
    await p.waitForFunction(() => check.here().moves().length >= 2);
    assert.deepEqual([...p.errors, ...before.errors], []);
    await before.context().close();
  } finally { await cubes.close(); rmSync(work, { recursive: true }); }
});

test('it fits phones 320 and 390 wide and small windows, in every game', async () => {
  for (const [w, h] of [[320, 568], [390, 844], [844, 390], [900, 620], [1200, 657]] as const) await on('?check&view=flat', w < 860 ? phone(w, h) : { viewport: { width: w, height: h } }, async (p) => {
    for (const theme of ['marble', 'precious-stones']) for (const game of GAMES) {
      await p.evaluate(([g, t]) => { check.setThemeId(t); check.setTable(g); }, [game, theme] as const);
      await p.waitForTimeout(700);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w, `${game} at ${w}`);
      const bad = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('header button, .hands button, aside button, label, input[type=range]')].filter((b) => b.offsetParent && !b.closest('[hidden]')).map((b) => ({ b, t: b.innerText, r: b.getBoundingClientRect(), wide: b.scrollWidth > b.clientWidth + 1 })).filter(({ b, r, wide, t }) => r.x < 0 || r.right > innerWidth + 0.5 || (t && r.height < 43.5) || wide || (b.parentElement!.closest('.choice') && r.right > b.closest('.choice')!.getBoundingClientRect().right + 1)).map((x) => `${x.t} ${JSON.stringify(x.r)}`));
      assert.deepEqual(bad, [], `${game} at ${w}`);
    }
  });
});
test('theme, stone, table and an unfinished game are still there after a reload', () => on(`?check&view=flat#${start('checkers', 9, 0, 1)}`, quick, async (p) => {
  await playOn(p, { game: 'checkers', seed: 9, level: 0, you: 1, most: 6 });
  await p.getByRole('radio', { name: 'Precious stones' }).click();
  await p.getByRole('radio', { name: 'Emerald' }).click();
  const moves = await p.evaluate(() => check.here().moves());
  await p.goto(site.root + '?check&view=flat');
  await p.waitForSelector('.board .place');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'precious-stones');
  assert.ok(await p.getByRole('radio', { name: 'Emerald' }).isChecked());
  assert.deepEqual((await p.evaluate(() => check.here().moves())).slice(0, moves.length), moves);
}));
test('a broken link says so and opens a fresh board', () => on(`?check&view=flat#${start('chess', 5, 1, 0).slice(0, 8)}`, {}, async (p) => {
  assert.match(await p.locator('.toast').innerText(), /link/i);
  assert.equal(await p.locator('.board .place').count() >= 64, true);
}));
if (NAME === 'chromium') test('the first move is possible within 2 seconds on a slow phone', async () => {
  const p = await site.blank(phone(390, 844)), c = await p.context().newCDPSession(p);
  await c.send('Network.enable');
  await c.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.addInitScript(() => { new MutationObserver((_, o) => { if (document.querySelector('.place[aria-label*="can move"]')) { (window as never as { ready: number }).ready = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await p.goto(site.root);
  await p.waitForFunction(() => (window as never as { ready?: number }).ready);
  const ms = Math.round(await p.evaluate(() => (window as never as { ready: number }).ready));
  numbers['first playable board on a slow phone, in ms'] = ms;
  await p.context().close();
  assert.ok(ms < 2000, `${ms} ms`);
});

const run = async ([name, job]: (typeof jobs)[number]) => {
  const t = Date.now();
  let clock: NodeJS.Timeout | undefined;
  const late = new Promise((_, no) => { clock = setTimeout(no, 300_000, new Error('gave up after 5 minutes')); });
  try { await Promise.race([job(), late]); console.log(`pass  ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
  catch (e) { failed.push(name); console.log(`FAIL  ${name}\n      ${(e as Error).message.split('\n').slice(0, 8).join('\n      ')}`); }
  finally { clearTimeout(clock); }
};
// The timed check runs alone at the end; the rest share the machine.
const timed = jobs.filter(([n]) => /2 seconds|2 ms/.test(n)), rest = jobs.filter((j) => !timed.includes(j));
await Promise.all(Array.from({ length: +(process.env.PAGES ?? 3) }, async () => { for (let j = rest.shift(); j; j = rest.shift()) await run(j); }));
for (const j of timed) await run(j);
await site.close();
console.log(JSON.stringify(numbers, null, 1));
if (process.env.NUMBERS) writeFileSync(process.env.NUMBERS, JSON.stringify(numbers, null, 2) + '\n');
if (failed.length) { console.log(`${failed.length} failed in ${NAME}`); process.exit(1); }
console.log(`All passed in ${NAME}.`);
