/**
 * Opens the built room the way a visitor does, once with a software GPU and once with WebGPU switched off.
 *   npm run build -w @nepenthe/swarm-school && npm run acceptance -w @nepenthe/swarm-school
 *   --shots <folder> keeps pictures of what it saw
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Page } from 'playwright-core';
import type { Room } from '../../packages/swarm-school/room/main.ts';
import { withBrowser, type Serve } from './browser.ts';

declare const room: Room;
/** Counted before the page's own code runs: work given to the GPU, threads started, and messages to them. */
declare const sent: { gpu: number; threads: number; messages: number };

const { values: { shots } } = parseArgs({ options: { shots: { type: 'string' } } });
if (shots) mkdirSync(shots, { recursive: true });
const home = fileURLToPath(new URL('../../public', import.meta.url)), PATH = '/play/swarm-school/', TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css' };
const serve: Serve = (path) => { const file = join(home, path.endsWith('/') ? `${path}index.html` : path); return path.startsWith(PATH) && existsSync(file) ? { type: TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream', body: readFileSync(file) } : path === '/favicon.ico' ? { type: 'image/x-icon', body: '' } : null; };

const watch = () => {
  const counts = { gpu: 0, threads: 0, messages: 0 };
  Object.assign(globalThis, { sent: counts });
  if (globalThis.GPUQueue) { const { submit } = GPUQueue.prototype; GPUQueue.prototype.submit = function (work) { counts.gpu++; return submit.call(this, work); }; }
  const { Worker: Thread } = globalThis;
  globalThis.Worker = class extends Thread { constructor(...from: ConstructorParameters<typeof Worker>) { super(...from); counts.threads++; } override postMessage(message: unknown) { counts.messages++; super.postMessage(message); } } as typeof Worker;
};
/** How much of the field is painted, as a share, and a picture of it. A GPU's canvas can only be read in the same breath as it is drawn. */
const look = async (page: Page, name: string, flat = true): Promise<number> => {
  const { inked, solid, picture } = await page.evaluate(() => {
    const [gpu, plain] = [document.querySelector<HTMLCanvasElement>('#gpu')!, document.querySelector<HTMLCanvasElement>('#plain')!], from = gpu.hidden ? plain : gpu, copy = document.createElement('canvas'), pen = copy.getContext('2d')!;
    copy.width = from.width; copy.height = from.height;
    const { stage, lesson } = room;
    if (!gpu.hidden && stage.kind === 'gpu' && lesson?.replay) stage.field.again();
    pen.drawImage(from, 0, 0);
    // Only the part above the floor counts, because the floor is always there.
    const { data } = pen.getImageData(0, 0, copy.width, Math.floor(copy.height * 0.75)); let some = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 8) some++;
    const low = pen.getImageData(0, Math.floor(copy.height * 0.9), copy.width, 1).data, solid = low.every((v, i) => v === low[i % 4]) && low[3]! > 200;
    pen.globalCompositeOperation = 'destination-over'; pen.fillStyle = getComputedStyle(document.querySelector('#field')!).backgroundColor; pen.fillRect(0, 0, copy.width, copy.height);
    return { inked: some / (data.length / 4), solid, picture: copy.toDataURL('image/png') };
  });
  if (flat && !solid) throw new Error(`The floor has holes in it (${name}).`);
  if (shots) { writeFileSync(join(shots, `${name}-field.png`), Buffer.from(picture.split(',')[1]!, 'base64')); await page.screenshot({ path: join(shots, `${name}-page.png`), fullPage: true }); }
  return inked;
};
const quiet = (page: Page, time: number) => page.evaluate(async (t) => { const before = { ...sent }; await new Promise((go) => setTimeout(go, t)); return sent.gpu === before.gpu && sent.messages === before.messages; }, time);

// A picture is taken well before the end of a replay, because the next one begins with every creature at rest again.
async function visit(kind: 'gpu' | 'cpu'): Promise<string[]> {
  const lines: string[] = [], say = (ok: boolean, text: string) => lines.push(`${ok ? 'pass' : 'FAIL'}  ${kind === 'gpu' ? 'Software GPU' : 'No WebGPU'}: ${text}`);
  await withBrowser(serve, async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), wrong: string[] = [], away: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    page.on('request', (r) => { if (!r.url().startsWith(address) && !/^(data|blob):/.test(r.url())) away.push(r.url()); });
    await page.addInitScript(watch); await page.goto(address + PATH);
    await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');

    await page.waitForTimeout(700);
    const before = await page.evaluate(() => ({ ...sent })), still = await look(page, `${kind}-1-before`);
    say(!before.gpu && !before.threads && still > 0.0005, `before Play nothing runs, and a creature stands on its floor (${(100 * still).toFixed(1)}% of the field is inked)`);
    say((await page.textContent('#notice'))!.includes('processor') === (kind === 'cpu'), `the page says which engine it uses: "${(await page.textContent('#notice')) || 'nothing, because it is the usual one'}"`);

    // By keyboard alone.
    await page.keyboard.press('Tab');
    say(await page.evaluate(() => document.activeElement?.id === 'play'), 'the first stop of the Tab key is Play');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => room.lesson?.playing);
    await page.waitForFunction(() => room.lesson!.curve.length >= 3 && room.lesson!.showing!.at > 400 && room.lesson!.showing!.at < 700, undefined, { timeout: 60_000 });
    const running = await look(page, `${kind}-2-early`);
    say(running > still, `the replay is drawn (${(100 * running).toFixed(1)}% of the field is inked)`);
    await page.waitForFunction(() => room.lesson!.curve.some((g) => g.walking >= 0.5), undefined, { timeout: 150_000 });
    const curve = await page.evaluate(() => room.lesson!.curve.map((g) => g.median));
    say(curve.at(-1)! > curve[0]! + 2, `the curve rises: the middle of the swarm went from ${curve[0]!.toFixed(1)} to ${curve.at(-1)!.toFixed(1)} body lengths in ${curve.length} generations`);
    await page.waitForFunction(() => /Half the swarm walks/.test(document.querySelector('#spoken')!.textContent!), undefined, { timeout: 5000 });
    say(true, `a screen reader hears "${await page.textContent('#spoken')}"`);
    await page.waitForFunction(() => room.lesson!.proven !== null && room.lesson!.showing!.at > 500 && room.lesson!.showing!.at < 800, undefined, { timeout: 30_000 });
    say(await page.evaluate(() => room.lesson!.proven!.same), `the replay scored what the learner scored, to the bit. It reads "${await page.textContent('#counters')}" and "${await page.textContent('#showing')}"`);
    await look(page, `${kind}-3-walking`);

    const names = await page.locator('main').ariaSnapshot();
    say(['button "Pause"', 'slider "Replay generation'].every((n) => names.includes(n)) && !/^\s*- (button|slider|radio|img)\s*$/m.test(names), 'every control and picture has a name'); if (shots) writeFileSync(join(shots, `${kind}-names.txt`), names);

    // The timeline, by keyboard.
    await page.focus('#time'); await page.keyboard.press('Home');
    await page.waitForFunction(() => room.lesson!.showing!.generation === 1, undefined, { timeout: 10_000 });
    await page.waitForFunction(() => room.lesson!.proven!.generation === 1, undefined, { timeout: 20_000 });
    say(await page.evaluate(() => room.lesson!.proven!.same), 'the timeline goes back to generation 1, and it is the same generation 1');

    // Another floor, by keyboard: past the tilt, whose slider shows itself, and on to the steps.
    await page.focus('input[name=floor]:checked'); await page.keyboard.press('ArrowRight');
    const sloped = await page.locator('#tilt').isVisible();
    await page.keyboard.press('ArrowRight');
    const from = await page.evaluate(() => room.lesson!.floors.at(-1)!.from);
    await page.waitForFunction((g) => room.lesson!.showing!.generation >= g && room.lesson!.showing!.at > 500 && room.lesson!.showing!.at < 800, from, { timeout: 60_000 });
    const [last, first] = await page.evaluate((g) => [room.lesson!.curve[g - 2]!.walking, room.lesson!.curve[g - 1]!.walking], from), marked = (await page.textContent('#curve'))!.includes('Steps');
    say(sloped && marked && first! < last!, `steps are laid from generation ${from}, and the share that walks goes from ${Math.round(100 * last!)}% to ${Math.round(100 * first!)}%. The curve marks the change`);
    await look(page, `${kind}-4-steps`, false);
    await page.waitForFunction((g) => room.lesson!.proven!.generation >= g, from, { timeout: 20_000 });
    say(await page.evaluate(() => room.lesson!.proven!.same), 'the replay on the steps scored what the learner scored, to the bit');

    // Hidden, then shown, then paused.
    const hide = (hidden: boolean) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
    await hide(true); await page.waitForTimeout(300); const asleep = await quiet(page, 500);
    await hide(false); const awake = !(await quiet(page, 500));
    await page.focus('#play'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); const paused = await quiet(page, 500);
    await hide(true); await hide(false); const stays = await quiet(page, 500);
    say(asleep && awake && paused && stays, 'a hidden page stops and carries on when it is seen, a paused one stays paused, and neither sends anything');

    // The dial, where there is a choice.
    const swarms = await page.locator('input[name=swarm]').count();
    if (swarms > 1) {
      await page.focus('input[name=swarm]:checked'); await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => room.lesson!.generation === 1 && room.lesson!.planner.waiting === 0);
      say(true, `the dial offers ${swarms} swarms, and choosing another starts a new one`);
    }
    say(!wrong.length && !away.length, wrong.length || away.length ? `trouble: ${[...wrong, ...away].join(' | ')}` : 'no errors, and nothing was fetched from another site');

    if (kind === 'cpu') {
      const calm = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', colorScheme: 'dark' });
      await calm.goto(address + PATH); await calm.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); await calm.click('#play');
      await calm.waitForFunction(() => room.lesson?.showing && room.lesson.showing.at > 50);
      const seen = await calm.evaluate(async () => {
        const canvas = document.querySelector<HTMLCanvasElement>('#plain')!, pictures: { picture: string; ended: boolean }[] = [], from = performance.now();
        while (performance.now() - from < 8000) { await new Promise((go) => setTimeout(go, 100)); pictures.push({ picture: canvas.toDataURL(), ended: room.lesson!.showing!.at === 1000 }); }
        return { changes: pictures.filter((p, i) => i && p.picture !== pictures[i - 1]!.picture).length, wide: document.documentElement.scrollWidth, walked: room.lesson!.curve.length };
      });
      say(seen.changes >= 1 && seen.changes <= 6, `with reduced motion the field shows stills: ${seen.changes} pictures in 8 seconds`);
      say(seen.wide <= 390, 'nothing is wider than a phone');
      await look(calm, 'phone');
    }
  }, kind === 'gpu');
  return lines;
}

const began = performance.now(), lines = (await Promise.all([visit('gpu'), visit('cpu')])).flat();
console.log([...lines, `${((performance.now() - began) / 1000).toFixed(0)} seconds`].join('\n'));
process.exitCode = lines.some((l) => l.startsWith('FAIL')) ? 1 : 0;
