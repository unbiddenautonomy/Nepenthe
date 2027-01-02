/**
 * Plays the band in real browsers and holds it against what was recorded.
 *   node scripts/browsers.ts [chromium] [firefox] [webkit] [--visit]
 * In each: the notes and the whole sound files of the twenty golden tracks, the sound thread against the band on its
 * own, and the room used the way a visitor would. `--visit` does only the last of these.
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
  const set = (what: string, to: number) => page.locator(`[aria-label="${what}"]`).evaluate((e, v) => { (e as HTMLInputElement).value = String(v); e.dispatchEvent(new Event('input')); }, to);
  const pace = () => page.evaluate(() => { const { band } = window as unknown as { band: { listener: { step(s: { bar: number; step: number; at: number }): void } } }, own = band.listener.step, at: number[] = []; return new Promise<number>((done) => { band.listener.step = (s) => { own(s as never); if (s.step % 4) return; at.push(s.at); if (at.length === 5) { band.listener.step = own; done(240 / (at[4]! - at[0]!)); } }; }); });
  const bpm = () => page.textContent('#dials output'), offs = () => page.evaluate(() => [...document.querySelectorAll('.voice > button:first-child[aria-pressed=true]')].map((b) => b.textContent).join(' ')), text = (what: string) => page.evaluate((w) => (document.querySelector(w) as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), what);
  await set('Tempo', 100); await page.waitForTimeout(700);
  const slow = await pace();
  check(name, 'the tempo fader changes the tempo while it plays', Math.abs(slow - 100) < 0.05 && (await bpm()) === '100 BPM', `${slow.toFixed(2)} beats a minute`);
  await set('Volume of the hats', 0); await page.click('[aria-label="Turn off the bass"]');
  const off = await offs();
  await page.click('#reset'); await page.waitForTimeout(700);
  const back = await pace(), left = await offs();
  check(name, 'a volume at zero and a tapped name both turn a player off, and Reset puts all of it back', off === 'Bass Hats' && !left && Math.abs(back - 123) < 0.05, `${off}, then ${back.toFixed(2)} beats a minute`);
  // Everything by hand, and all of it in the link.
  await page.click('[aria-label="New part for the bass"]'); await page.click('[aria-label="Keep the part of the bass"]'); await page.selectOption('[aria-label="Instrument of the chords"]', 'reeds'); await set('How busy the tune is', -60); await set('Pump', 80); await page.click('#parts-new'); await page.waitForTimeout(300);
  const mine = (await state()).hash;
  check(name, 'the dice, the pin, the instruments and the pump work, and the link holds them', /^#h1-9f96-f[0-9a-z]{4}-i5-p[0-9a-z]{14}$/.test(mine) && (await state()).state === 'playing', mine);
  const other = await browser.newPage(); await other.goto(`${url}${mine}`); await other.waitForTimeout(600);
  check(name, 'the link opens the same version somewhere else', (await other.evaluate(() => `${location.hash} ${document.querySelector<HTMLSelectElement>('[aria-label="Instrument of the chords"]')!.value} ${document.querySelector<HTMLInputElement>('[aria-label=Pump]')!.value}`)) === `${mine} reeds 80`);
  await other.close();
  const dots = await page.locator('#dots button').count(); await page.click('#dots button:nth-child(1)');
  const first2 = (await state()).hash; await page.click('#dots button:last-child');
  check(name, 'a dot for each change, and a way back to any of them', dots >= 8 && first2 === '#h1-9f96' && (await state()).hash === mine, `${dots} dots`);
  // What the band is told while a button is held.
  await page.evaluate(() => { const w = window as unknown as { band: Record<'feel' | 'lineup' | 'now', (x?: unknown) => void>; told: string[] }; w.told = []; for (const k of ['feel', 'lineup', 'now'] as const) { const own = w.band[k].bind(w.band); w.band[k] = (x) => { w.told.push(k + JSON.stringify(x ?? '')); own(x); }; } });
  const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told.splice(0).join(' '));
  await page.hover('#written'); await page.mouse.down(); await page.waitForTimeout(150); const down = await told(); await page.mouse.up(); await page.waitForTimeout(50); const up = await told();
  check(name, 'As written plays at once while it is held, and the visitor’s own comes back', /"pump":0\D.*lineup.*"rolls":\{\}.*now/.test(down) && /"pump":0\.8.*lineup.*reeds.*now/.test(up) && (await state()).hash === mine);
  await page.click('#reset'); await told();
  // What is typed must not leave the page, and the model must not come before someone types.
  const early = asked.length, typed = async (words: string) => { await page.fill('#words', words); await page.waitForTimeout(150); }, ask = async (words: string) => { await typed(words); await page.press('#words', 'Enter'); await page.waitForTimeout(300); return text('#heard'); };
  const fresh = await browser.newPage(); await fresh.goto(`${url}#h1-9f96`); await fresh.click('#tries button'); await fresh.waitForSelector('#heard .quiet', { timeout: 9000 }).catch(() => {}); await fresh.waitForTimeout(300);
  const tried = await fresh.evaluate(() => `${document.querySelector<HTMLInputElement>('#words')!.value}: ${document.querySelector<HTMLElement>('#heard')!.innerText.replace(/\s+/g, ' ').trim()}`); await fresh.click('#words'); await fresh.waitForTimeout(100); await fresh.keyboard.type('darker'); const then = await fresh.inputValue('#words'); await fresh.close();
  check(name, 'an example can be pressed first, and its answer stays', /^\w.*: .+ Undo Not what I meant$/.test(tried) && then === 'darker', `${tried}, then ${then}`);
  await page.click('#words'); await page.waitForFunction(() => { const i = document.querySelector<HTMLInputElement>('#words')!; i.value = 'darker'; i.dispatchEvent(new Event('input')); return !!document.querySelector('#under mark'); }, null, { polling: 200 });
  // The rings slide into place, and a busy machine takes its time over that.
  const marks = async () => { await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))).then(() => {})); return page.evaluate(() => ({ marks: [...document.querySelectorAll('#under mark')].map((m) => `${m.firstChild!.textContent}=${m.lastChild!.textContent}`).join('; '), rings: [...document.querySelectorAll('.slide i.on')].map((i) => `${(i.previousElementSibling as HTMLInputElement).ariaLabel} ${i.getBoundingClientRect().left + 13 < i.previousElementSibling!.getBoundingClientRect().left + i.previousElementSibling!.getBoundingClientRect().width / 2 ? 'left' : 'right'}`).join('; ') })); };
  await typed('so dark'); const dark = await marks(); await typed('not so dark, no hats'); const turned = await marks();
  check(name, 'words are underlined as they are typed, and “not” turns the ring round', dark.marks === 'dark=Darker' && dark.rings === 'Brightness left' && turned.marks === 'dark=Brighter; hats=Hats off' && turned.rings === 'Brightness right; Volume of the hats left', `${turned.marks}, ${turned.rings}`);
  check(name, 'nothing changes until Enter', (await state()).hash === '#h1-9f96' && !(await offs()) && !(await told()));
  await page.check('#follow'); await typed('a lot darker'); const live = await told(); await page.press('#words', 'Escape'); await page.waitForTimeout(50);
  check(name, 'with Live on the band follows, and goes back when the line is emptied', /"bright":-1/.test(live) && /"bright":0/.test(await told()) && (await state()).hash === '#h1-9f96'); await page.uncheck('#follow');
  const done = await ask('turn the hats off and slow it down to 110 bpm');
  check(name, 'does what is typed, and says what it understood', done === 'Hats off Undo Tempo, 123 to 110 BPM Undo Not what I meant' && (await offs()) === 'Hats' && (await bpm()) === '110 BPM', done);
  await page.click('#heard button:has-text("Hats off")');
  check(name, 'takes one change back and leaves the other', !(await offs()) && (await bpm()) === '110 BPM');
  const more = await ask('organ chords'), again = await ask('another one'); await ask('undo');
  check(name, 'goes on from the last change', more.startsWith('Reed organ') && again.startsWith('Another one') && (await state()).hash === '#h1-9f96-t110-i5', `${more}; ${again}`);
  const cannot = await ask('tell me a joke'), walk = await ask('make the bass line walk');
  check(name, 'says so when it cannot do something, and moves nothing', /can’t|not sure/.test(cannot) && /^I heard the bass/.test(walk) && (await state()).hash === '#h1-9f96-t110-i5', walk);
  // Teaching it a word, and finding it again after a reload.
  await page.click('#reset'); await ask('make it zonky'); await page.click('.quiet'); await set('Drums', 60); await set('Brightness', 40); const means = await text('#means'); await page.click('#meant'); await page.click('#reset');
  const zonky = await ask('a bit zonky'), hash = (await state()).hash;
  check(name, 'learns a word from what is done by hand', means === 'So far: brighter, busier drums.' && zonky.startsWith('zonky: brighter, busier drums') && (await text('#mine')).startsWith('zonky brighter, busier drums'), `${means} ${zonky}`);
  check(name, 'keeps a score, and its misses', (await page.textContent('#yours')) !== 'Nothing yet' && /miss/.test((await page.textContent('#copy')) ?? ''), (await page.textContent('#yours')) ?? '');
  check(name, 'the model comes only when someone types, and the words go nowhere', early === 0 && asked.length === 1 && asked[0]!.endsWith('/band-model.json'), asked.join(' '));
  await page.reload(); await page.waitForTimeout(800);
  check(name, 'a reload keeps the version and the words', (await state()).hash === hash && (await text('#mine')).startsWith('zonky'), hash);
  await page.click('#play'); await page.waitForTimeout(1200); await page.click('#next'); await page.waitForTimeout(1500);
  const next = await state();
  check(name, 'New track gives another track', next.name !== first.name && next.state === 'playing', next.name);
  await page.click('#words'); await page.waitForTimeout(800); const without = await ask('hand drums a bit quieter');
  check(name, 'says so when a track has no such player', next.name === 'H-377S' && without === 'This track has no hand drums.', without);
  await page.click('#hands'); await page.waitForTimeout(100); const joined = await page.locator('[aria-label="New part for the hand drums"]').count(); check(name, 'hand drums can join it', joined === 1, `${joined} ${(await state()).hash}`);
  await page.fill('#number', 'nzp1'); await page.press('#number', 'Enter'); await page.waitForTimeout(1500);
  const given = await state();
  check(name, 'a typed number gives its own track', given.name === 'H-NZP1' && given.state === 'playing', given.name);
  await page.click('#play'); await page.click('#next'); await page.click('#next'); await page.waitForTimeout(800);
  const hasty = await state();
  check(name, 'quick taps end with the last one', hasty.state === 'playing', `${hasty.name}, ${hasty.state}`);
  check(name, 'no errors', !errors.length, errors.join('; '));
  console.log(`${name}: ${full.work}`);
  await page.close();
}

const wanted = process.argv.slice(2).filter((a) => a !== '--visit'), names = (wanted.length ? wanted : Object.keys(ENGINES)) as Name[];
await buildPage({ page: 'room/main.ts', 'band-thread': 'engine/thread.ts', 'band-kit': 'engine/kit-maker.ts', golden: 'tests/browser/golden.ts' });
const { url, close } = await serve();
for (const name of names) {
  const browser = await ENGINES[name].launch(name === 'chromium' && process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : {});
  console.log(`${name} ${browser.version()}`);
  // The live page goes first and alone, or the files being written would make it skip.
  for (const [what, seconds, run] of [['the visit', 120, visit], ['the golden tracks', 300, golden]] as const) if (run === visit || !process.argv.includes('--visit')) try { await within(seconds, run(name, browser, url)); } catch (e) { check(name, `${what} finished`, false, e instanceof Error ? e.message : String(e)); }
  await browser.close();
}
close();
console.log(problems.length ? `\n${problems.join('\n')}` : '\nEvery browser plays the band as it was recorded.');
process.exit(problems.length ? 1 : 0);
