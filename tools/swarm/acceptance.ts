/**
 * Opens the built room the way a visitor does, once with a software GPU and once with WebGPU switched off.
 * A third visit draws a creature, races it and opens its link. A fourth finds the learner switched off. The next reads
 * every word on the page by day and by night, in every accent. Two open the Board and make one of its runs, on the twin
 * and on the software GPU. Two change the world while a swarm learns, two have creatures that eat, and two put hurdles
 * and bars in their way, each on both engines. One lets bodies evolve. The last one frames the room, as the site does,
 * and speaks to it.
 *   npm run build -w @nepenthe/swarm-school && npm run acceptance -w @nepenthe/swarm-school
 *   --shots <folder> keeps pictures of what it saw, and --visits gpu,cpu,draw,recorded,look,board,board-gpu,world,world-gpu,food,food-gpu,course,course-gpu,wall,site picks what to run
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Page } from 'playwright-core';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { floatsFromText } from '../../packages/swarm-school/core/bytes.ts';
import { EXAM, passes } from '../../packages/swarm-school/core/exam.ts';
import { FOOD } from '../../packages/swarm-school/core/food.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { HURDLES } from '../../packages/swarm-school/core/hurdles.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { worldOf } from '../../packages/swarm-school/core/world.ts';
import { ACCENTS, SIZE } from '../../packages/swarm-school/room/look.ts';
import type { Room } from '../../packages/swarm-school/room/main.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { raise } from '../../packages/swarm-school/twin/raise.ts';
import { BREED, Breeding, KINDS, lessonFor, seedOf } from '../../packages/swarm-school/zoo/breed.ts';
import { house, likeAnAnimal } from '../../packages/swarm-school/zoo/house.ts';
import { HURDLED, lessonId, type StoredLesson } from '../../packages/swarm-school/zoo/lesson.ts';
import { contrast, MIN_TEXT } from '../../src/lib/paint.ts';
import { words } from '../contrast.ts';
import { withBrowser, type Serve } from './browser.ts';

declare const room: Room;
/** Counted before the page's own code runs: work given to the GPU, threads started, and messages to them. */
declare const sent: { gpu: number; threads: number; messages: number };

const { values: { shots, visits } } = parseArgs({ options: { shots: { type: 'string' }, visits: { type: 'string', default: 'gpu,cpu,draw,recorded,look,board,board-gpu,world,world-gpu,food,food-gpu,course,course-gpu,wall,site' } } });
if (shots) mkdirSync(shots, { recursive: true });
const home = fileURLToPath(new URL('../../public', import.meta.url)), PATH = '/play/swarm-school/', TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', wasm: 'application/wasm' };
const serve: Serve = (path) => { const file = join(home, path.endsWith('/') ? `${path}index.html` : path); return path.startsWith(PATH) && existsSync(file) ? { type: TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream', body: readFileSync(file) } : path === '/favicon.ico' ? { type: 'image/x-icon', body: '' } : null; };

/** Milliseconds. A shared machine that also plays the part of a GPU can be ten times slower than a laptop, and draws a picture nine times a second at best. */
const PATIENCE = 120_000;
const watch = () => {
  const counts = { gpu: 0, threads: 0, messages: 0 };
  Object.assign(globalThis, { sent: counts });
  if (globalThis.GPUQueue) { const { submit } = GPUQueue.prototype; GPUQueue.prototype.submit = function (work) { counts.gpu++; return submit.call(this, work); }; }
  const { Worker: Thread } = globalThis;
  globalThis.Worker = class extends Thread { constructor(...from: ConstructorParameters<typeof Worker>) { super(...from); counts.threads++; } override postMessage(message: unknown) { counts.messages++; super.postMessage(message); } } as typeof Worker;
};
/** Prints each line as it is known, so that a visit that breaks off still leaves the ones before. */
const says = (who: string) => (ok: boolean, text: string): void => { if (!ok) process.exitCode = 1; console.log(`${ok ? 'pass' : 'FAIL'}  ${who}: ${text}`); };
/** How much of the field and of the swarm's strip is painted, as shares, and a picture of the two. Only what a visitor can see counts. A GPU's canvas can only be read in the same breath as it is drawn. */
const look = async (page: Page, name: string, flat = true): Promise<{ field: number; strip: number }> => {
  const { field, strip, solid, picture } = await page.evaluate(() => {
    const canvases = ['#plain', '#gpu', '#crowd'].map((id) => document.querySelector<HTMLCanvasElement>(id)!), [plain, gpu, crowd] = canvases as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement], seen = (c: HTMLCanvasElement) => c.checkVisibility(), { stage, lesson } = room;
    const both = document.createElement('canvas'); both.width = plain.width; both.height = plain.height + gpu.height; const all = both.getContext('2d')!; all.fillStyle = getComputedStyle(document.querySelector('main')!).backgroundColor; all.fillRect(0, 0, both.width, both.height);
    // Only the part above the floor counts, because the floor is always there.
    const read = (shown: HTMLCanvasElement[], down: number, above: number) => {
      const copy = document.createElement('canvas'), pen = copy.getContext('2d')!; copy.width = shown[0]?.width ?? 1; copy.height = shown[0]?.height ?? 1;
      for (const c of shown) pen.drawImage(c, 0, 0);
      const { data } = pen.getImageData(0, 0, copy.width, Math.max(1, Math.floor(copy.height * above))); let some = 0; for (let i = 3; i < data.length; i += 4) if (data[i]! > 8) some++;
      const low = pen.getImageData(0, Math.floor(copy.height * 0.95), copy.width, 1).data; all.drawImage(copy, 0, down);
      return { inked: some / (data.length / 4), solid: low.every((v, i) => v === low[i % 4]) && low[3]! > 200 };
    };
    if (seen(gpu) && stage.kind === 'gpu' && lesson?.replay) stage.field.again();
    const strip = read([gpu, crowd].filter(seen), plain.height, 0.8), field = read([plain].filter(seen), 0, 0.75);
    return { field: field.inked, strip: strip.inked, solid: field.solid && strip.solid, picture: both.toDataURL('image/png') };
  });
  if (shots) { writeFileSync(join(shots, `${name}-field.png`), Buffer.from(picture.split(',')[1]!, 'base64')); await page.screenshot({ path: join(shots, `${name}-page.png`), fullPage: true }); }
  if (flat && !solid) throw new Error(`The floor has holes in it (${name}).`);
  return { field, strip };
};
const quiet = (page: Page, time: number) => page.evaluate(async (t) => { const before = { ...sent }; await new Promise((go) => setTimeout(go, t)); return sent.gpu === before.gpu && sent.messages === before.messages; }, time);

// A picture is taken well before the end of a replay, because the next one begins with every creature at rest again.
async function visit(kind: 'gpu' | 'cpu'): Promise<void> {
  const say = says(kind === 'gpu' ? 'Software GPU' : 'No WebGPU');
  await withBrowser(serve, async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), wrong: string[] = [], away: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    page.on('request', (r) => { if (!r.url().startsWith(address) && !/^(data|blob):/.test(r.url())) away.push(r.url()); });
    await page.addInitScript(watch); await page.goto(address + PATH);
    await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');

    await page.waitForTimeout(700);
    const before = await page.evaluate(() => ({ ...sent })), still = await look(page, `${kind}-1-before`);
    say(!before.gpu && !before.threads && still.field > 0.0005 && still.strip > 0.0005, `before Play nothing runs, and a creature stands on its floor (${(100 * still.field).toFixed(1)}% of the field is inked)`);
    say((await page.textContent('#notice'))!.includes('processor') === (kind === 'cpu'), `the page says which engine it uses: "${(await page.textContent('#notice')) || 'nothing, because it is the usual one'}"`);

    // By keyboard alone.
    await page.keyboard.press('Tab');
    say(await page.evaluate(() => document.activeElement?.id === 'play'), 'the first stop of the Tab key is Play');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => room.lesson?.playing);
    await page.waitForFunction(() => (room.lesson?.curve.length ?? 0) >= 1 && room.lesson!.showing!.at > 400 && room.lesson!.showing!.at < 900, undefined, { timeout: PATIENCE });
    const running = await look(page, `${kind}-2-early`);
    say(running.field > 0.0005 && running.strip > still.strip, `the one that walks is seen on the field (${(100 * running.field).toFixed(1)}% of it is inked), and the swarm in its strip (${(100 * running.strip).toFixed(1)}%)`);
    // The dog has joints and lives like an animal, so 512 of them take 21 generations and each step costs more. The tent takes 5 of cheaper ones.
    await page.check('#zoo input[value=tent]'); await page.waitForFunction(() => room.lesson?.playing && room.lesson.curve.length < 3, undefined, { timeout: PATIENCE });
    // The learner gets a share of each frame, and a processor that plays the GPU spends most of a frame on drawing. So while the swarm learns to walk the window is small and nothing moves in it.
    await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 480, height: 480 });
    await page.waitForFunction(() => /a good walker/.test(document.querySelector('#spoken')!.textContent!), undefined, { timeout: 4 * PATIENCE }).catch(async (e: Error) => { throw new Error(`After ${await page.evaluate(() => (room.lesson?.curve.length ?? 0))} generations no champion is a good walker. ${e.message}`); });
    await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.setViewportSize({ width: 1280, height: 800 });
    const curve = await page.evaluate(() => room.lesson!.curve.map((g) => g.median));
    say(curve.at(-1)! > curve[0]! + 2, `the curve rises: the middle of the swarm went from ${curve[0]!.toFixed(1)} to ${curve.at(-1)!.toFixed(1)} body lengths in ${curve.length} generations`);
    const heard = (await page.textContent('#spoken'))!, exam = await page.evaluate((g) => room.lesson!.curve[g - 1]!.exam!, parseInt(heard.slice('Generation '.length)));
    say(passes(exam), `a champion passes the exam, up on ${exam.upright} of its ${EXAM.starts} starts and ${exam.lengths.toFixed(1)} body lengths far, and a screen reader hears "${heard}"`);
    await page.waitForFunction(() => room.lesson!.proven !== null && room.lesson!.showing!.at > 500 && room.lesson!.showing!.at < 800, undefined, { timeout: PATIENCE });
    say(await page.evaluate(() => room.lesson!.proven!.same), `the replay scored what the learner scored, to the bit. It reads "${await page.textContent('#counters')}" and "${await page.textContent('#showing')}"`);
    await look(page, `${kind}-3-walking`);
    // It measures a few generations at a time, and a graph has no line before one of them has a number.
    const drawn = await page.waitForFunction(() => room.gait.at?.generation === room.lesson!.showing!.generation && [...document.querySelectorAll('#graphs svg')].every((g) => (g.querySelector('path')?.getAttribute('d') ?? '').length > 20), undefined, { timeout: 10_000 }).then(() => true, () => false);
    say(drawn, `the gait is measured for the generation on screen, and all five graphs are drawn: "${await page.textContent('#gait-says')}"`);

    // Its test starts again with every generation, and the champion in front does not. It goes wherever its brain takes it, and that is backwards in a generation whose champion scored below 0, such as this lesson's 27th. So what counts is how far it gets from where it was, in 18 seconds of its life at most.
    const on = await page.evaluate(async () => {
      let last = room.walker.lengths, leap = 0, tests = 0, far = 0, { showing } = room.lesson!; const from = last, start = room.walker.at;
      while (tests < 1 || room.walker.at < start + 1500 || (far <= 4 && room.walker.at < start + 4500)) { await new Promise(requestAnimationFrame); const { lengths } = room.walker; leap = Math.max(leap, Math.abs(lengths - last)); last = lengths; far = Math.max(far, Math.abs(last - from)); if (room.lesson!.showing !== showing) { tests++; ({ showing } = room.lesson!); } }
      // A lamp is lit once it has passed the first 5 body lengths, and goes out if it comes back.
      return { far, leap, tests, lamps: Math.abs(last - 5) < 0.1 || (last > 5) === document.querySelectorAll('.bay.on').length > 0 };
    });
    say(on.far > 4 && on.leap < 0.6 && on.tests >= 1 && on.lamps, `the one in front walks on while the test starts again ${on.tests === 1 ? 'once' : `${on.tests} times`} around it: ${on.far.toFixed(1)} body lengths from where it was, and never more than ${on.leap.toFixed(2)} in one picture`);

    const names = await page.locator('main').ariaSnapshot();
    say(['button "Pause"', 'slider "Replay generation'].every((n) => names.includes(n)) && !/^\s*- (button|slider|radio|img)\s*$/m.test(names), 'every control and picture has a name'); if (shots) writeFileSync(join(shots, `${kind}-names.txt`), names);

    // The timeline, by keyboard.
    await page.focus('#time'); await page.keyboard.press('Home');
    await page.waitForFunction(() => room.lesson!.showing!.generation === 1, undefined, { timeout: 10_000 });
    await page.waitForFunction(() => room.lesson!.proven!.generation === 1, undefined, { timeout: PATIENCE });
    say(await page.evaluate(() => room.lesson!.proven!.same), 'the timeline goes back to generation 1, and it is the same generation 1');

    // One creature alone, by keyboard and then by hand. Its generation walks again, and scores what it scored before.
    await page.focus('#follow'); await page.keyboard.press('Enter');
    const held = await page.evaluate(() => ({ generation: room.lesson!.showing!.generation, solo: room.solo, focus: document.activeElement?.id }));
    await page.waitForFunction(() => room.lesson!.showing!.at > 900, undefined, { timeout: PATIENCE }); await page.waitForFunction(() => room.lesson!.showing!.at > 200 && room.lesson!.showing!.at < 700, undefined, { timeout: PATIENCE });
    const inkOf = (id: string) => page.evaluate((c) => { const canvas = document.querySelector<HTMLCanvasElement>(c)!, { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height); return data.some((v, i) => i % 4 === 3 && v > 200); }, id);
    const again = await page.evaluate(() => room.lesson!.showing!.generation), traced = await inkOf('#traces'), alone = await page.textContent('#solo-says'); if (shots) await page.screenshot({ path: join(shots, `${kind}-solo.png`), fullPage: true });
    await page.click('#back'); const free = await page.evaluate(() => room.solo === null && !room.lesson!.held && document.activeElement?.id === 'follow');
    // What a finger aims at walks on until the tap arrives, and that takes a slow machine a while. So a miss is tried again twice, as anybody would.
    const tap = async (box: string, x: number, y: () => Promise<number>) => {
      for (let tries = 1; tries <= 3; tries++) {
        await page.waitForFunction(() => room.lesson!.showing!.at < 200, undefined, { timeout: PATIENCE }); const { width, height } = (await page.locator(box).boundingBox())!; await page.locator(box).click({ position: { x: width * x, y: height * Math.max(0.05, await y()) } });
        if (await page.waitForFunction(() => room.solo !== null, undefined, { timeout: 5000 }).then(() => true, () => false)) { await page.click('#back'); return true; }
      }
      return false;
    };
    // The one in front is in the middle of the field, as high as it has leapt just now. The swarm begins its test near the start line of its strip.
    const leapt = () => page.evaluate(({ floorAt, wide }) => { const { walker: { state, frame } } = room, { clientWidth, clientHeight } = document.querySelector('#field')!; let y = 0; for (let p = 0; p < frame.points; p++) y += state[4 * p + 1]! / frame.points; return 1 - floorAt - (y * clientWidth) / (wide * frame.length * clientHeight); }, SIZE);
    const tapped = await tap('#field', 1 / 2, leapt), other = await tap('#swarm', 2 / 24 + 0.02, async () => 0.6);
    say(held.solo === 0 && held.focus === 'back' && again === held.generation && traced && free && tapped && other, `one creature can be followed, by keyboard, with a tap on the one that walks or with a tap in the swarm's strip, and its generation walks again: "${alone}"${tapped && other ? '' : ` A tap ${tapped ? 'in the strip' : 'on the one that walks'} found nobody.`}`);

    // Another floor, by keyboard: past the tilt, whose slider shows itself, and on to the steps.
    await page.focus('input[name=floor]:checked'); await page.keyboard.press('ArrowRight');
    const sloped = await page.locator('#tilt').isVisible();
    await page.keyboard.press('ArrowRight');
    const from = await page.evaluate(() => room.lesson!.worlds.at(-1)!.from);
    await page.waitForFunction((g) => (room.lesson?.curve.length ?? 0) >= g && room.lesson!.showing!.generation >= g && room.lesson!.showing!.at > 500 && room.lesson!.showing!.at < 800, from, { timeout: PATIENCE });
    const [last, first] = await page.evaluate((g) => [room.lesson!.curve[g - 2]!.median, room.lesson!.curve[g - 1]!.median], from), marked = await page.waitForFunction(() => document.querySelector('#curve')!.textContent!.includes('Steps'), undefined, { timeout: 5000 }).then(() => true, () => false);
    say(sloped && marked && first! < last!, `steps are laid from generation ${from}, and the middle of the swarm falls back from ${last!.toFixed(1)} to ${first!.toFixed(1)} body lengths. The curve marks the change`);
    await look(page, `${kind}-4-steps`, false);
    await page.waitForFunction((g) => room.lesson!.proven!.generation >= g, from, { timeout: PATIENCE });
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
      await page.waitForFunction(() => { const { lesson } = room; return lesson && !lesson.recorded && lesson.generation === 1 && lesson.planner.waiting === 0; });
      say(true, `the dial offers ${swarms} swarms, and choosing another starts a new one`);
    }
    say(!wrong.length && !away.length, wrong.length || away.length ? `trouble: ${[...wrong, ...away].join(' | ')}` : 'no errors, and nothing was fetched from another site');

    if (kind === 'cpu') {
      const calm = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      await calm.addInitScript(() => { localStorage['theme'] = 'dark'; }); await calm.goto(address + PATH); await calm.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); await calm.click('#play');
      await calm.waitForFunction(() => room.lesson?.showing && room.lesson.showing.at > 50);
      const seen = await calm.evaluate(async () => {
        const canvas = document.querySelector<HTMLCanvasElement>('#plain')!, pictures: string[] = [], from = performance.now();
        while (performance.now() - from < 12_000) { await new Promise((go) => setTimeout(go, 100)); pictures.push(canvas.toDataURL()); }
        return { changes: pictures.filter((p, i) => i && p !== pictures[i - 1]).length, wide: document.documentElement.scrollWidth, walked: room.lesson!.curve.length };
      });
      say(seen.changes >= 1 && seen.changes <= 3, `with reduced motion the field shows stills: ${seen.changes} pictures in 12 seconds`);
      say(seen.wide <= 390, 'nothing is wider than a phone');
      await look(calm, 'phone');
    }
  }, kind === 'gpu');
}

/** Draws a creature with a finger, teaches it, races it, and opens its link somewhere else. Then the same sheet by keyboard alone. */
async function draws(): Promise<void> {
  const say = says('Drawing');
  await withBrowser(serve, async (browser, address) => {
    const open = async (options: Parameters<typeof browser.newPage>[0], hash = '') => {
      const page = await browser.newPage(options); page.on('pageerror', (e) => say(false, e.message));
      await page.goto(address + PATH + hash); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');
      return page;
    };
    const race = async (page: Page) => { await page.click('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); return { says: (await page.textContent('#showing'))!, exactly: await page.evaluate(() => room.race!.race.distances()) }; };
    const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await phone.tap('#draw'); await phone.waitForSelector('#grid', { state: 'visible' });
    const box = (await phone.locator('#grid').boundingBox())!, at = (x: number, y: number) => [box.x + ((x + 0.9) / 16.8) * box.width, box.y + ((15.9 - y) / 16.8) * box.height] as const;
    // Taps a little off the mark, as a thumb's are.
    for (const [x, y] of [[2.3, 2.2], [1.8, 7.3], [7.2, 6.8], [6.8, 2.3], [11.3, 7.2], [10.8, 1.8]] as const) await phone.touchscreen.tap(...at(x, y));
    const six = await phone.textContent('#draft-needs');
    await phone.touchscreen.tap(...at(4.5, 2)); const switched = await phone.textContent('#draft-says'); await phone.tap('#undo');
    if (shots) await phone.screenshot({ path: join(shots, 'draw-phone.png') });
    const answers = await phone.locator('#draft-facts dd').allTextContents(), clear = await phone.evaluate(() => document.querySelector('#grid')!.getBoundingClientRect().bottom <= document.querySelector('#draft-says')!.getBoundingClientRect().top);
    say(answers[0] === '3' && /^\d+\.\d×$/.test(answers[1]!) && answers[2] !== '–' && clear, `the sheet answers while one draws: ${answers[0]} feet, a push of ${answers[1]} its weight, and the closest animal: ${answers[2]}`);
    say(/^6 points/.test(six!) && six!.includes('Ready') && /plain spring/.test(switched!) && (await phone.textContent('#draft-needs')) === six, `six taps on a phone give a body: "${six}" A tap on a spring says "${switched}", and Undo takes it back`);
    await phone.tap('#teach'); await phone.waitForFunction(() => (room.lesson?.curve.length ?? 0) >= 12, undefined, { timeout: PATIENCE });
    const settings: string[] = [];
    for (const kind of ['free', 'animal']) { await phone.evaluate((k) => { document.querySelector<HTMLDetailsElement>('#world')!.open = true; document.querySelector<HTMLInputElement>(`#settings input[value=${k}]`)!.click(); }, kind); await phone.waitForFunction((k) => room.lesson && !room.lesson.recorded && room.lesson.curve.length >= 2 && room.lesson.worlds.length === 1 && (room.lesson.worlds[0]!.limits.energy === null) === (k === 'free'), kind, { timeout: PATIENCE }); settings.push((await phone.textContent('#world-now'))!.split(':')[0]!); }
    say(settings.join() === 'As built,Like an animal' && (await phone.locator('#zoo input:checked').count()) === 0, `a drawn creature learns in either setting: ${settings.join(', ')}`); await phone.waitForFunction(() => (room.lesson?.curve.length ?? 0) >= 12, undefined, { timeout: PATIENCE });
    // A floor of its own, so that the link has to carry the floor as well.
    await phone.check('input[name=floor][value=steps]');
    const sent = await race(phone); await phone.tap('#share'); const link = await phone.inputValue('#link');
    await phone.check('#short'); const short = await phone.inputValue('#link');
    if (shots) await phone.screenshot({ path: join(shots, 'draw-race.png'), fullPage: true });
    const friend = await open({ viewport: { width: 1280, height: 800 } }, new URL(link).hash), quietly = await friend.evaluate(() => room.lesson === null), got = await race(friend);
    say(quietly && got.says === sent.says && got.exactly.every((d, i) => d === sent.exactly[i]), `its link, ${link.length} characters long, opens at rest and runs the same race to the bit: "${got.says}"`);
    const body = await open({ reducedMotion: 'reduce' }, new URL(short).hash), taught = await body.evaluate(() => (document.querySelector('#race') as HTMLButtonElement).disabled);
    await body.click('#play'); await body.waitForSelector('#race:enabled');
    // With reduced motion a race is one picture, of its end.
    const pictures = await body.evaluate(async () => {
      const seen = new Set<string>(), canvas = document.querySelector<HTMLCanvasElement>('#plain')!; document.querySelector<HTMLButtonElement>('#race')!.click();
      while (!room.race) await new Promise(requestAnimationFrame);
      while (!room.race!.race.over) { seen.add(canvas.toDataURL()); await new Promise(requestAnimationFrame); }
      return seen.size;
    });
    say(short.length < 120 && taught && pictures <= 2, `the short link, ${short.length} characters long, brings the body alone, and it is taught again. With reduced motion its race shows ${pictures} still${pictures === 1 ? '' : 's'} before its end`);
    const broken = await open({}, `${new URL(link).hash.slice(0, -9)}`), told = (await broken.textContent('#counters'))!;
    say(told.startsWith('This link was cut short.') && await broken.evaluate(() => room.lesson === null), `a damaged link is refused: "${told}"`);

    // By keyboard alone, on a wide screen where the sheet lies beside the field.
    const wide = await open({ viewport: { width: 1280, height: 800 } }), press = async (...keys: string[]) => { for (const key of keys) await wide.keyboard.press(key); };
    await press('Tab', 'Tab', 'Enter'); await wide.waitForSelector('#grid', { state: 'visible' });
    await press('Enter', ...Array<string>(5).fill('ArrowRight'), 'Enter', ...Array<string>(5).fill('ArrowUp'), 'Enter');
    // Pick the first point again, then the second: their muscle becomes a plain spring.
    await press(...Array<string>(5).fill('ArrowDown'), 'Enter', ...Array<string>(5).fill('ArrowLeft'), 'Enter');
    const joined = await wide.textContent('#draft-says'), needs = await wide.textContent('#draft-needs');
    if (shots) await wide.screenshot({ path: join(shots, 'draw-wide.png') });
    for (let i = 0; i < 8 && !(await wide.evaluate(() => document.activeElement?.id === 'teach')); i++) await press('Tab');
    await press('Enter'); await wide.waitForFunction(() => room.lesson?.curve.length, undefined, { timeout: PATIENCE });
    say(/plain spring/.test(joined!) && needs!.startsWith('3 points and 3 springs, 2'), `a triangle is drawn and taught by keyboard: "${joined}" "${needs}"`);
  }, false);
}

/** The room with its learner switched off by the setting file: recorded lessons, no GPU, and a picker in place of the drawing sheet. */
async function recorded(): Promise<void> {
  const say = says('Recorded');
  const off: Serve = (path) => (path === `${PATH}setting.json` ? { type: TYPES['json']!, body: '{ "v": 1, "level": "recorded" }' } : serve(path));
  await withBrowser(off, async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); page.on('pageerror', (e) => say(false, e.message));
    await page.addInitScript(watch); await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');
    await page.click('#board-open'); await page.waitForSelector('#row-shrink table'); const runs = await page.locator('#board .run').count(); await page.click('#board-open');
    say(runs === 0 && !(await page.isVisible('#draw')) && !(await page.isVisible('#watch')) && await page.evaluate(() => room.lesson === null && sent.threads === 0), `nothing runs before Play, the drawing sheet is gone, and the Board offers no runs. It says "${await page.textContent('#notice')}"`);
    await page.tap('#play'); await page.waitForFunction(() => room.lesson?.showing?.generation === 2, undefined, { timeout: PATIENCE });
    const proven = await page.evaluate(() => room.lesson!.proven?.same);
    say(proven === true, `the first generation walked as it was recorded, to the bit. It reads "${await page.textContent('#counters')}" and "${await page.textContent('#showing')}"`);
    await page.fill('#time', '60'); await page.waitForFunction(() => room.lesson!.showing!.generation === 60 && room.lesson!.showing!.at > 500, undefined, { timeout: PATIENCE });
    if (shots) await page.screenshot({ path: join(shots, 'recorded.png'), fullPage: true });
    // The panel shows the champion of the generation on screen, and the numbers are the ones that Node gets from the same recording.
    await page.waitForFunction(() => room.gait.at?.generation === 60, undefined, { timeout: 5000 });
    const told = await page.evaluate(() => { const { falls, ...rest } = room.gait.at!.gait; return JSON.stringify([rest, falls.map((f) => f.join(''))]); }), stored = JSON.parse(readFileSync(new URL('../../packages/swarm-school/zoo/lessons/hound_animal.json', import.meta.url), 'utf8')) as StoredLesson, { falls, ...rest } = gaitOf(frameOf(house[0]!), worldOf(groundOf({ kind: 'flat' }), likeAnAnimal('hound')), 'network', floatsFromText(stored.middles.at(-1)!));
    const graphs = () => page.locator('#graphs figure').evaluateAll((all) => all.filter((g) => g.checkVisibility() && g.querySelector('path')!.getAttribute('d')!.length > 50).map((g) => (g as HTMLElement).dataset['graph']!)), first = await graphs(); await page.check('#which label:nth-of-type(4) input'); await page.waitForFunction(() => document.querySelector('#air-graph path')?.getAttribute('d'), undefined, { timeout: 5000 });
    say(told === JSON.stringify([rest, falls.map((f) => f.join(''))]) && first.join() === 'exam' && (await graphs()).join() === 'air', `the gait of generation 60 is what Node measures, to the bit: "${await page.textContent('#gait-says')}" A phone shows one graph at a time`);
    // The last generation's test starts again and again, and its champion walks on.
    const come = await page.evaluate(() => { const { showing } = room.lesson!; return { showing: showing!.at, from: room.walker.lengths }; }); await page.waitForFunction((at) => room.lesson!.showing!.at < at, come.showing, { timeout: PATIENCE }); await page.waitForFunction((from) => room.walker.lengths > from + 5, come.from, { timeout: PATIENCE });
    await page.tap('#restart'); const opened = await page.evaluate(() => room.lesson!.showing!.generation); await page.tap('#play'); await page.fill('#time', '60');
    // A graph that is picked now is drawn too, though the lesson stands still.
    await page.check('#which label:nth-of-type(5) input'); say((await graphs()).join() === 'jolts', 'another graph can be picked while the lesson stands still');
    // Another creature waits at rest, because this lesson stood still. Then the race, which a recorded creature runs against the next one.
    const next = page.locator('#zoo input').nth(1); await next.check(); const waits = await page.evaluate(() => room.lesson === null);
    await page.tap('#play'); await page.waitForFunction(() => room.lesson?.showing?.at, undefined, { timeout: PATIENCE });
    await page.tap('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE });
    say(opened === 1 && waits, `after its last generation the champion walks on, the lesson can start again, another creature can be picked, and it races: "${await page.textContent('#showing')}"`);
    say(await page.evaluate(() => sent.gpu === 0), 'no work was given to a GPU, though this browser has one');
    await page.close();
  }, true);
  // The same lessons in a room that does learn: when they are asked for, and when a device turns out to be too slow.
  await withBrowser(serve, async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.on('pageerror', (e) => say(false, e.message));
    await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');
    await page.check('#zoo input[value=dromedary]'); await page.click('#watch'); await page.waitForFunction(() => room.lesson?.recorded && !!room.lesson.showing?.at && document.querySelector('#counters')!.textContent!.startsWith('A recorded lesson'), undefined, { timeout: PATIENCE });
    const [during, reads] = [await page.textContent('#watch'), await page.textContent('#counters')]; await page.click('#watch');
    const back = await page.evaluate(() => room.lesson === null) && (await page.textContent('#counters'))!.startsWith('The camel, untaught.');
    // The dog has a third lesson, in which one leg goes lame halfway. It is played back in both of its worlds.
    await page.check('#zoo input[value=hound]'); await page.click('#watch'); await page.waitForFunction(() => room.lesson?.recorded && room.lesson.playing); await page.check('#settings input[value=lame]'); await page.waitForFunction(() => room.lesson?.worlds.length === 2, undefined, { timeout: PATIENCE });
    await page.fill('#time', '63'); await page.waitForFunction(() => room.lesson!.showing!.generation === 63 && room.lesson!.proven?.generation === 63, undefined, { timeout: PATIENCE });
    const lame = await page.evaluate(() => ({ same: room.lesson!.proven!.same, mark: document.querySelector('#curve')!.textContent!.match(/\d+ slack/)?.[0], bars: document.querySelector('#bars')!.checkVisibility(), drawn: document.querySelectorAll('#bar rect[height]:not([height="0"]):not([height="0.0"])').length, says: document.querySelector('#showing')!.textContent }));
    if (shots) await page.screenshot({ path: join(shots, 'recorded-lame.png'), fullPage: true });
    say(lame.same && !!lame.mark && !lame.bars && lame.drawn > 1, `the dog that goes lame halfway walks as it was recorded after the change too, to the bit, and the graphs mark "${lame.mark}": "${lame.says}"`); await page.click('#watch');
    await page.click('#play'); await page.waitForFunction(() => room.lesson?.playing);
    await page.evaluate(() => { (room.lesson as { trouble: Error }).trouble = new Error('too slow, says this check'); });
    await page.waitForFunction(() => room.lesson?.recorded && room.lesson.playing, undefined, { timeout: PATIENCE });
    say(during === 'Let it learn live' && back && !(await page.isVisible('#draw')), `the camel's lesson can be watched and left again ("${reads}"), and on a device that cannot keep up the room says "${await page.textContent('#notice')}"`);
  }, false);
}

async function looks(): Promise<void> {
  const say = says('Look');
  await withBrowser(serve, async (browser, address) => {
    const worst = async (size: { width: number; height: number }) => {
      const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' }); page.on('pageerror', (e) => say(false, e.message));
      await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); await page.click('#play'); await page.waitForFunction(() => (room.lesson?.curve.length ?? 0) > 2, undefined, { timeout: PATIENCE }); await page.click('#follow');
      await page.evaluate(() => { for (const id of ['world', 'effects']) document.querySelector<HTMLDetailsElement>(`#${id}`)!.open = true; }); await page.waitForSelector('#effects .strips'); const low = { ratio: Infinity, says: '' }, wrong: string[] = []; let read = 0;
      for (const [id, waits] of [['board', '#row-shrink table'], ['card', '.prior'], ['trace', '.facts'], ['ledger', '.facts']] as const) {
        await page.click(`#${id}-open`); await page.waitForSelector(waits); if (id === 'ledger' && size.width > 700) await page.click('#draw');
        for (const theme of ['light', 'dark']) for (const accent of ACCENTS) {
          await page.evaluate(([t, a]) => { Object.assign(document.documentElement.dataset, { theme: t, accent: a }); }, [theme, accent] as const);
          const { count, pairs } = await words(page); read += count;
          for (const { text, on, says } of pairs) { const ratio = contrast(text, on); if (ratio < MIN_TEXT) wrong.push(`"${says}" ${text} on ${on}, ${theme} ${accent}, ${ratio.toFixed(2)}`); if (ratio < low.ratio) Object.assign(low, { ratio, says: `"${says}", ${theme} ${accent}` }); }
        }
      }
      await page.close(); return { low, wrong: [...new Set(wrong)], read };
    };
    for (const [name, size] of [['a laptop', { width: 1280, height: 800 }], ['a phone', { width: 390, height: 844 }]] as const) { const { low, wrong, read } = await worst(size); say(!wrong.length && read > 1000, wrong.length ? `on ${name}, below ${MIN_TEXT} to 1: ${wrong.slice(0, 12).join(' | ')}` : `on ${name}, ${read} pieces of text by day, by night and in ${ACCENTS.length} accents all reach ${MIN_TEXT} to 1. The faintest is ${low.says} at ${low.ratio.toFixed(2)}`); }

    // A choice made on the site, in another window of the same browser, reaches the room at once, and lasts.
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), [one, two] = [await context.newPage(), await context.newPage()];
    for (const page of [one, two]) { await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); }
    const inkOf = () => two.evaluate(() => getComputedStyle(document.body).backgroundColor), day = await inkOf(); await one.click('#night'); await one.click('.sw [data-accent=lime]'); await two.waitForFunction(() => document.documentElement.dataset['accent'] === 'lime'); const night = await inkOf(); await two.reload();
    say(day !== night && (await inkOf()) === night && (await two.textContent('#night')) === 'Day', 'day, night and the accent are kept, and shared with other pages of the site at once');
  }, false);
}

/** The Board: opened, read, and one of its runs made here. Both engines should end where the record did, because a software GPU rounds as the twin does. */
async function board(kind: 'gpu' | 'cpu'): Promise<void> {
  const say = says(kind === 'gpu' ? 'Board on the software GPU' : 'Board on the twin'), on = kind === 'gpu' ? 'GPU' : 'processor';
  await withBrowser(serve, async (browser, address) => {
    const page = await browser.newPage(kind === 'gpu' ? { viewport: { width: 1280, height: 800 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); page.on('pageerror', (e) => say(false, e.message));
    if (kind === 'cpu') await page.addInitScript(() => { localStorage['theme'] = 'dark'; });
    await page.addInitScript(watch); await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play');
    const fetched: string[] = []; page.on('request', (r) => fetched.push(new URL(r.url()).pathname));
    await page.focus('#board-open'); await page.keyboard.press('Enter'); await page.waitForSelector('#row-shrink table');
    const rows = await page.locator('#board-rows > section').count(), dots = await page.locator('#row-rivals .dot').count(), wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    say(rows === 12 && dots === 60 && wide && fetched.some((f) => f.includes('/board/')) && await page.evaluate(() => sent.threads === 0 && sent.gpu === 0 && document.activeElement?.id === 'board-title'), `it is fetched when it is opened, by keyboard, and nothing runs. It has ${rows - 1} rows and a gallery, ${dots} dots in the rivals' row, and fits the screen`);
    if (kind === 'gpu') {
      const past = async (width: number) => { await page.setViewportSize({ width, height: 800 }); return page.evaluate(() => [...document.querySelectorAll('#board-rows > section')].filter((s) => [...s.querySelectorAll('.strips *')].some((e) => e.getBoundingClientRect().right > s.getBoundingClientRect().right + 1)).map((s) => s.id)); };
      const widths = [960, 1199, 1200, 1280], out: string[] = []; for (const width of widths) out.push(...await past(width)); say(!out.length, `its tables stay inside their rows in windows ${widths.join(', ')} pixels wide${out.length ? `, but not ${out.join(', ')}` : ''}`);
    }
    if (shots) await page.screenshot({ path: join(shots, `board-${kind}.png`), fullPage: true });

    if (kind === 'gpu') {
      await page.click('#row-speed .run'); await page.waitForFunction(() => /creature-steps a second for the dog/.test(document.querySelector('#row-speed .ran')!.textContent!), undefined, { timeout: PATIENCE });
      say(/GPU does/.test((await page.textContent('#row-speed .ran'))!), `"${await page.textContent('#row-speed .ran')}"`);
    }
    // The room's own lesson makes way for a run, and Stop stops one.
    await page.click('#play'); await page.waitForFunction(() => room.lesson?.playing, undefined, { timeout: PATIENCE });
    const row = kind === 'gpu' ? 'sizes' : 'learning', run = page.locator(`#row-${row} .run`), said = page.locator(`#row-${row} .ran`);
    await page.waitForTimeout(1500); await page.locator('#row-champion .run').click(); await page.waitForFunction(() => /generation [1-9]|too many|stopped/i.test(document.querySelector('#row-champion .ran')!.textContent!), undefined, { timeout: PATIENCE });
    const begun = (await page.textContent('#row-champion .ran'))!; if (!/generation [1-9]/.test(begun)) { say(false, `a run did not begin: "${begun}"`); return; }
    const waits = await page.evaluate(() => !room.lesson!.playing && room.board!.running); await page.locator('#row-champion .run').click(); await page.waitForFunction(() => document.querySelector('#row-champion .ran')!.textContent === 'Stopped.');
    say(waits && await page.evaluate(() => !room.board!.running) && await quiet(page, 500), 'the room\'s own lesson makes way for a run, and Stop stops it');

    if (kind === 'cpu') await page.locator('#board-creature input[value=tent]').check();
    await run.click(); await page.waitForFunction((r) => document.querySelector(`#row-${r} .run`)!.textContent === 'Run it here', row, { timeout: 2 * PATIENCE });
    const words = (await said.textContent())!, drawn = await page.locator(`#row-${row} .here`).count(), lines = await page.locator(`#row-${row} .mine`).count();
    say(words.startsWith(`On this device's ${on}`) && words.endsWith(', the same.') && drawn === 1 && lines === (kind === 'gpu' ? 0 : 1), `a run is drawn over the recorded ones: "${words}"`);
    if (shots) await page.locator(`#row-${row}`).screenshot({ path: join(shots, `board-${kind}-ran.png`) });

    if (kind === 'cpu') {
      for (const id of ['buzz', 'hover', 'speck', 'waiter']) { await page.locator(`#exploit-${id} button`).click(); await page.waitForFunction((e) => document.querySelector(`#exploit-${e} button`)!.textContent === 'Watch it again', id, { timeout: PATIENCE }); }
      if (shots) await page.locator('#exploits').screenshot({ path: join(shots, 'board-exploits.png') });
      const names = await page.locator('#board').ariaSnapshot();
      say(!/^\s*- (button|slider|radio|img|combobox)\s*$/m.test(names) && names.includes('row "Tent'), 'all four of the gallery play to their end, and every control and picture has a name');
      const slider = page.locator('#row-rivals .reads input'); await slider.focus(); await page.keyboard.press('Home'); say((await page.textContent('#row-rivals .reads span')) === 'Generation 1', 'a curve is read out by keyboard');
      await page.click('#board-open'); say(!(await page.isVisible('#board')), 'and the Board closes again');
    }
  }, kind === 'gpu');
}

/** Every bar is dragged while a swarm learns, a muscle goes slack, and the swarm learns on. Then a creature is shoved, and its world goes along in a link. */
async function world(kind: 'gpu' | 'cpu'): Promise<void> {
  const say = says(kind === 'gpu' ? 'Its world on the software GPU' : 'Its world on the twin');
  await withBrowser(serve, async (browser, address) => {
    const open = async (options: Parameters<typeof browser.newPage>[0], hash = '') => { const page = await browser.newPage(options); page.on('pageerror', (e) => say(false, e.message)); await page.goto(address + PATH + hash); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); return page; };
    const phone = kind === 'cpu', page = await open(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' });
    const closed = await page.locator('#bars').isVisible(); if (phone) await page.tap('#world summary');
    say(closed !== phone && (await page.locator('#bars').isVisible()), phone ? 'on a phone the bars wait in a closed drawer, and a tap opens it' : 'the bars lie open on a wide screen');
    const animals = await page.locator('.animals a').evaluateAll((all) => all.map((a) => ({ name: a.textContent!, at: (a as HTMLAnchorElement).href, x: a.parentElement!.getBoundingClientRect().left }))), bar = (await page.locator('#bar-weight').boundingBox())!, size = await page.textContent('#bars div:nth-child(2) span');
    say(animals.map((a) => a.name).join() === 'Bushbaby,Hare,Dog' && animals.every((a, i) => a.at.startsWith('https://doi.org/10.') && a.x > bar.x && a.x < bar.x + bar.width && a.x > (animals[i - 1]?.x ?? 0)) && size!.endsWith('For its weight it pushes about as hard as a hare.'), `real animals stand on the size bar, each with a link to its measurement: ${animals.map((a) => `${a.name} at ${Math.round((100 * (a.x - bar.x)) / bar.width)}%`).join(', ')}. "${size}"`);
    const greeting = await page.textContent('#gait-says'); say(/^In its recorded lesson it came to this\. It /.test(greeting!) && (await page.textContent('#world-now'))!.startsWith('Like an animal'), `the room opens like an animal's world, with "${greeting}"`);
    await page.check('#settings input[value=free]'); await page.click('#play'); const learned = (n: number) => page.waitForFunction((g) => (room.lesson?.curve.length ?? 0) >= g, n, { timeout: PATIENCE }); await learned(2);
    // By keyboard, stop by stop. The curve goes on, the change has a line and a name, and the replay still scores what the learner scored.
    const marks: string[] = []; let went = true;
    for (const [what, name] of [['#bar-energy', 'Energy 3'], ['#bar-weight', 'Weight 1.5×'], ['#bar-fragility', 'Falls count'], ['#bar-air', 'Thinner air'], ['#bar-joints', 'Joints rub']] as const) {
      await page.focus(what); const before = await page.evaluate(() => room.lesson!.curve.length); await page.keyboard.press('ArrowRight');
      const from = await page.evaluate(() => room.lesson!.worlds.at(-1)!.from); await learned(from + 1);
      went &&= from > before && await page.waitForFunction((n) => document.querySelector('#exam')!.textContent!.includes(n), name, { timeout: 10_000 }).then(() => true, () => false); marks.push(`${name} from ${from}`);
    }
    const lives = await page.evaluate(() => room.lesson!.worlds.at(-1)!.limits); say(went && lives.energy === 3 && lives.weight === 7 && lives.fragility === 1 && lives.air > 0.99 && lives.joints > 0, `each bar is moved while the swarm learns, the graphs mark it, and learning goes on: ${marks.join(', ')}`);
    const muscle = page.locator('#muscles g').nth(3), wide = (await muscle.locator('.reach').boundingBox())!; await muscle.focus(); await page.keyboard.press('Enter'); const weak = await page.textContent('#muscles-say'); await page.keyboard.press('Enter');
    const slack = await page.evaluate(() => [...room.lesson!.worlds.at(-1)!.pull!].map((s, m) => [s, m]).filter(([s]) => s !== 1)), from = await page.evaluate(() => room.lesson!.worlds.at(-1)!.from); await learned(from + 1);
    say(weak === 'Of its 8 muscles, 1 is weak.' && JSON.stringify(slack) === '[[0,3]]' && wide.width + wide.height > 20, `a tap makes a muscle weak, and a second one slack, from generation ${from}: "${await page.textContent('#muscles-say')}"`);
    await page.waitForFunction((g) => room.lesson!.proven!.generation >= g, from, { timeout: PATIENCE }); say(await page.evaluate(() => room.lesson!.proven!.same), 'the replay in the changed world scored what the learner scored, to the bit');
    await look(page, `world-${kind}`, false);

    // Its world goes along in the link, and the race is the same one there.
    await page.click('#play'); await page.click('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); const ran = await page.evaluate(() => room.race!.race.distances());
    await page.click('#share'); const link = await page.inputValue('#link'), friend = await open({ viewport: { width: 1280, height: 800 } }, new URL(link).hash), reads = await friend.textContent('#world-now');
    await friend.click('#race'); await friend.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); const there = await friend.evaluate(() => room.race!.race.distances());
    say(reads === 'Your own: energy 3 a second, 1.5× as heavy, a fall ends its run, thinner air, joints that rub, not all muscles whole' && JSON.stringify(there) === JSON.stringify(ran), `a link brings its world along, "${reads}", and the race under it is the same to the bit`); await friend.close(); await page.click('#back');

    // One shove changes the walk in front and nothing that is learned. A creature that lies where it fell can't be shoved.
    await page.click('#play'); await page.click('#follow'); await page.waitForFunction(() => room.lesson!.showing!.at < 600 && room.walker.brain && room.walker.state.at(-2) === 0, undefined, { timeout: PATIENCE });
    const speeds = await page.evaluate(() => { const speed = () => { let sum = 0; for (let p = 0; p < 11; p++) sum += room.walker.state[4 * p + 2]!; return sum / 11; }, before = speed(); (room.lesson as { proven: unknown }).proven = null; document.querySelector<HTMLButtonElement>('#shove')!.click(); return [before, speed()]; });
    await page.waitForFunction(() => room.lesson!.proven !== null, undefined, { timeout: PATIENCE }); const after = await page.evaluate(() => room.lesson!.proven!);
    say(speeds[1]! > speeds[0]! + 0.2 && after.same, `the creature that is followed can be shoved, from a speed of ${speeds.map((v) => v.toFixed(2)).join(' to ')}, and the test around it ${after.same ? 'scores what it scored before' : 'scores something else'}`); await page.click('#back');

    // From nothing in the same world, and then in the setting of an animal. The curve before stays in sight.
    const walked = await page.evaluate(() => room.lesson!.curve.length); await page.click('#anew'); await page.waitForFunction(() => (room.lesson?.curve.length ?? 0) === 2, undefined, { timeout: PATIENCE });
    const kept = await page.evaluate(() => ({ limits: room.lesson!.worlds[0]!.limits, says: document.querySelector('#curve-text')!.textContent! })); say(kept.limits.weight === 7 && kept.says.includes('The pale line is the champion of the lesson before'), `it starts again from nothing in the same world, after ${walked} generations: "${kept.says}"`);
    await page.check('#settings input[value=animal]'); await page.waitForFunction(() => room.lesson!.worlds[0]!.limits.energy === 1.5 && (room.lesson?.curve.length ?? 0) >= 2, undefined, { timeout: PATIENCE });
    const animal = await page.evaluate(() => ({ worlds: room.lesson!.worlds.length, limits: room.lesson!.worlds[0]!.limits, now: document.querySelector('#world-now')!.textContent! })); say(animal.worlds === 1 && animal.limits.weight === likeAnAnimal('hound').weight && animal.now.startsWith('Like an animal'), `the other setting starts a new lesson: "${animal.now}"`);
    // What the bars do, from the runs behind them, with this swarm's champion beside them as long as only that bar was moved.
    await page.click('#effects summary'); await page.waitForSelector('#effects .strips'); await page.waitForFunction(() => document.querySelector('#effects .soft p')!.textContent!.startsWith('The ring is your champion'), undefined, { timeout: PATIENCE }); await page.check('#effects-bar input[value=weight]'); const runs = await page.locator('#effects .strips').first().locator('.dot').count(), says20 = await page.textContent('#effects > p');
    await page.check('#effects-bar input[value=grip]'); const grip = await page.locator('#effects .strips').first().locator('tbody th').allTextContents(); await page.focus('#bar-air'); await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => document.querySelector<HTMLInputElement>('#effects-bar input[value=air]')!.checked, undefined, { timeout: PATIENCE });
    say(runs === 7 * 20 && says20!.includes('20 of 20 swarms') && grip.filter(Boolean).join() === '100%, its own,30%,10%,3%', `under the bars stands what each of them does: ${runs} runs for the size, "${says20}" The panel follows the bar that is moved`);
    if (shots) await page.screenshot({ path: join(shots, `world-${kind}-animal.png`), fullPage: true });
    if (phone) say(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than a phone');
  }, kind === 'gpu');
}

/** A creature that has to eat. In its recorded lesson the dog finds its food, and loses it with a blindfold on. Then one learns here, and a link takes its hunger along. */
async function food(kind: 'gpu' | 'cpu'): Promise<void> {
  const say = says(kind === 'gpu' ? 'Food on the software GPU' : 'Food on the twin');
  await withBrowser(serve, async (browser, address) => {
    const open = async (hash = '') => { const page = await browser.newPage(kind === 'gpu' ? { viewport: { width: 700, height: 600 }, reducedMotion: 'reduce' } : { viewport: { width: 1280, height: 800 } }); page.on('pageerror', (e) => say(false, e.message)); page.on('console', (m) => { if (m.type() === 'error') say(false, m.text()); }); await page.goto(address + PATH + hash); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); return page; };
    const page = await open(), before = await page.isVisible('#larder'); if (!(await page.isVisible('#food-on'))) await page.click('#world summary'); await page.check('#food-on');
    const put = await page.evaluate(() => ({ lesson: room.lesson === null, now: document.querySelector('#world-now')!.textContent!, says: document.querySelector('#counters')!.textContent! }));
    say(!before && put.lesson && await page.isVisible('#larder') && put.now.includes('it has to eat') && put.says.includes('learns to find its food'), `the switch shows its store and starts nothing: "${put.now}"`);
    if (kind === 'cpu') {
      await page.click('#watch'); await page.waitForFunction(() => room.lesson?.recorded && room.lesson.playing, undefined, { timeout: PATIENCE });
      for (const g of [FOOD.practice.generations, FOOD.lesson.generations]) { await page.fill('#time', String(g)); await page.waitForFunction((n) => room.lesson!.showing!.generation === n && room.lesson!.proven?.generation === n, g, { timeout: PATIENCE }); say(await page.evaluate(() => room.lesson!.proven!.same), `generation ${g} of its recorded lesson scored what the record says, to the bit, ${await page.textContent('#long')} seconds long`); }
      // The one in front lives on for 200 seconds at once, first as it is and then with a blindfold on.
      const live = () => page.evaluate(() => { const { eaten: a } = room.walker; room.walker.step(50_000); const { eaten: b } = room.walker; return { ahead: b.ahead - a.ahead, behind: b.behind - a.behind, ateAhead: b.ateAhead - a.ateAhead, ateBehind: b.ateBehind - a.ateBehind }; });
      const least = (e: Awaited<ReturnType<typeof live>>) => Math.min(e.ateAhead / e.ahead, e.ateBehind / e.behind), seeing = await live(); await page.waitForTimeout(400); const store = await page.textContent('#larder'); await page.check('#blind'); const blind = await live(); await page.waitForTimeout(400);
      say(least(seeing) >= FOOD.exam.share && least(blind) < FOOD.exam.share && /Its store is \d+% full/.test(store!) && (await page.textContent('#larder-says'))!.includes('blindfolded'), `in 200 seconds the champion eats ${seeing.ateAhead} of ${seeing.ahead} pieces ahead and ${seeing.ateBehind} of ${seeing.behind} behind. With a blindfold on it eats ${blind.ateAhead} of ${blind.ahead} and ${blind.ateBehind} of ${blind.behind}`);
      if (shots) await page.screenshot({ path: join(shots, 'food.png'), fullPage: true });
      await page.click('#watch');
    }
    await page.click('#play'); await page.waitForFunction(() => (room.lesson?.curve.findLast((g) => g.exam)?.generation ?? 0) >= 2 && room.lesson?.proven, undefined, { timeout: PATIENCE });
    const live = await page.evaluate(() => ({ same: room.lesson!.proven!.same, reads: document.querySelector('#counters')!.textContent!, marked: room.lesson!.curve.every((g) => !g.exam || g.exam.ate) }));
    say(live.same && live.marked && live.reads.includes('of the food behind it'), `a swarm that has to eat learns here, and its replay scored what the learner scored, to the bit. It reads "${live.reads}"`);
    await page.click('#play'); await page.click('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); await page.click('#share'); const friend = await open(new URL(await page.inputValue('#link')).hash), there = await friend.evaluate(() => ({ eats: document.querySelector<HTMLInputElement>('#food-on')!.checked, now: document.querySelector('#world-now')!.textContent! })); await friend.close();
    say(there.eats && there.now.includes('it has to eat'), `a link takes it along: "${there.now}"`); await page.click('#back');
    await page.uncheck('#food-on'); say(await page.evaluate(() => !room.lesson || !room.lesson.eats) && !(await page.isVisible('#larder')), 'without the switch its store is gone, and it learns to walk again');
  }, kind === 'gpu');
}

/** A course. In its recorded lesson the dog walks first and then climbs and ducks. Then a swarm learns here until things stand in its way, and its size changes in the middle of that. */
async function course(kind: 'gpu' | 'cpu'): Promise<void> {
  const say = says(kind === 'gpu' ? 'A course on the software GPU' : 'A course on the twin');
  await withBrowser(serve, async (browser, address) => {
    const open = async (hash = '') => { const page = await browser.newPage(kind === 'gpu' ? { viewport: { width: 700, height: 600 }, reducedMotion: 'reduce' } : { viewport: { width: 1280, height: 800 } }); page.on('pageerror', (e) => say(false, e.message)); page.on('console', (m) => { if (m.type() === 'error') say(false, m.text()); }); await page.goto(address + PATH + hash); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); return page; };
    const page = await open(), before = await page.isVisible('#course'), things = () => page.evaluate(() => [...document.querySelectorAll('#things i')].map((i) => i.className)); if (!(await page.isVisible('#course-on'))) await page.click('#world summary');
    await page.check('#floors input[value=steps]'); await page.check('#course-on'); const put = await page.evaluate(() => ({ lesson: room.lesson === null, now: document.querySelector('#world-now')!.textContent!, says: document.querySelector('#counters')!.textContent!, floors: document.querySelector<HTMLFieldSetElement>('#floors')!.disabled, floor: document.querySelector<HTMLInputElement>('#floors input:checked')!.value }));
    say(!before && put.lesson && put.floors && put.floor === 'flat' && await page.isVisible('#course') && put.now.includes('hurdles and bars') && put.says.includes('learns to climb and duck'), `the switch shows its course, lays it on the flat and starts nothing: "${put.now}"`);
    if (kind === 'cpu') {
      await page.click('#watch'); await page.waitForFunction(() => room.lesson?.recorded && room.lesson.playing, undefined, { timeout: PATIENCE });
      for (const g of [60, 61, HURDLED.generations]) { await page.fill('#time', String(g)); await page.waitForFunction((n) => room.lesson!.showing!.generation === n && room.lesson!.proven?.generation === n, g, { timeout: PATIENCE }); say(await page.evaluate(() => room.lesson!.proven!.same) && (await things()).length > 0 === g > 60, `generation ${g} of its recorded lesson scored what the record says, to the bit, with ${(await things()).join(', ') || 'nothing'} in its way`); }
      const read = await page.evaluate(() => ({ marks: [...document.querySelectorAll<HTMLElement>('#heights i')].map((i) => [i.textContent, i.offsetTop] as const), stands: document.querySelector('#stands')!.textContent!, counters: document.querySelector('#counters')!.textContent! })), [climbs, ducks] = read.marks;
      say(/^climbs \d+%$/.test(climbs![0]!) && /^ducks to \d+%$/.test(ducks![0]!) && climbs![1] > ducks![1] && /\d+% of its height.*\d+% of its height/.test(read.stands), `two marks on the field say "${climbs![0]}" and "${ducks![0]}", and the course reads "${read.stands}"`);
      const walked = await page.evaluate(() => { const from = room.walker.lengths, rose = room.walker.rose; room.walker.step(50_000); return { far: room.walker.lengths - from, rose: room.walker.rose - rose, ahead: room.walker.things.length }; });
      say(walked.far > 100 && walked.ahead > 1, `in 200 seconds the champion walks ${walked.far.toFixed(0)} body lengths over its course, and is set on its feet ${walked.rose} times`);
      await page.waitForTimeout(1500); if (shots) await page.screenshot({ path: join(shots, 'course.png'), fullPage: true });
      await page.click('#watch');
    }
    await page.evaluate(() => { const least = document.querySelector<HTMLInputElement>('#dial input'); if (least && !least.checked) least.click(); });
    await page.click('#play'); await page.waitForFunction(() => (room.lesson?.curve.length ?? 0) > 0, undefined, { timeout: PATIENCE });
    if (kind === 'gpu') {
      // The software GPU needs six seconds for a generation, so it takes over the recorded lesson just before the course begins.
      const { champion, median, best, walking, middles } = JSON.parse(readFileSync(new URL(`../../packages/swarm-school/zoo/lessons/${lessonId(HURDLED.id, 'course')}.json`, import.meta.url), 'utf8')) as StoredLesson, { walks } = HURDLES.lesson;
      const from = { curve: Array.from({ length: walks - 1 }, (_, i) => ({ generation: i + 1, champion: champion[i]!, median: median[i]!, best: best[i]!, walking: walking[i]! })), middle: [...floatsFromText(middles[HURDLED.shows.indexOf(walks)]!)] };
      await page.evaluate(({ curve, middle }) => room.goOn({ curve, middle: Float32Array.from(middle) }), from);
    }
    await page.waitForFunction(() => (room.lesson?.curve.length ?? 0) > 61, undefined, { timeout: 2 * PATIENCE });
    // The generation that is on screen is one with a course, and it is worked out twice.
    await page.waitForFunction(() => room.lesson!.showing!.generation > 60 && (room.lesson!.proven?.generation ?? 0) > 60, undefined, { timeout: 2 * PATIENCE });
    const live = await page.evaluate(() => ({ same: room.lesson!.proven!.same, g: room.lesson!.proven!.generation, marked: room.lesson!.curve.every((g) => !g.exam || g.exam.past), reads: document.querySelector('#counters')!.textContent! })); say(live.same && live.marked && live.reads.includes('what it climbs') && (await things()).length > 0, `a swarm learns on a course here, and its replay of generation ${live.g} scored what the learner scored, to the bit. It reads "${live.reads}"`);
    const bar = page.locator('#bar-weight'), at = Number(await bar.inputValue()), was = await page.evaluate(() => room.lesson!.worlds.at(-1)!.level); await bar.fill(String(at + 1)); const now = await page.evaluate(() => { const w = room.lesson!.worlds.at(-1)!; return { from: w.from, weight: w.limits.weight, level: w.level }; }), next = await page.evaluate(() => room.lesson!.curve.length);
    await page.waitForFunction((n) => room.lesson!.curve.length > n + 1, next, { timeout: PATIENCE }); say(JSON.stringify(now.level) === JSON.stringify(was) && now.weight > likeAnAnimal('hound').weight && await page.evaluate(() => Boolean(room.lesson!.curve.at(-1)!.level)), `the size bar turns in the middle of it: a weight of ${now.weight} from generation ${now.from}, on the same course`);
    await page.click('#play'); await page.click('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); await page.click('#share'); const friend = await open(new URL(await page.inputValue('#link')).hash), there = await friend.evaluate(() => ({ sees: document.querySelector<HTMLInputElement>('#course-on')!.checked, now: document.querySelector('#world-now')!.textContent! })); await friend.close();
    say(there.sees && there.now.includes('hurdles and bars'), `a link takes it along: "${there.now}"`); await page.click('#back');
    await page.uncheck('#course-on'); say(await page.evaluate(() => (!room.lesson || !room.lesson.sees) && !document.querySelector<HTMLFieldSetElement>('#floors')!.disabled) && !(await page.isVisible('#course')) && !(await things()).length, 'without the switch nothing stands in its way, and it learns to walk again');
  }, kind === 'gpu');
}

/** The wall of bodies that evolve: a recorded run that goes on here, a body that is put in the room, and a run from nothing. */
async function wall(): Promise<void> {
  const say = says('The wall');
  await withBrowser(serve, async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); page.on('pageerror', (e) => say(false, e.message)); page.on('console', (m) => { if (m.type() === 'error') say(false, m.text()); });
    await page.addInitScript(watch); await page.goto(address + PATH); await page.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play'); const told = () => page.evaluate(() => document.querySelector('#evolved-body [role=status]')!.textContent!), bodies = () => page.evaluate(() => room.evolved!.run.told);
    await page.focus('#evolved-open'); await page.keyboard.press('Enter'); await page.waitForFunction(() => room.evolved && !document.querySelector<HTMLButtonElement>('#evolved-body .btn')!.disabled, undefined, { timeout: PATIENCE });
    const opened = await page.evaluate(() => ({ places: [...document.querySelectorAll<HTMLButtonElement>('#evolved-places button')].filter((b) => !b.disabled).map((b) => b.textContent!), wide: document.documentElement.scrollWidth <= innerWidth, threads: sent.threads, at: document.activeElement?.id, small: Math.min(...[...document.querySelectorAll('#evolved-places button')].map((b) => b.getBoundingClientRect().width)) }));
    say(opened.places.length === KINDS.length && opened.wide && !opened.threads && opened.at === 'evolved-title' && opened.small >= 44, `it opens by keyboard on ${opened.places.length} bodies, fits a phone, and nothing is taught: "${await told()}"`);
    const pictures = () => page.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('#evolved-places canvas')].map((c) => c.toDataURL())); await page.locator('#evolved-places').scrollIntoViewIfNeeded(); await page.waitForTimeout(600); const first = await pictures(); await page.waitForTimeout(600); const then = await pictures(); say(first.every((p, i) => p !== then[i]), 'all of them walk');
    if (shots) await page.screenshot({ path: join(shots, 'wall-phone.png'), fullPage: true });
    await page.click('#evolved-places button >> nth=5'); const line = await page.locator('#evolved-one .line li').count(), one = (await page.textContent('#evolved-one p'))!; say(line > 1 && await page.getAttribute('#evolved-places button >> nth=5', 'aria-pressed') === 'true' && await page.evaluate(() => document.documentElement.scrollWidth <= 390), `a press shows the ${line} bodies it comes from, and the page still fits: "${one}"`);
    const evolving = async (more: number) => { const from = await bodies(); await page.waitForFunction((n) => room.evolved!.run.told >= n, from + more, { timeout: 2 * PATIENCE }); return (await bodies()) - from; };
    await page.click('text=Go on from here'); const went = await evolving(3), on = await told(); await page.click('#evolved-body >> text=Pause'); const held = await bodies(); await page.waitForTimeout(1500); say(went >= 3 && held === await bodies() && /2,00\d bodies have had their lesson, \d of them here/.test(on), `the recorded run goes on here, and Pause stops it: "${on}"`);
    await page.click('#evolved-one >> text=Put it in the room'); const put = await page.evaluate(() => ({ says: document.querySelector('#counters')!.textContent!, race: document.querySelector<HTMLButtonElement>('#race')!.disabled, points: room.walker.frame.points })); say(put.says.startsWith('This body evolved.') && !put.race, `one of them stands in the room, ready to race: "${put.says}"`);
    await page.click('#race'); await page.waitForFunction(() => room.race?.race.over, undefined, { timeout: PATIENCE }); say(await page.evaluate(() => room.race!.race.distances()[0]! > 100), `and it walks there as well: "${await page.textContent('#showing')}"`); await page.click('#back');
    await page.click('#evolved-body >> text=Start again from nothing'); const empty = await page.evaluate(() => room.evolved!.run.places.size), fresh = await evolving(6); await page.click('#evolved-body >> text=Pause'); const made = await page.evaluate(() => { const { seed, made, grades } = room.evolved!.run; return { seed, bodies: made.map(({ points, springs }) => ({ points, springs })), grades }; });
    const twin = new Breeding(made.seed); let same = 0; for (const [i, body] of made.bodies.entries()) { const { points, springs } = twin.next()!; if (JSON.stringify({ points, springs }) === JSON.stringify(body)) same++; if (made.grades[i]) twin.tell(i, made.grades[i]!); }
    const at = made.grades.findIndex((g) => g !== null), { exam } = await raise(lessonFor(twin.made[at]!, seedOf(made.seed, at)), BREED.lesson.generations, compiled().module), mark = made.grades[at]!;
    say(empty === 0 && fresh >= 6 && same === made.bodies.length && exam.upright === mark.upright && Math.abs(exam.lengths - mark.lengths) < 0.001, `a run from nothing empties the wall and fills it again. Its ${same} bodies are the ones that Node makes from the same seed, and body ${at + 1} came to the same ${mark.lengths} body lengths`);
    if (shots) await page.screenshot({ path: join(shots, 'wall-fresh.png'), fullPage: true });
    await page.focus('#evolved-open'); await page.keyboard.press('Enter'); say(!(await page.isVisible('#evolved')), 'the same button closes it');
  }, false);
}

/** A page from the same address frames the room, as the site does, and speaks the site's own messages. */
async function framed(): Promise<void> {
  const say = says('In the site\'s window'), HOST = '/play/host.html', host = `<!doctype html><meta charset="utf-8"><title>Host</title><style>body{margin:0}iframe{width:100%;height:100vh;border:0}</style><script>
    var told = []; addEventListener('message', (e) => told.push(e.data)); var ask = (m) => document.querySelector('iframe').contentWindow.postMessage({ v: 1, ...m }, location.origin);
  </script><iframe src="${PATH}"></iframe><script>document.querySelector('iframe').addEventListener('load', () => { ask({ type: 'hello', theme: 'dark', muted: false, reducedMotion: true }); ask({ type: 'control', name: 'floor', value: 'steps' }); ask({ type: 'control', name: 'swarm', value: 5000 }); });</script>`;
  await withBrowser((path) => (path === HOST ? { type: TYPES['html']!, body: host } : serve(path)), async (browser, address) => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 750 } }); page.on('pageerror', (e) => say(false, e.message)); await page.goto(address + HOST);
    const inner = page.frames()[1]!, told = () => page.evaluate(() => (globalThis as unknown as { told: { type: string; name?: string; value?: number }[] }).told), ask = (m: object) => page.evaluate((message) => (globalThis as unknown as { ask(m: object): void }).ask(message), m);
    await inner.waitForFunction(() => document.querySelector('#play')?.textContent === 'Play' && document.documentElement.dataset['theme'] === 'dark');
    const sight = await inner.evaluate(() => { const box = document.querySelector('#play')!.getBoundingClientRect(); return box.top > 0 && box.bottom < innerHeight; }); say(sight, 'the field, the counters and Play fit the window without scrolling');
    const asked = await inner.evaluate(() => ({ dress: document.querySelector<HTMLElement>('#dress')!.hidden, floor: document.querySelector<HTMLInputElement>('#floors input:checked')!.value, lesson: room.lesson === null }));
    say(asked.dress && asked.floor === 'steps' && asked.lesson, 'it takes the site\'s night and puts its own switches away, lays the floor that was asked for, and does not begin to learn');
    await inner.click('#play'); await inner.waitForFunction(() => (room.lesson?.curve.length ?? 0) >= 3, undefined, { timeout: PATIENCE }); await page.waitForTimeout(1200);
    const near = await inner.evaluate(() => Math.max(...[...document.querySelectorAll<HTMLInputElement>('input[name=swarm]')].map((i) => Number(i.value)).filter((n) => n <= 5000))), names = (await told()).map((m) => m.name ?? m.type), values = (await told()).filter((m) => m.name === 'generation').map((m) => m.value!), swarm = await inner.evaluate(() => Number(document.querySelector<HTMLInputElement>('input[name=swarm]:checked')!.value));
    say(names[0] === 'ready' && ['generation', 'walking'].every((n) => names.includes(n)) && values.every((v, i) => !i || v > values[i - 1]!) && swarm === near, `it says it is ready, and then how the lesson goes: generation ${values.join(', ')}. A swarm of 5,000 becomes one of ${swarm}, the next one down on the dial`);
    await ask({ type: 'pause' }); await page.waitForTimeout(300); const rested = await inner.evaluate(async () => { const { work } = room.lesson!; await new Promise((go) => setTimeout(go, 700)); return room.lesson!.work === work && room.lesson!.playing; });
    await ask({ type: 'resume' }); const on = await inner.evaluate(() => room.lesson!.work); await inner.waitForFunction((n) => room.lesson!.work > n, on, { timeout: PATIENCE }); say(rested, 'it rests while the site asks for it, and goes on afterwards');
    await ask({ type: 'control', name: 'creature', value: 'worm' }); await inner.waitForFunction(() => document.querySelector<HTMLInputElement>('#zoo input:checked')!.value === 'worm' && (room.lesson?.curve.length ?? 0) > 0, undefined, { timeout: PATIENCE });
    say(true, 'another creature takes its place, and learns because the one before it was learning');
  }, false);
}

const began = performance.now(), asked = visits.split(','), all: Record<string, () => Promise<void>> = { gpu: () => visit('gpu'), cpu: () => visit('cpu'), draw: draws, recorded, look: looks, board: () => board('cpu'), 'board-gpu': () => board('gpu'), world: () => world('cpu'), 'world-gpu': () => world('gpu'), food: () => food('cpu'), 'food-gpu': () => food('gpu'), course: () => course('cpu'), 'course-gpu': () => course('gpu'), wall, site: framed };
const unknown = asked.filter((name) => !(name in all)); if (unknown.length) throw new Error(`There is no visit called ${unknown.join(', ')}`);
/** The software GPU takes most of a processor to itself, so the visits without one share the rest, one after the other. */
const inTurn = async (...names: string[]) => { for (const name of names) if (asked.includes(name)) await all[name]!(); };
await Promise.all([inTurn('gpu', 'board-gpu', 'world-gpu', 'food-gpu', 'course-gpu'), inTurn('cpu', 'draw', 'recorded', 'look', 'board', 'world', 'food', 'course', 'wall', 'site')]);
console.log(`${((performance.now() - began) / 1000).toFixed(0)} seconds`);
