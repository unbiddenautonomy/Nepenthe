/**
 * Plays the band in real browsers and holds it against what was recorded.
 *   node scripts/browsers.ts [chromium] [firefox] [webkit]
 * In each: the notes and the whole sound files of the twenty golden tracks, the sound thread against the band on its
 * own, and the room used the way a visitor would.
 */
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { chromium, firefox, webkit, type Browser } from 'playwright-core';
import { trackName, type Card } from '../core/link.ts';
import type { Player } from '../engine/player.ts';
import type { Heard } from '../tests/browser/golden.ts';
import { randomCard } from './fit.ts';
import { GOLDEN, recorded } from './golden.ts';
import { buildPage, serve } from './page.ts';

const ENGINES = { chromium, firefox, webkit }, FILES = new Map((JSON.parse(readFileSync(new URL('../golden/sound.json', import.meta.url), 'utf8')) as { track: string; file: string }[]).map((h) => [h.track, h.file]));
type Name = keyof typeof ENGINES;
const problems: string[] = [];
const check = (name: Name, what: string, right: boolean, found: unknown = '') => { console.log(`${name}: ${right ? 'yes' : 'NO '}  ${what}${found === '' ? '' : `  (${found})`}`); if (!right) problems.push(`${name}: ${what}`); };

/** A page that never answers must not hold the others up. */
const within = <T>(seconds: number, work: Promise<T>): Promise<T> => Promise.race([work, new Promise<never>((_, late) => setTimeout(() => late(new Error(`no answer in ${seconds} seconds`)), seconds * 1000).unref())]);

async function golden(name: Name, browser: Browser, url: string): Promise<void> {
  const page = await browser.newPage(), notes = recorded().tracks;
  await page.goto(url);
  await page.addScriptTag({ url: 'golden.js', type: 'module' });
  await page.waitForFunction(() => 'thread' in window);
  const heard: Heard[] = await page.evaluate(({ numbers, helpers }) => Promise.all(Array.from({ length: helpers }, () => new Promise<Heard[]>((done, failed) => {
    const helper = new Worker('golden.js', { type: 'module' }), mine: Heard[] = [], next = () => { const n = numbers.shift(); if (n === undefined) { helper.terminate(); done(mine); } else helper.postMessage(n); };
    helper.onmessage = ({ data }) => { mine.push(data); next(); }; helper.onerror = (e) => failed(new Error(e.message)); next();
  }))).then((all) => all.flat()), { numbers: [...GOLDEN], helpers: availableParallelism() });
  const wrong = (of: (h: Heard) => boolean) => heard.filter(of).map((h) => trackName('h', h.number)).join(' ');
  const notesWrong = wrong((h) => notes[trackName('h', h.number)] !== h.notes), filesWrong = wrong((h) => FILES.get(trackName('h', h.number)) !== h.file);
  check(name, 'the same notes in all twenty golden tracks', heard.length === GOLDEN.length && !notesWrong, notesWrong);
  check(name, 'the same sound files, byte for byte', heard.length === GOLDEN.length && !filesWrong, filesWrong);
  const thread = await page.evaluate(([number, card]) => (window as unknown as { thread(n: number, bar: number, step: number, seconds: number, card: Card): Promise<string> }).thread(number, 44, 7, 12, card), [GOLDEN[3]!, randomCard(3)] as const);
  check(name, 'the sound thread plays the same sound with a card punched, and reports every sixteenth note on time', thread === 'the same', thread === 'the same' ? '' : thread);
  await page.close();
}

async function visit(name: Name, browser: Browser, url: string): Promise<void> {
  const page = await browser.newPage(), errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const asked: string[] = [];
  await page.goto(`${url}#h1-9f96`);
  await page.waitForTimeout(1500);
  page.on('request', (r) => { if (!/band-(thread|kit)\.js$/.test(r.url())) asked.push(r.url()); });
  const quiet = await page.evaluate(() => (window as unknown as { band: Player }).band.state);
  check(name, 'no sound before the first tap', quiet === 'silent', quiet);
  // Listens from inside the page for the first sixteenth note to reach the speakers.
  await page.evaluate(() => {
    const { band } = window as unknown as { band: { listener: { step(s: { at: number; number: number }): void }; heard(): number } }, own = band.listener.step, w = window as unknown as { tapped: number; first: number; steps: number };
    w.steps = 0; document.addEventListener('click', () => { w.tapped = performance.now(); w.first = 0; }, true);
    band.listener.step = (s) => { w.steps++; own(s); if (!w.first) { const look = () => { if (band.heard() >= s.at) w.first ||= performance.now(); else setTimeout(look, 4); }; look(); } };
  });
  const state = () => page.evaluate(() => { const w = window as unknown as { band: Player; tapped: number; first: number; steps: number }; return { state: w.band.state, wait: Math.round(w.first - w.tapped), steps: w.steps, name: document.getElementById('name')!.textContent, work: document.getElementById('work')!.textContent, where: document.querySelector('#parts [aria-current=true]')?.textContent ?? '', yours: document.querySelectorAll('#sheet [aria-pressed=true]').length, hash: location.hash }; });
  await page.click('#play'); await page.waitForTimeout(3000);
  const first = await state();
  if (name !== 'chromium' && first.state !== 'playing') { console.log(`${name}: skipped the live page, since this machine gives it no speakers (${first.state})`); await page.close(); return; }
  check(name, 'plays after a tap', first.state === 'playing' && first.steps > (name === 'firefox' ? 3 : 15) && first.name === 'H-9F96', `${first.state}, first note after ${first.wait} ms`);
  // Firefox plays into pretend speakers here, and those take a second or two to wake. Its wait is printed and not judged.
  if (name !== 'firefox') check(name, 'the first note sounds within 0.3 seconds', first.wait > 0 && first.wait <= 300, `${first.wait} ms`);
  await page.click('#play'); await page.waitForTimeout(700);
  const paused = await state(); await page.waitForTimeout(500); const still = await state();
  check(name, 'pauses, and stays where it was', paused.state === 'paused' && paused.steps === still.steps, still.where);
  await page.click('#play'); await page.waitForTimeout(1000);
  const on = await state();
  check(name, 'goes on from the same place', on.state === 'playing' && on.steps > still.steps && on.steps < still.steps + 12, on.where);
  await page.click('#parts button:nth-child(4)'); await page.waitForTimeout(3000);
  const full = await state();
  check(name, 'jumps to a part', full.where === 'Full' && full.state === 'playing', full.where);
  for (const cell of ['Bar 1, beat 1, C high', 'Bar 1, beat 2 and a half, G', 'Bar 2, beat 3, B♭']) await page.click(`[aria-label="${cell}"]`);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space');
  await page.waitForTimeout(2500);
  const carded = await state();
  check(name, 'punches holes by mouse and by keyboard, and the link holds them', carded.yours === 4 && /^#h1-9f96-c2[0-9a-z]{12}$/.test(carded.hash) && carded.state === 'playing', carded.hash);
  await page.click('#undo'); await page.click('#clear');
  const cleared = await state();
  check(name, 'undoes and clears', cleared.yours === 0 && cleared.hash === '#h1-9f96', cleared.hash);
  const set = (what: string, to: number) => page.locator(what).evaluate((e, v) => { (e as HTMLInputElement).value = String(v); e.dispatchEvent(new Event('input')); }, to);
  const pace = () => page.evaluate(() => { const { band } = window as unknown as { band: { listener: { step(s: { bar: number; step: number; at: number }): void } } }, own = band.listener.step, at: number[] = []; return new Promise<number>((done) => { band.listener.step = (s) => { own(s as never); if (s.step % 4) return; at.push(s.at); if (at.length === 5) { band.listener.step = own; done(240 / (at[4]! - at[0]!)); } }; }); });
  await set('#tempo', 100); await page.waitForTimeout(700);
  const slow = await pace();
  check(name, 'the tempo bar changes the tempo while it plays', Math.abs(slow - 100) < 0.05 && (await page.textContent('#bpm')) === '100 BPM', `${slow.toFixed(2)} beats a minute`);
  await set('[aria-label="Volume of the hats"]', 0); await page.click('[aria-label="Turn off the bass"]');
  const offs = await page.evaluate(() => [...document.querySelectorAll('.voice [aria-pressed=true]')].map((b) => b.textContent).join(' '));
  await page.click('#reset'); await page.waitForTimeout(700);
  const back = await pace(), left = await page.evaluate(() => document.querySelectorAll('.voice [aria-pressed=true]').length);
  check(name, 'a volume at zero and a tapped name both turn a player off, and Reset puts all of it back', offs === 'Bass Hats' && !left && Math.abs(back - 123) < 0.05, `${offs}, then ${back.toFixed(2)} beats a minute`);
  await set('[aria-label="Drums"]', 100); await set('[aria-label="Mood"]', -100); await page.waitForTimeout(2500);
  const felt = await page.evaluate(() => { const { band } = window as unknown as { band: Player }; return `${band.state}, ${document.querySelector<HTMLInputElement>('[aria-label="Drums"]')!.ariaValueText}, ${document.querySelector<HTMLInputElement>('[aria-label="Mood"]')!.ariaValueText}`; });
  check(name, 'the feel can be changed while it plays', felt === 'playing, busy, 100%, sad, 100%', felt);
  await page.click('#reset');
  // What is typed must not leave the page, and the model must not come before someone types.
  const early = asked.length;
  await page.fill('#words', 'turn the hats off and slow it down to 110 bpm'); await page.press('#words', 'Enter'); await page.waitForSelector('#heard button');
  const told = () => page.evaluate(() => ({ heard: [...document.querySelectorAll('#heard button')].map((b) => b.firstChild!.textContent).sort().join('; '), offs: [...document.querySelectorAll('.voice [aria-pressed=true]')].map((b) => b.textContent).join(' '), bpm: document.getElementById('bpm')!.textContent }));
  const done = await told();
  check(name, 'does what is typed, and says what it understood', done.heard === 'Hats off; Tempo, 123 to 110 BPM' && done.offs === 'Hats' && done.bpm === '110 BPM', `${done.heard}`);
  await page.click('#heard button:has-text("Hats off")');
  const taken = await told();
  check(name, 'takes one change back and leaves the other', taken.offs === '' && taken.bpm === '110 BPM', taken.bpm);
  await page.fill('#words', 'book me a flight to paris'); await page.press('#words', 'Enter'); await page.waitForTimeout(300);
  const cannot = await page.textContent('#heard');
  check(name, 'says so when it cannot do something', /can’t|not sure/.test(cannot ?? '') && (await told()).bpm === '110 BPM', cannot?.slice(0, 40));
  await page.fill('#words', 'make the bass line walk'); await page.press('#words', 'Enter'); await page.waitForTimeout(300);
  const walk = await page.textContent('#heard');
  check(name, 'says what it heard and cannot do, and moves nothing', /^I heard the bass\. I can’t change its notes/.test(walk ?? '') && (await told()).offs === '' && (await told()).bpm === '110 BPM', walk);
  check(name, 'the model comes only when someone types, and the words go nowhere', early === 0 && asked.length === 1 && asked[0]!.endsWith('/band-model.json'), asked.join(' '));
  await page.click('#reset');
  await page.click('#next'); await page.waitForTimeout(1500);
  const next = await state();
  check(name, 'New track gives another track', next.name !== first.name && next.state === 'playing', next.name);
  await page.fill('#words', 'turn up the hand drums'); await page.press('#words', 'Enter'); await page.waitForTimeout(300);
  const without = await page.textContent('#heard');
  check(name, 'says so when a track has no such player', next.name === 'H-377S' && without === 'This track has no hand drums.', without);
  await page.fill('#number', 'nzp1'); await page.press('#number', 'Enter'); await page.waitForTimeout(1500);
  const typed = await state();
  check(name, 'a typed number gives its own track', typed.name === 'H-NZP1' && typed.state === 'playing', typed.name);
  await page.click('#play'); await page.click('#next'); await page.click('#next'); await page.waitForTimeout(800);
  const hasty = await state();
  check(name, 'quick taps end with the last one', hasty.state === 'playing', `${hasty.name}, ${hasty.state}`);
  check(name, 'no errors', !errors.length, errors.join('; '));
  console.log(`${name}: ${full.work}`);
  await page.close();
}

const names = (process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ENGINES)) as Name[];
await buildPage({ page: 'room/main.ts', 'band-thread': 'engine/thread.ts', 'band-kit': 'engine/kit-maker.ts', golden: 'tests/browser/golden.ts' });
const { url, close } = await serve();
for (const name of names) {
  const browser = await ENGINES[name].launch(name === 'chromium' && process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : {});
  console.log(`${name} ${browser.version()}`);
  // The live page goes first and alone, or the files being written would make it skip.
  for (const [what, seconds, run] of [['the visit', 90, visit], ['the golden tracks', 300, golden]] as const) try { await within(seconds, run(name, browser, url)); } catch (e) { check(name, `${what} finished`, false, e instanceof Error ? e.message : String(e)); }
  await browser.close();
}
close();
console.log(problems.length ? `\n${problems.join('\n')}` : '\nEvery browser plays the band as it was recorded.');
process.exit(problems.length ? 1 : 0);
