/**
 * Opens the built room the way a person does, and checks what they would see. One visit for each part of the page.
 *
 *   npm run visit -w @nepenthe/robot-school                      # every visit, in Chromium
 *   npm run visit -w @nepenthe/robot-school -- --visits record
 *   ROOM_AT=https://example.com npm run visit -w @nepenthe/robot-school -- --visits room,board   # the room that is online
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Browser, Page } from 'playwright-core';
import { episodeOf, LOOKS, onSmall, play, type Cast } from '../../packages/robot-school/core/feast/run.ts';
import { readLink } from '../../packages/robot-school/core/feast/link.ts';
import { HEAD, PART, thingAt } from '../../packages/robot-school/core/feast/world.ts';
import { shipped, shippedBig } from '../../packages/robot-school/scripts/golden.ts';
import type { Probe as RoomProbe } from '../../packages/robot-school/room/room.ts';
import { replay, type Demo } from '../../packages/robot-school/core/demo.ts';
import { nextMove, planner } from '../../packages/robot-school/core/planner.ts';
import { AT } from '../../packages/robot-school/core/world.ts';
import type { BenchResult } from '../../packages/robot-school/room/bench.ts';
import { withRoom, type BrowserName } from './browser.ts';
import { checkSet } from './check-human.ts';
import { flag } from './pool.ts';

type Probe = { world: number[]; state: string; kept: { warm: number; demos: Demo[] }; lesson: string };
/** Who plays in the room, on the small table and on the big ones. */
const cast: Cast = (m) => onSmall(m === 'planner' ? planner : shipped(m));
const look = (page: Page) => page.evaluate(() => { const r = (globalThis as unknown as { robotSchool: Probe }).robotSchool; return { world: r.world, state: r.state, warm: r.kept.warm, demos: r.kept.demos.length }; });

/** A scripted pointer: it asks the planner where to go, ten times a second, and moves the mouse there. */
async function push(page: Page, enough: (seen: Awaited<ReturnType<typeof look>>) => boolean, limit = 90000): Promise<void> {
  const box = (await page.locator('.table').boundingBox())!, to = (x: number, y: number) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  for (const end = Date.now() + limit; Date.now() < end;) {
    const seen = await look(page), w = Float64Array.from(seen.world);
    if (enough(seen)) return;
    if (seen.state === 'waiting') await to(w[AT.finger]!, w[AT.finger + 1]!);
    else if (seen.state !== 'over') await to(...nextMove(w, 1));
    await page.waitForTimeout(40);
  }
  throw new Error('The scripted pointer did not finish in time.');
}

const VISITS: Record<string, (browser: Browser, address: string) => Promise<void>> = {
  /** A pointer teaches by hand: the warm-ups are not kept, the rest are, they survive a reload, and the saved file replays. */
  async record(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }), wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.addInitScript(() => { if (!localStorage.getItem('robot-school.record')) localStorage.setItem('robot-school.record', JSON.stringify({ v: 1, warm: 4, layout: 50000, demos: [] })); });
    await page.goto(`${address}?record`);
    assert.match((await page.locator('.counts').textContent())!, /Warm-up 5 of 5/); assert.ok(await page.getByRole('button', { name: 'Save human.json' }).isDisabled());
    await push(page, (s) => s.warm === 5 && s.state === 'waiting');
    assert.match((await page.locator('.counts').textContent())!, /0 of 100 kept/);
    await push(page, (s) => s.demos === 2);
    await page.reload(); assert.equal((await look(page)).demos, 2, 'the browser kept them');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save human.json' }).click()]);
    const demos = JSON.parse(readFileSync((await file.path())!, 'utf8')) as Demo[];
    assert.deepEqual(checkSet(demos).dropped, []); assert.deepEqual(demos.map((d) => d.lesson), ['A', 'B']);
    for (const d of demos) assert.equal(replay(d), d.success_at, 'it replays to the same move');
    await page.getByRole('button', { name: 'Undo the last one' }).click(); assert.equal((await look(page)).demos, 1);
    const at = (await look(page)).world; await page.getByRole('button', { name: 'Skip this one' }).click(); assert.notDeepEqual((await look(page)).world, at);
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/record.png` });
    assert.deepEqual(wrong, []);
  },
  /** The bench measures, and this browser plays the same episodes as Node did. */
  async bench(browser, address) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }), wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message));
    await page.goto(`${address}?bench`);
    await page.waitForFunction(() => (globalThis as unknown as { robotSchool?: { bench: BenchResult } }).robotSchool?.bench.done, null, { timeout: 180000 });
    const { speeds, same, fast } = await page.evaluate(() => (globalThis as unknown as { robotSchool: { bench: BenchResult } }).robotSchool.bench), one = speeds.find((s) => s.steps === 4 && s.candidates === 30)!;
    console.log(`  thirty plans at 4 steps: ${one.ms.toFixed(1)} ms, slowest ${one.slowest.toFixed(1)}`);
    assert.ok(fast, 'the fast arithmetic runs'); assert.deepEqual(same, { flow: true, diffusion: true, regression: true, planner: true });
    assert.ok(one.ms < Number(flag('within') ?? 10), 'thirty plans are quick enough');
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/bench.png`, fullPage: true });
    assert.deepEqual(wrong, []);
  },
  /** The room: a full tray played to its end, another method, another number of steps, the fan, the keyboard and the three paces. */
  async room(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    const now = () => page.evaluate(() => { const r = (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool; return r && { ...r, world: [...r.world] }; }), until = async (what: string, is: (r: RoomProbe) => boolean, limit = 60000) => { for (const end = Date.now() + limit; Date.now() < end; await page.waitForTimeout(30)) { const r = await now(); if (r && is(r as unknown as RoomProbe)) return r; } throw new Error(`Never saw ${what}.`); };
    const pick = (name: string, of?: string) => (of ? page.getByRole('group', { name: of, exact: true }) : page).getByRole('radio', { name, exact: true }).check();
    await page.goto(address);
    await until('thirty plans', (r) => r.candidates === 30 && r.phase === 'thinking');
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/room.png` });
    await pick('Live'); await pick('Full tray');
    const end = await until('a full tray end', (r) => r.problem === 'D' && r.ended > 0); assert.ok(end.last!.success || end.last!.tipped || end.last!.moves === 300);
    // The page ends where the same episode ends in Node.
    assert.deepEqual(end.last, play(episodeOf({ problem: 'D', layout: end.layout, method: 'flow' }), cast));
    await pick('Slow'); await pick('Diffusion'); await until('diffusion', (r) => r.method === 'diffusion' && r.candidates === 30);
    await pick('16', 'Steps'); await until('sixteen steps', (r) => r.method === 'diffusion' && r.steps === 16);
    await pick('Plain regression'); await until('regression', (r) => r.method === 'regression' && r.candidates === 1); assert.ok(await page.getByRole('group', { name: 'Steps', exact: true }).getByRole('radio', { name: '4', exact: true }).isDisabled());
    // Committing to eight moves plays the same layout again, and ends where Node ends.
    await pick('8', 'Moves before it plans again'); await pick('Live'); const long = await until('a longer commitment', (r) => r.carries === 8 && r.last !== null && r.phase === 'over');
    assert.deepEqual(long.last, play(episodeOf({ problem: 'D', layout: long.layout, method: 'regression', carries: 8 }), cast)); await pick('1', 'Moves before it plans again'); await pick('Slow'); await until('a fresh plan every move', (r) => r.carries === 1);
    // By keyboard alone: back along the methods to flow matching, and one step at a time.
    await page.getByRole('radio', { name: 'Plain regression' }).focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await until('flow matching', (r) => r.method === 'flow');
    await page.getByRole('radio', { name: 'Slow' }).focus(); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    let drawn = -1, since = 0;
    const held = await until('a plan that is held, and half a second in which nothing is drawn', (r) => { if (r.drawn !== drawn) { drawn = r.drawn; since = Date.now(); } return r.phase === 'thinking' && Date.now() - since > 500; });
    await page.getByRole('slider').focus(); await page.keyboard.press('Home'); assert.match((await page.locator('.stepper output').textContent())!, /Pure noise/);
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/room-noise.png` });
    await page.getByRole('button', { name: 'Carry it out' }).press('Enter'); await until('the next plan', (r) => r.phase === 'thinking' && r.move === held.move + LOOKS);
    assert.match((await page.locator('#table-now').textContent())!, /^Move \d+ of 300\. The thali is/);
    const small = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); await small.goto(address); await small.waitForFunction(() => (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool?.phase === 'moving');
    assert.equal(await small.evaluate(() => document.documentElement.scrollWidth), 390, 'nothing hangs over the side of a phone'); if (flag('shots')) await small.screenshot({ path: `${flag('shots')}/room-phone.png` });
    assert.deepEqual(wrong, []);
  },
  /** Hands on the table: a tumbler dropped in the way, a thing dragged off, the same moment with another method, and a link that plays it all again in a fresh page. */
  async hands(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message));
    const probe = (p: Page) => p.evaluate(() => { const r = (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool; return r && { ...r, world: [...r.world] }; }) as Promise<unknown> as Promise<RoomProbe | null>;
    const until = async (p: Page, what: string, is: (r: RoomProbe) => boolean) => { for (const end = Date.now() + 60000; Date.now() < end; await p.waitForTimeout(20)) { const r = await probe(p); if (r && is(r)) return r; } throw new Error(`Never saw ${what}.`); };
    await page.goto(address); await until(page, 'the room', (r) => r.phase === 'moving');
    await page.getByRole('radio', { name: 'Thali', exact: true }).check(); await until(page, 'lesson A', (r) => r.problem === 'A' && r.move >= 2); await page.getByRole('radio', { name: 'Step by step', exact: true }).check();
    await page.getByRole('button', { name: 'Put a tumbler in the way' }).click(); const put = await until(page, 'a tumbler', (r) => r.changes === 1 && r.world[thingAt(2)]! > 0); assert.equal(put.why, 'something was moved');
    if (flag('shots')) { await page.waitForTimeout(400); await page.screenshot({ path: `${flag('shots')}/hands.png` }); }
    // Drag the thali a fifth of the table away.
    let box = (await page.locator('.table').boundingBox())!; const r = await until(page, 'a held table', (x) => x.phase === 'thinking'), tx = r.world[thingAt(0) + PART.x]!, ty = r.world[thingAt(0) + PART.y]!, gx = tx < 0.5 ? tx + 0.2 : tx - 0.2;
    await page.mouse.move(box.x + tx * box.width, box.y + ty * box.height); await page.mouse.down(); await page.mouse.move(box.x + gx * box.width, box.y + ty * box.height, { steps: 5 }); await page.mouse.up();
    const moved = await until(page, 'the thali somewhere else', (x) => x.changes === 2); assert.ok(Math.abs(moved.world[thingAt(0) + PART.x]! - gx) < 0.13);
    // The same moment with another method: the same table, and a different driver.
    await page.locator('.same').getByRole('button', { name: 'Plain regression' }).click(); const back = await until(page, 'regression at the same moment', (x) => x.method === 'regression'); assert.ok(back.move >= moved.move - 8 && back.changes === 2);
    // The table goes on while a hand holds the thali, and the whole of it is one thing in the link.
    await page.getByRole('radio', { name: 'Live', exact: true }).check(); box = (await page.locator('.table').boundingBox())!; const now = (await probe(page))!, at = (body: number, k: number) => now.world[body + k]! * box[k === 1 ? 'width' : 'height'] + (k === 1 ? box.x : box.y);
    await page.mouse.move(at(thingAt(0), 1), at(thingAt(0), 2)); await page.mouse.down(); await page.mouse.move(box.x + 0.5 * box.width, box.y + 0.5 * box.height, { steps: 5 }); const early = (await probe(page))!; await until(page, 'the robot going on', (x) => x.move >= early.move + 5 && x.changes === 3 && x.world[HEAD.finger] !== early.world[HEAD.finger]); await page.mouse.up();
    const end = await until(page, 'the end', (x) => x.last !== null && x.phase === 'over'), read = readLink(end.link); assert.ok(read.ok); assert.deepEqual(play(read.episode, cast), end.last, 'Node plays the link to the same end');
    // A fresh page, opened with the link.
    const fresh = await browser.newPage({ viewport: { width: 390, height: 844 } }); await fresh.goto(address + end.link); await until(fresh, 'the linked episode', (x) => x.problem === 'A'); await fresh.getByRole('radio', { name: 'Live', exact: true }).check();
    assert.deepEqual((await until(fresh, 'its end', (x) => x.last !== null)).last, end.last, 'the link plays the same episode in another page');
    // A broken link opens the room anyway, and says so.
    const broken = await browser.newPage(); await broken.goto(`${address}#e=${end.link.slice(3, 20)}`); await until(broken, 'a table', () => true); assert.match((await broken.locator('.says').textContent())!, /This link was cut short/);
    // Moving a thing with the keyboard alone.
    await broken.getByText('Move things with the keyboard').focus(); await broken.keyboard.press('Enter'); await until(broken, 'a move', (x) => x.move > 1); await broken.getByRole('combobox', { name: 'Which one' }).selectOption({ label: 'Thali' }); await broken.getByRole('button', { name: 'Move it' }).focus(); await broken.keyboard.press('ArrowUp'); await broken.keyboard.press('ArrowUp'); await broken.keyboard.press('Enter'); await until(broken, 'a change', (x) => x.changes === 1);
    assert.deepEqual(wrong, []);
  },
  /** Bigger tables and puzzles: a thing dragged on a table for two while the robot goes on, a link to it, a puzzle solved, and the fingertip led by hand. */
  async bigger(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message));
    const probe = (p: Page) => p.evaluate(() => { const r = (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool; return r && { ...r, world: [...r.world] }; }) as Promise<unknown> as Promise<RoomProbe | null>;
    const until = async (p: Page, what: string, is: (r: RoomProbe) => boolean) => { for (const end = Date.now() + 90000; Date.now() < end; await p.waitForTimeout(20)) { const r = await probe(p); if (r && is(r)) return r; } throw new Error(`Never saw ${what}.`); }, pick = (name: string) => page.getByRole('radio', { name, exact: true }).check();
    await page.goto(address); await until(page, 'the room', (r) => r.phase === 'moving');
    await pick('Table for two'); const two = await until(page, 'a table for two', (r) => r.problem === 'E' && r.move > 20); assert.ok(await page.getByRole('radio', { name: 'Fast', exact: true }).isChecked()); assert.equal(two.candidates, 30);
    // The spare tumbler comes down, and a thali is dragged to the middle while the robot goes on.
    await page.getByRole('button', { name: 'Put a tumbler in the way' }).click(); await until(page, 'a tumbler', (r) => r.changes === 1);
    const box = (await page.locator('.table').boundingBox())!, side = two.world[HEAD.side]!, now = (await probe(page))!, x = (v: number) => box.x + (v / side) * box.width, y = (v: number) => box.y + (v / side) * box.height;
    await page.mouse.move(x(now.world[thingAt(0) + PART.x]!), y(now.world[thingAt(0) + PART.y]!)); await page.mouse.down(); await page.mouse.move(x(side / 2), y(side / 2), { steps: 8 }); const early = (await probe(page))!; await until(page, 'the robot going on', (r) => r.move >= early.move + 8); await page.mouse.up();
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/table-for-two.png` });
    // The planner takes over, and the link plays all of it again in Node.
    await pick('Planner'); const end = await until(page, 'the end of it', (r) => r.last !== null && r.phase === 'over'), read = readLink(end.link); assert.ok(read.ok); assert.equal(end.last!.of, 8); assert.deepEqual(play(read.episode, (m) => shippedBig(m)), end.last, 'Node plays the link to the same end');
    // A puzzle, by the planner. Then the same one by hand: the fingertip goes where the pointer is.
    await pick('The narrow shelf'); const shelf = await until(page, 'the shelf solved', (r) => r.problem === 'K' && r.last !== null && r.phase === 'over' && r.last.of === 3); assert.ok(shelf.last!.success);
    await page.getByRole('button', { name: 'Try it yourself' }).click(); await until(page, 'the shelf again', (r) => r.move < 5 && r.phase === 'moving'); await page.mouse.move(box.x + 0.5 * box.width, box.y + 0.9 * box.height); const led = await until(page, 'the fingertip on its way', (r) => r.move > 25), far = (r: RoomProbe) => Math.hypot(r.world[HEAD.finger]! / r.world[HEAD.side]! - 0.5, r.world[HEAD.finger + 1]! / r.world[HEAD.side]! - 0.9);
    assert.ok(far(led) < 0.1 || far(led) < far(shelf), 'the fingertip follows the pointer'); await page.getByRole('button', { name: 'Let a method play' }).click(); await until(page, 'a method at work', (r) => r.candidates === 1 && r.move > 5);
    // The biggest one fits a phone.
    const small = await browser.newPage({ viewport: { width: 390, height: 844 } }); await small.goto(address); await until(small, 'the room on a phone', (r) => r.phase === 'moving'); await small.getByRole('radio', { name: 'Table for eight', exact: true }).check(); await until(small, 'a table for eight', (r) => r.problem === 'G' && r.move > 10); assert.equal(await small.evaluate(() => document.documentElement.scrollWidth), 390);
    if (flag('shots')) { await small.evaluate(() => scrollTo(0, 0)); await small.screenshot({ path: `${flag('shots')}/eight-phone.png` }); }
    assert.deepEqual(wrong, []);
  },
  /** The Board: it opens, every row has a dot for each network, layouts that nothing was taught on end here as their records say, and an episode from each gallery plays. The other three panels open too. */
  async board(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message));
    await page.goto(address); await page.waitForFunction(() => (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool?.phase === 'moving');
    await page.getByRole('radio', { name: 'Live', exact: true }).check(); const open = (name: string) => page.getByRole('button', { name, exact: true }).click();
    await open('Board'); await page.getByRole('heading', { name: 'How often does it set the whole tray?' }).waitFor();
    assert.ok(await page.locator('.strips .dot').count() > 100, 'a dot for every network');
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/board.png`, fullPage: true });
    for (const [method, lesson, layout] of [['flow', 'A', 7], ['regression', 'B', 3], ['planner', 'A', 2], ['diffusion', 'A', 11], ['planner', 'K', 4], ['flow', 'H', 2]] as const) {
      await page.locator('#board-method').selectOption(method); await page.locator('#board-lesson').selectOption(lesson); await page.locator('#board-layout').fill(String(layout));
      await open('Run it here'); await page.waitForFunction(() => /Here:|not play/.test(document.querySelector('.ran')!.textContent!), null, { timeout: 90000 });
      assert.match((await page.locator('.ran').textContent())!, /They agree to the last bit/, `${method} on layout ${layout} of lesson ${lesson}`);
    }
    // The first layout where the three end differently, played from its link.
    const told = (await page.locator('.kept li').first().textContent())!, tips = Number(/tips the tumbler at move (\d+)/.exec(told)![1]); await page.locator('.kept button').first().click();
    await page.waitForFunction(() => { const r = (globalThis as unknown as { robotSchool: RoomProbe }).robotSchool; return r.phase === 'over' && r.carries === 8; }, null, { timeout: 90000 });
    const { last } = await page.evaluate(() => { const { last } = (globalThis as unknown as { robotSchool: RoomProbe }).robotSchool; return { last }; }); assert.ok(last!.tipped > 0); assert.equal(last!.moves, tips);
    for (const name of ['Card', 'Trace', 'Ledger']) { await open(name); await page.locator('#panel h2', { hasText: name }).waitFor(); if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/${name.toLowerCase()}.png` }); }
    assert.deepEqual(wrong, []);
  },
  /** The recorded floor: one word in the setting file, and the room plays its recorded episodes and never fetches a network. */
  async recorded(browser, address) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), wrong: string[] = [], fetched: string[] = []; page.on('pageerror', (e) => wrong.push(e.message)); page.on('request', (r) => fetched.push(r.url()));
    await page.route('**/setting.json', (route) => route.fulfill({ json: { v: 1, level: 'recorded', thinking: 'live' } }));
    const probe = () => page.evaluate(() => { const r = (globalThis as unknown as { robotSchool: RoomProbe | null }).robotSchool; return r && { ...r, world: [...r.world] }; }), until = async (what: string, is: (r: RoomProbe) => boolean) => { for (const end = Date.now() + 60000; Date.now() < end; await page.waitForTimeout(30)) { const r = (await probe()) as unknown as RoomProbe | null; if (r && is(r)) return r; } throw new Error(`Never saw ${what}.`); };
    await page.goto(address); await until('twelve recorded plans', (r) => r.candidates === 12);
    assert.match((await page.locator('.recorded').textContent())!, /^Recorded on \d+ \w+ \d{4}\./); assert.ok(await page.getByRole('button', { name: 'Put a tumbler in the way' }).isHidden()); assert.ok(await page.getByRole('group', { name: 'Steps', exact: true }).getByRole('radio', { name: '4', exact: true }).isDisabled());
    await page.getByRole('radio', { name: 'Thali', exact: true }).check(); const end = await until('an end', (r) => r.problem === 'A' && r.last !== null && r.ended > 0 && r.phase === 'over');
    assert.deepEqual(end.last, play(episodeOf({ problem: 'A', layout: end.layout, method: 'flow' }), cast), 'the recording ends where the network would have');
    await page.getByRole('radio', { name: 'Plain regression' }).check(); await until('regression', (r) => r.method === 'regression' && r.candidates === 1);
    if (flag('shots')) await page.screenshot({ path: `${flag('shots')}/recorded.png` });
    assert.deepEqual(fetched.filter((u) => u.endsWith('.rsw')), []); assert.deepEqual(wrong, []);
  },
};

const chosen = flag('visits')?.split(',') ?? Object.keys(VISITS), name = (process.env['BROWSER'] ?? 'chromium') as BrowserName;
await withRoom(async (browser, address) => {
  const go = async (visit: string) => { const began = Date.now(); await VISITS[visit]!(browser, address); console.log(`${visit}: good, in ${((Date.now() - began) / 1000).toFixed(0)} seconds.`); };
  // The bench measures time, so it has the machine to itself.
  if (chosen.includes('bench')) await go('bench');
  await Promise.all(chosen.filter((v) => v !== 'bench').map(go));
}, { name });
