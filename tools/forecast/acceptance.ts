/**
 * Opens the built room the way a visitor does, with a few of one real night's files behind it. The first three visits bet
 * by mouse, by touch on a phone, and by keys alone. The fourth comes back two days after a bet and finds it graded. The
 * fifth goes through the league, the models and the bench, the sixth trains models in the workshop, and the seventh opens the four
 * panels behind the room. The eighth reads every colour of text by day and by night. The ninth opens the room inside the site's
 * window, and the tenth with other settings beside the page. The last ones come when a file is missing, when nothing can be loaded, and when the newest run is too old.
 *   npm run build -w @nepenthe/graded-forecast && npm run acceptance -w @nepenthe/graded-forecast
 *   --shots <folder> keeps pictures of what it saw, and --visits mouse,touch,keys,graded,models,workshop,panels,looks,site,setting,trouble picks what to run
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';
import { dayOf, textOf } from '../../packages/graded-forecast/core/days.ts';
import { TEMPERATURE, WEATHER, type League, type Today } from '../../packages/graded-forecast/core/pack.ts';
import type { Forecast } from '../../packages/graded-forecast/core/weather.ts';
import places from '../../packages/graded-forecast/places.json' with { type: 'json' };
import { contrast, MIN_TEXT } from '../../src/lib/paint.ts';
import { words } from '../contrast.ts';

const { values: { shots, visits } } = parseArgs({ options: { shots: { type: 'string' }, visits: { type: 'string', default: 'mouse,touch,keys,graded,models,workshop,panels,looks,site,setting,trouble' } } });
if (shots) mkdirSync(shots, { recursive: true });
const PATH = '/play/graded-forecast/', DATA = `${PATH}data/`, room = process.env['OUT_DIR'] ?? join(import.meta.dirname, '../../public', PATH), night = join(import.meta.dirname, '../../packages/graded-forecast/tests/fixture');
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };
const today = JSON.parse(readFileSync(join(night, 'today.json'), 'utf8')) as Today, forecast = JSON.parse(readFileSync(join(night, 'forecast.json'), 'utf8')) as Forecast, league = JSON.parse(readFileSync(join(night, 'league.json'), 'utf8')) as League, table = league.temperature.replayed.airport;
const run = dayOf(today.run), last = dayOf(today.last!.day), delhi = places.findIndex((p) => p.id === 'delhi');

type Files = (name: string) => Buffer | string | null;
/** The files as the job packed them. The layers that the fixture leaves out are flat. */
const packed: Files = (name) => { const file = join(night, name); return existsSync(file) ? readFileSync(file) : name.startsWith('map/') ? Buffer.alloc(forecast.map.rows * forecast.map.columns * 61) : null; };
/** The same night with another date on it. Its numbers stay as they are. */
const dated = (day: number): Files => (name) => (name === 'today.json' ? JSON.stringify({ ...today, run: textOf(day), last: { ...today.last!, day: textOf(day - 1) } }) : name === 'forecast.json' ? JSON.stringify({ ...forecast, run: textOf(day) }) : packed(name));
let files: Files = packed;
/** Every path that was asked for. */
const asks: string[] = [];
/** The bets that were sent to the crowd, as they came, and whether the site is too busy to take one. */
let sent: string[] = [], busy = false;
/** What `setting.json` says instead of what was built, and a page around the room that writes down what it is told, as the site's window does. */
let setting: object | null = null;
const WINDOW = `<!doctype html><title>Window</title><body style="margin:0"><script>
const told = []; addEventListener('message', (e) => told.push(e.data));
const frame = document.body.appendChild(Object.assign(document.createElement('iframe'), { src: '${PATH}' + location.search, style: 'width:100%;height:98vh;border:0' })), ask = (m) => frame.contentWindow.postMessage({ v: 1, ...m }, location.origin);
frame.onload = () => ask({ type: 'hello', theme: 'dark', muted: false, reducedMotion: true });
</script>`;

const says = (who: string) => (ok: boolean, text: string): void => { if (!ok) process.exitCode = 1; console.log(`${ok ? 'pass' : 'FAIL'}  ${who}: ${text}`); };
/** An hour of a day in India, as the page's test clock takes it. */
const at = (day: number, time: string): string => new Date(Date.parse(`${textOf(day)}T${time}:00+05:30`)).toISOString();

const server = createServer((asked, answer) => {
  const path = new URL(asked.url ?? '/', 'http://localhost').pathname, file = join(room, path.slice(PATH.length) || 'index.html');
  asks.push(path);
  if (path === '/api/forecast/bet' && asked.method === 'POST') {
    let text = '';
    asked.on('data', (part: Buffer) => { text += part.toString(); }).on('end', () => { if (!busy) sent.push(text); answer.statusCode = busy ? 429 : 204; answer.end(); });
    return;
  }
  const body = path === '/window' ? WINDOW : path === `${PATH}setting.json` && setting ? JSON.stringify(setting) : path.startsWith(DATA) ? files(path.slice(DATA.length)) : path.startsWith(PATH) && existsSync(file) ? readFileSync(file) : null;
  // A browser asks for the icon by itself.
  answer.statusCode = path === '/favicon.ico' ? 204 : body === null ? 404 : 200;
  if (body !== null) answer.setHeader('content-type', TYPES[path.endsWith('/') || path === '/window' ? 'html' : path.split('.').at(-1)!] ?? 'application/octet-stream');
  answer.end(body);
});
await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, local = '/opt/pw-browsers/chromium';
const browser: Browser = await chromium.launch(existsSync(local) ? { executablePath: local } : { channel: 'chromium' });

interface Visit { page: Page; wrong: string[]; again: (now: string, city?: string) => Promise<void> }
async function open(options: BrowserContextOptions, now: string, theme: 'light' | 'dark' = 'light', city = 'delhi'): Promise<Visit> {
  const context = await browser.newContext({ deviceScaleFactor: 1, ...options }), page = await context.newPage(), wrong: string[] = [];
  page.setDefaultTimeout(15_000);
  await page.addInitScript((t) => { localStorage['theme'] ??= t; }, theme);
  page.on('pageerror', (e) => wrong.push(e.message));
  // The store is not there, which a browser reports as an error, and the page is meant to go on.
  page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.includes('/api/forecast/')) wrong.push(`${m.text()} ${m.location().url}`); });
  page.on('request', (r) => { if (!r.url().startsWith(address) && !/^(data|blob):/.test(r.url())) wrong.push(`It asked another site: ${r.url()}`); });
  const again = async (time: string, place = city) => { await page.goto(`${address}${PATH}?city=${place}&now=${time}`); await page.waitForSelector('html[data-ready], #notice:not([hidden])'); };
  await again(now);
  return { page, wrong, again };
}
const picture = async (page: Page, name: string): Promise<void> => { if (!shots) return; await page.waitForTimeout(900); await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }); };

/** All that the city's part of the page and the models' part show, or tell a screen reader. */
const told = (page: Page): Promise<string> => page.evaluate(() => {
  const out: string[] = [];
  for (const root of document.querySelectorAll<HTMLElement>('#city, #lab')) {
    out.push(root.innerText);
    for (const e of root.querySelectorAll('*')) if (e.checkVisibility()) for (const name of ['aria-label', 'aria-valuetext', 'title', 'alt']) out.push(e.getAttribute(name) ?? '');
  }
  return out.join('\n');
});
/** What the forecasters say of tomorrow evening in Delhi, as the page writes it. */
const spoken = (ahead = 1): string[] => (['ai', 'physics', 'best'] as const).map((who) => `${today.pm[who][delhi]![ahead - 1]!.toFixed(1)}°`);
/** Goes down to the models, and waits until they are open. */
const arrive = async (page: Page): Promise<void> => { await page.locator('#lab').scrollIntoViewIfNeeded(); await page.waitForSelector('#big-picture:not([hidden])'); };
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const kept = (page: Page): Promise<{ day: number; city: string; temp: number; saw: boolean }[]> => page.evaluate(() => JSON.parse(localStorage.getItem('graded-forecast:bets') ?? '[]'));

const VISITS: Record<string, () => Promise<void>> = {
  async mouse() {
    const say = says('By mouse'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await arrive(page);
    const before = await told(page), numbers = spoken();
    say(numbers.every((n) => !before.includes(n)) && !(await page.isVisible('#look')) && !(await page.locator('.said li').count()), 'no forecaster’s number for tomorrow is on screen or read out before the bet');
    await page.waitForFunction(() => { const c = document.querySelector<HTMLCanvasElement>('#map canvas')!; return c.width > 0 && new Set(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data).size > 100; });
    say(true, 'the map is painted');
    await picture(page, 'laptop-1-bet');
    await page.locator('.thermometer').scrollIntoViewIfNeeded();
    const slider = (await page.locator('.thermometer input').boundingBox())!, shown = () => page.innerText('.thermometer output'), first = await shown();
    await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2); await page.mouse.down(); await page.mouse.move(slider.x + slider.width * 0.7, slider.y + slider.height / 2, { steps: 5 }); await page.mouse.up();
    const bet = await shown();
    say(bet !== first, `the thermometer moves from ${first} to ${bet}`);
    await page.click('text=Lock my bet');
    const after = await told(page), [stored] = await kept(page);
    say(numbers.every((n) => after.includes(n)) && after.includes(`Locked: ${bet}`), `once it is locked, all three forecasters show: ${numbers.join(', ')}`);
    say(stored?.day === run + 1 && stored.temp === parseFloat(bet) && !stored.saw, 'the bet is kept on the device, for tomorrow');
    await page.waitForFunction(() => localStorage.getItem('graded-forecast:bets')!.includes('"sent":true'));
    const { device, ...rest } = JSON.parse(sent[0]!) as Record<string, unknown>;
    say(sent.length === 1 && /^[0-9a-f]{32}$/.test(String(device)) && JSON.stringify(rest) === JSON.stringify({ v: 1, day: textOf(run + 1), city: 'delhi', temp: parseFloat(bet), rain: 0.2 }), `the crowd gets the bet and a random number: ${sent[0]}`);
    await picture(page, 'laptop-2-locked');
    await page.locator('#strips').scrollIntoViewIfNeeded();
    const when = () => page.innerText('#when'), then = await when(), strips = (await page.locator('#strips').boundingBox())!;
    await page.mouse.move(strips.x + strips.width * 0.6, strips.y + 60);
    say((await when()) !== then, 'pointing at the strips moves the map to that hour');
    await page.click('[data-city=mumbai]');
    say((await page.inputValue('#pick')) !== String(delhi) && (await page.innerText('#bet')).includes('Mumbai'), 'a click on a city opens it');
    for (const name of ['Rain', 'Wind', 'Physics model', 'Where they differ', 'Temperature', 'AI model']) await page.click(`.bar button:text-is("${name}")`);
    await page.click('.bar button:text-is("All seven")');
    const mumbai = places.findIndex((p) => p.id === 'mumbai'), seven = WEATHER.map((who) => today.pm[who][mumbai]![0]!), apart = `${(Math.max(...seven) - Math.min(...seven)).toFixed(1)}°`;
    // The numbers on the map come with its next frame.
    const shows = await page.waitForFunction((text) => document.querySelector('[data-city=mumbai] b')!.textContent === text, apart, { timeout: 3000 }).then(() => true, () => false);
    say(shows && (await page.locator('[data-city=mumbai] circle').count()) === 7, `the map shows how far apart all seven models are: ${apart} in Mumbai`);
    await page.click('.bar button:text-is("Who wins")');
    const firsts = new Map<string, number>();
    for (let n = 0; n < places.length; n++) { const [first] = [...WEATHER].sort((a, b) => table.cities.average[TEMPERATURE.indexOf(a)]![0]![n]! - table.cities.average[TEMPERATURE.indexOf(b)]![0]![n]!); firsts.set(first!, (firsts.get(first!) ?? 0) + 1); }
    const won = await page.$$eval('#won b', (all) => all.map((b) => Number(b.textContent)));
    say(won.join() === [...firsts.values()].sort((a, b) => b - a).join() && (await page.locator('.pin .badge').count()) === 30, `and which of them has been the closest in each city: ${(await page.innerText('#won')).replace(/\n+/g, ' ')}`);
    await page.click('.bar button:text-is("With ours")');
    say((await page.innerText('#won')).includes('Trees and network'), `with ours among them: ${(await page.innerText('#won')).replace(/\n+/g, ' ')}`);
    await picture(page, 'laptop-2-who-wins');
    await page.click('.bar button:text-is("AI model")');
    // The map has stood on tomorrow, and there it shows every city's forecast.
    await page.click('text=Bet on Mumbai tomorrow'); await page.click('text=Lock my bet');
    await page.waitForTimeout(300);
    say((await kept(page)).length === 2 && sent.length === 1, 'a bet placed after seeing the forecast is kept, and the crowd does not get it');
    await page.click('#play'); await page.waitForTimeout(500); await page.click('#play');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong, and nothing was asked of another site');
  },

  async touch() {
    const say = says('By touch'), { page, wrong } = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, at(run, '20:00'), 'dark');
    say((await sideways(page)) <= 0, 'the page fits 360 pixels');
    await page.tap('[data-city=mumbai]');
    say((await page.innerText('#go')) === 'Bet on Mumbai', 'a tap on a city opens it');
    await page.tap('#go');
    await page.waitForFunction(() => Math.abs(document.querySelector('#city')!.getBoundingClientRect().top) < 40);
    say(true, 'the button on the map leads to the city');
    const slider = (await page.locator('.thermometer input').boundingBox())!, shown = () => page.innerText('.thermometer output'), first = await shown();
    await page.touchscreen.tap(slider.x + slider.width * 0.3, slider.y + slider.height / 2);
    const bet = await shown();
    say(bet !== first, `a tap moves the thermometer from ${first} to ${bet}`);
    await page.tap('text=Lock my bet');
    say((await page.innerText('#bet h2')) === `Locked: ${bet} in Mumbai`, 'the bet is locked');
    await page.selectOption('#pick', { label: 'Delhi' }); await page.tap('text=Just show me the forecast');
    say((await page.isVisible('#look')) && !(await kept(page)).some((b) => b.city === 'delhi'), 'a visitor who only wants the forecast gets it');
    await picture(page, 'phone-1-forecast');
    await page.tap('text=Play ten days in Delhi');
    for (let day = 1; day <= 10; day++) {
      await page.waitForFunction((n) => document.querySelector('.count')?.textContent === `Day ${n} of 10`, day);
      const hidden = await page.innerText('#past');
      if (/\b\d{1,2} \w+ \d{4}\b/.test(hidden) || hidden.includes('AI model') && day === 1) say(false, 'an old day gives itself away before its bet');
      await page.tap('text=Lock it');
      if (!/^That was \d+ \w+ \d{4}\. The airport read/.test(await page.innerText('#past .result'))) say(false, `old day ${day} is not graded`);
      if (day === 2) await picture(page, 'phone-2-old-day');
      await page.tap(day < 10 ? 'text=Next day' : 'text=See how you did');
    }
    say(/^You were off by .+° on average$/.test(await page.innerText('#past h3')) && (await page.locator('#past .scores tr').count()) === 5, `ten old days: ${(await page.innerText('#past h3')).toLowerCase()}`);
    say((await sideways(page)) <= 0, 'the page still fits');
    await picture(page, 'phone-3-ten-days');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong, and nothing was asked of another site');
  },

  async keys() {
    const say = says('By keys'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, at(run, '21:30'));
    const on = () => page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute('aria-label') ?? e.innerText.trim() ?? ''; });
    const walk = async (to: string) => { for (let n = 0; n < 90; n++) { await page.keyboard.press('Tab'); if ((await on()).startsWith(to)) return true; } return false; };
    if (!(await walk('Your bet for Delhi'))) { say(false, 'the thermometer cannot be reached'); return; }
    const spoke = () => page.evaluate(() => document.activeElement!.getAttribute('aria-valuetext')), first = await spoke();
    for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowRight');
    say(parseFloat((await spoke())!) === parseFloat(first!) + 2, `four presses go from “${first}” to “${await spoke()}”`);
    say(await walk('Lock my bet'), 'the button follows');
    await page.keyboard.press('Enter');
    say(/^Locked: /.test(await on()), `the focus lands on “${await on()}”`);
    say(await walk('Play ten days'), 'the old days can be reached');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#past .thermometer');
    say(await walk('Your bet for Delhi at 5:30 PM, in'), 'an old day has its thermometer');
    await page.keyboard.press('ArrowLeft'); await walk('Lock it'); await page.keyboard.press('Enter');
    say((await on()) === 'Next day' && (await page.innerText('#past [role=status]')).startsWith('That was'), 'its grade is announced, and the next day is one press away');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async graded() {
    // The night is dated two days back, so that the bet falls on the last day whose reading is in the city's file.
    const say = says('Coming back'), day = last;
    files = dated(day - 1); busy = true;
    const { page, wrong, again } = await open({ viewport: { width: 1280, height: 900 } }, at(day - 1, '21:30'));
    await page.focus('.thermometer input'); await page.keyboard.press('ArrowRight'); await page.click('text=Lock my bet');
    const [bet] = await kept(page);
    say(bet?.day === day && (await page.innerText('#mine')).includes('It is graded on'), `a bet of ${bet?.temp}° for ${textOf(day)} waits for its grade`);
    const early = sent.length;
    busy = false;
    await again(at(day - 1, '22:00'));
    await page.waitForFunction(() => localStorage.getItem('graded-forecast:bets')!.includes('"sent":true'));
    await again(at(day - 1, '22:30')); await page.waitForTimeout(300);
    say(early === 0 && sent.length === 1, 'the site was too busy for the bet, so it went to the crowd with the next visit, once');
    const some = (value: number) => places.map((_, n) => (n === delhi ? value : null)), crowd = { n: places.map((_, n) => (n === delhi ? 7 : 2)), temp: some(20.5), rain: some(0.1) };
    files = (name) => (name === 'today.json' ? JSON.stringify({ ...today, last: { ...today.last!, crowd } }) : packed(name));
    await again(at(day + 1, '08:00'));
    await page.waitForSelector('#mine .scores');
    const read = today.last!.airport[1][delhi]!, mine = await page.innerText('#mine li');
    say(mine.includes(`You said ${bet!.temp.toFixed(1)}° and the airport read ${read}°: off by ${Math.abs(bet!.temp - read).toFixed(1)}°`) && mine.includes(`the crowd of 7 by ${Math.abs(20.5 - read).toFixed(1)}°`), mine);
    await picture(page, 'laptop-3-graded');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async models() {
    const say = says('Through the models'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await arrive(page);
    const order = () => page.$$eval('#ranks button', (all) => all.map((b) => (b as HTMLElement).dataset['name']!)), stands = async (a: string, b: string) => { const all = await order(); return all.indexOf(a) < all.indexOf(b); };
    const all = [...TEMPERATURE].sort((a, b) => table.average[0]![TEMPERATURE.indexOf(a)]! - table.average[0]![TEMPERATURE.indexOf(b)]!);
    say((await order()).join() === all.join() && (await page.getAttribute('#ranks [aria-pressed=true]', 'data-name')) === all[0], `all fifteen stand in the league's own order, and the best one is open: ${all[0]!}`);
    const byAirport = await stands('ai', 'physics');
    await page.click('#judge button:nth-child(2)');
    say(byAirport && (await stands('physics', 'ai')), `another judge puts the physics model in front: ${(await order()).join(', ')}`);
    await page.click('#judge button:nth-child(1)'); await page.click('#where-of button:nth-child(2)');
    for (const topic of ['Temperature', 'Rain']) {
      await page.click(`#topic button:text-is("${topic}")`); await page.click('#again');
      await page.waitForFunction(() => document.querySelector('#again-says')!.textContent!.startsWith('Worked out'));
      const told = await page.innerText('#again-says');
      say(told.includes('the job’s own'), `${topic} in Delhi, again from the raw numbers. ${told}`);
    }
    await page.click('#topic button:nth-child(1)');
    say(await page.isVisible('#gate') && !(await page.isVisible('#why')), 'the open model keeps its forecast to itself before the bet');
    await page.click('#see');
    const says_ = () => page.evaluate(() => document.querySelector('#model-says')!.firstChild!.textContent!);
    for (const who of TEMPERATURE) {
      await page.click(`#ranks [data-name=${who}]`);
      const saved = today.pm[who][delhi]![0]!, shows = parseFloat(await says_());
      if (Math.abs(shows - saved) > 0.06) say(false, `${who} shows ${shows}, and the job saved ${saved}`);
    }
    say(true, 'all fifteen say what the job saved for them');
    for (const who of ['team', 'grove', 'ours']) {
      await page.click(`#ranks [data-name=${who}]`);
      const stairs = await page.$$eval('#why .stairs li:not(.end) b', (all) => all.map((b) => parseFloat(b.textContent!.replace('−', '-')))), ends = await page.$$eval('#why .stairs .end b', (all) => all.map((b) => parseFloat(b.textContent!)));
      say(stairs.length > 6 && Math.abs(ends[0]! + stairs.reduce((a, b) => a + b, 0) - ends[1]!) < 0.15, `for ${who}, ${stairs.length} steps lead from ${ends[0]}° to ${ends[1]}°`);
    }
    const first = await says_();
    await page.focus('#told-ai'); for (let n = 0; n < 40; n++) await page.keyboard.press('ArrowRight');
    say((await says_()) !== first && (await page.innerText('#model-says')).includes('if it had been told that'), `told a warmer AI forecast, the trees move from ${first} to ${await says_()}`);
    await page.click('#changes button'); say((await says_()) === first, 'and back again');
    const drawn = await Promise.all(['#decay path.line', '#alike circle.one', '#cities tbody tr', '#cities .won-it'].map((what) => page.locator(what).count()));
    say(drawn.join() === '15,8,30,30', `the models are set side by side: ${drawn[0]} lines, ${drawn[1]} on the map of who thinks alike, and the closest of the seven in ${drawn[3]} cities`);
    await page.locator('#bench').scrollIntoViewIfNeeded();
    const bench = () => page.innerText('#bench-says'), thirty = await bench(), miss = table.cities.average[TEMPERATURE.indexOf('running')]![0]![delhi]!;
    say(thirty.includes(`With 30 days of memory, the fix misses by ${miss.toFixed(2)}°`), 'with 30 days the bench has the league’s own number');
    await page.focus('#dial'); await page.keyboard.press('Home'); const short = await bench(); await page.keyboard.press('End'); const long = await bench();
    say(short.includes('chases the noise') && long.includes('has gone'), 'a short memory and a long one both say what is wrong with them');
    await page.click('[data-city=mumbai]');
    say((await bench()).includes('Mumbai') && (await page.isVisible('#gate')), 'another city moves the whole page, and its forecast is closed again');
    await picture(page, 'laptop-4-models');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async workshop() {
    const say = says('In the workshop'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    asks.length = 0;
    await page.click('#workshop-open button');
    const score = async () => { await page.waitForFunction(() => { const sit = [...document.querySelectorAll<HTMLButtonElement>('#marks .btn')].find((b) => b.textContent!.startsWith('Set it')); return sit && !sit.disabled; }, null, { timeout: 60_000 }); return parseFloat(await page.innerText('#marks .total')); };
    const all = await score(), plain = parseFloat((await page.innerText('#marks .race div:nth-child(3) b')));
    say(all < plain - 0.1, `told everything, a model of the visitor's own misses by ${all}°, and the plain average by ${plain}°`);
    const tick = async (id: string) => { await page.click(`#ticks [data-of=${id}]`); await page.waitForTimeout(250); return score(); };
    const one = await tick('alike'), two = await tick('gfs');
    say(one !== all && two !== one && (await page.innerText('#marks [role=status]')).startsWith('Without “NOAA GFS”'), `with less to look at it is ${one}° and then ${two}°. ${await page.innerText('#marks [role=status]')}`);
    await page.click('#ticks button:text-is("Nothing")'); await page.waitForTimeout(250);
    const none = await score();
    say(none > all + 0.05 && (await page.locator('#marks circle').count()) === 4, `with nothing ticked it is back at ${none}°, and all four tries can be gone back to`);
    await page.locator('#marks circle').first().press('Enter'); await page.waitForTimeout(250);
    say((await score()) === all && await page.isChecked('#ticks [data-of=alike]'), 'the first try comes back with its ticks');
    await page.click('#ticks button:text-is("Straight line")'); await page.waitForTimeout(250); await score();
    await page.click('#marks button:text-is("Each one taken away")');
    await page.waitForFunction(() => /^Each bar is/.test([...document.querySelectorAll('#marks p')].at(-1)!.textContent!), null, { timeout: 60_000 });
    say((await page.$$eval('#ticks em', (every) => every.filter((e) => e.textContent).length)) === 25, 'each feature shows what it is worth');
    await page.click('#marks button:text-is("Set it the final exam")');
    say((await page.locator('#marks rect.sat').count()) === 5 && (await page.innerText('#marks')).includes('In the exam it misses by'), 'and the exam is set to every try');
    await picture(page, 'laptop-5-workshop');
    say(asks.filter((path) => path.includes('workshop')).length <= 5, 'its files are asked for once');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async panels() {
    const say = says('Behind the room'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30')), panel = (name: string) => page.innerText(name);
    const show = async (name: string) => { await page.click(`#${name}-open`); await page.waitForSelector('#panel .inside'); };
    await show('card');
    const card = await panel('#panel'), miss = (who: 'team' | 'ai') => table.average[0]![table.forecasters.indexOf(who)]!.toFixed(2);
    say(card.includes(`it misses by ${miss('team')}°`) && card.includes(`ECMWF’s AI model by ${miss('ai')}°`) && card.includes('Not for'), `the Card has the league's own numbers: ${miss('team')}° for ours and ${miss('ai')}° for the AI model`);
    await show('board');
    const cells = await page.$$eval('#panel .all tbody tr:not(.count-of) td', (all) => all.map((c) => parseFloat(c.firstChild!.textContent!)));
    say(cells.length === 75 && table.average.every((of) => of!.every((x) => cells.includes(Number(x.toFixed(2))))), 'the Board has all seventy-five averages');
    const first = await panel('#panel .worst li');
    await page.selectOption('#panel select', 'ai');
    say((await page.locator('#panel .worst li').count()) === 10 && (await panel('#panel .worst li')) !== first, `ten worst misses for each forecaster, the first of them ${first.split('\n')[0]}`);
    await page.click('#panel button:text-is("Rain")'); say((await page.locator('#panel figure').count()) === 4, 'four forecasters show how honest their chances of rain are');
    await page.click('#panel button:text-is("Live")'); say((await panel('.board')).includes('No live day has been graded yet'), 'the live record is a table of its own, and empty on its first day');
    await show('trace');
    const closed = await panel('#panel');
    say(!(await page.locator('#votes').count()) && spoken().every((n) => !closed.includes(n)), 'the Trace stays closed before the bet');
    await page.click('#panel .btn:text("Open its forecast")');
    for (const place of ['Delhi', 'Mumbai']) {
      await page.selectOption('#lab-city', { label: place });
      if (await page.locator('#panel .btn:text("Open its forecast")').count()) await page.click('#panel .btn:text("Open its forecast")');
      for (const hour of ['5:30 AM', '5:30 PM']) for (let ahead = 1; ahead <= 5; ahead++) {
        await page.click(`#hour-of button:text-is("${hour}")`); await page.click(`#lead-of button:nth-child(${ahead})`);
        if (!(await panel('#sum')).includes('It is the same forecast.')) say(false, `${place}, ${hour}, ${ahead} ahead: ${await panel('#sum')}`);
      }
    }
    say(true, `the trees' votes come to what the job saved, in two cities, at both hours and for five days. ${await panel('#sum')}`);
    await page.focus('#panel input[type=range]'); await page.keyboard.press('Home'); for (let n = 0; n < 3; n++) await page.keyboard.press('ArrowRight');
    say((await panel('#panel .inside h3')).startsWith('Tree 3 asks') && (await page.locator('#panel .path li').count()) > 0, `any tree can be read: ${await panel('#panel .inside h3')}`);
    await page.click('#panel .btn.fill'); await page.waitForTimeout(600); await page.click('#panel .btn.fill');
    say(Number(await page.inputValue('#panel input[type=range]')) > 3, 'and they can be watched as they vote');
    await page.click('#topic button:text-is("Rain")');
    say((await panel('#sum')).includes('It is the same forecast.'), `for rain too. ${await panel('#sum')}`);
    await show('ledger');
    say((await panel('#panel')).includes('$0') && (await page.locator('#panel .mornings i').count()) === 30, 'the Ledger counts');
    await page.click('#ledger-open'); say(!(await page.isVisible('#panel')), 'and a second press closes it');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async looks() {
    const say = says('To the eye');
    for (const [name, viewport] of [['a laptop', { width: 1280, height: 900 }], ['a phone', { width: 360, height: 740 }]] as const) {
      const { page } = await open({ viewport, reducedMotion: 'reduce' }, at(run, '21:30')), low = { ratio: Infinity, says: '' }, faint = new Set<string>(), wide = new Set<string>();
      let read = 0;
      const look = async (where: string) => {
        if ((await sideways(page)) > 0) wide.add(where);
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
          const { count, pairs } = await words(page);
          read += count;
          for (const { text, on, says } of pairs) { const ratio = contrast(text, on); if (ratio < MIN_TEXT) faint.add(`"${says}" ${text} on ${on}, ${theme}, ${ratio.toFixed(2)}`); if (ratio < low.ratio) Object.assign(low, { ratio, says: `"${says}", ${theme}` }); }
        }
      };
      await arrive(page); await look('before the bet');
      for (const name of ['All seven', 'Who wins']) { await page.click(`.bar button:text-is("${name}")`); await look(name); }
      await page.click('#workshop-open button'); await page.waitForSelector('#marks circle', { timeout: 60_000 }); await look('the workshop');
      await page.click('text=Lock my bet'); await page.click('text=Play ten days in Delhi'); await page.waitForSelector('#past .thermometer'); await page.click('text=Lock it'); await look('after the bet');
      for (const id of ['card', 'board', 'trace', 'ledger']) { await page.click(`#${id}-open`); await page.waitForSelector('#panel .inside'); await look(id); if (id === 'board') { await page.click('#panel button:text-is("Rain")'); await look('board, rain'); } await picture(page, `${name.split(' ')[1]!}-5-${id}`); }
      say(!faint.size, faint.size ? `on ${name}, below ${MIN_TEXT} to 1: ${[...faint].slice(0, 12).join(' | ')}` : `on ${name}, ${read} pieces of text by day and by night all reach ${MIN_TEXT} to 1. The faintest is ${low.says} at ${low.ratio.toFixed(2)}`);
      say(!wide.size, wide.size ? `on ${name}, the page is too wide: ${[...wide].join(', ')}` : `on ${name}, nothing runs off the side`);
      await page.close();
    }
  },

  async site() {
    const say = says('In the site'), { page, wrong } = await open({ viewport: { width: 960, height: 700 } }, at(run, '21:30'));
    type Told = { type: string; name?: string; value?: unknown };
    await page.goto(`${address}/window?now=${at(run, '21:30')}&city=delhi`);
    const frame = page.frameLocator('iframe'), told = (): Promise<Told[]> => page.evaluate('told'), ask = (m: object) => page.evaluate((message) => (window as unknown as { ask: (m: object) => void }).ask(message), m);
    // A constant of the page's own script is no property of its window.
    await page.evaluate('window.ask = ask');
    await frame.locator('html[data-ready]').waitFor();
    const { temp, said } = { temp: today.last!.airport[1][delhi]!, said: today.last!.said }, best = (['ai', 'physics', 'best'] as const).map((who) => ({ who, off: Math.abs(said[who][1][delhi]! - temp) })).sort((a, b) => a.off - b.off)[0]!.who;
    const first = await told();
    say(JSON.stringify(first) === JSON.stringify([{ v: 1, type: 'ready', id: 'graded-forecast' }, { v: 1, type: 'signal', id: 'graded-forecast', name: 'closest', value: best }, { v: 1, type: 'signal', id: 'graded-forecast', name: 'reading', value: temp }]), `it says that it is ready, that the closest was ${best}, and that the airport read ${temp}`);
    say((await frame.locator('html').getAttribute('data-theme')) === 'dark' && !(await frame.locator('h1').evaluate((e) => e.getBoundingClientRect().width > 1)), 'it takes up the site’s night, and leaves the title to the site');
    await ask({ type: 'control', name: 'city', value: 'mumbai' }); await ask({ type: 'control', name: 'city', value: 'atlantis' }); await ask({ type: 'control', name: 'truth', value: 'analysis' });
    await frame.locator('#judge [aria-pressed=true]:text-is("ECMWF’s analysis")').waitFor();
    say((await frame.locator('#bet h2').innerText()).includes('Mumbai') && (await frame.locator('#rank').innerText()).includes('by ECMWF’s own analysis'), 'it opens the city and the judge that the site asks for, and no city that there is not');
    await frame.locator('text=Lock my bet').click();
    say((await told()).some((m) => m.name === 'bet' && m.value === textOf(run + 1)), 'and it says when a bet is locked');
    await frame.locator('#play').click();
    const hour = () => frame.locator('#when').innerText(), a = await hour();
    await page.waitForTimeout(900); const b = await hour();
    await ask({ type: 'pause' }); await page.waitForTimeout(200); const c = await hour(); await page.waitForTimeout(900); const d = await hour();
    await ask({ type: 'resume' }); await page.waitForTimeout(900); const e = await hour();
    say(a !== b && c === d && d !== e, `it rests while the site asks for it: ${[a, b, c, d, e].join(' | ')}`);
    await picture(page, 'laptop-6-window');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async setting() {
    const say = says('Another setting'), usual = { v: 1, level: 'live', bets: 'on', open_on_truth: 'airport', hide_until_bet: true, own_ai_run: 'off' };
    setting = { ...usual, level: 'recorded', open_on_truth: 'analysis' };
    asks.length = 0;
    const still = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await arrive(still.page);
    say((await still.page.innerText('#notice')).startsWith('Recorded on') && (await still.page.innerText('#rank')).includes('by ECMWF’s own analysis'), `it says so: ${await still.page.innerText('#notice')}`);
    await still.page.click('text=Lock my bet'); await still.page.waitForTimeout(300);
    say(!sent.length && !asks.some((path) => path.startsWith('/api/')), 'a recorded room takes a bet, and asks the site’s server for nothing at all');
    say(!still.wrong.length, still.wrong.length ? still.wrong.join(' | ') : 'nothing went wrong');
    await still.page.close();
    setting = { ...usual, bets: 'off', hide_until_bet: false };
    const plain = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await arrive(plain.page);
    const all = await told(plain.page);
    say((await plain.page.isVisible('#strips path.line')) && all.includes(spoken()[2]!), 'the forecast can be open from the start');
    await plain.page.click('text=Bet on Delhi tomorrow');
    const promise = await plain.page.innerText('#bet');
    await plain.page.click('text=Lock my bet'); await plain.page.waitForTimeout(300);
    say(promise.includes('Your bet stays on this device.') && !sent.length && !(await plain.page.isVisible('#crowd')), 'and bets can stay on the device');
    await plain.page.close();
  },

  async trouble() {
    const say = says('In trouble');
    files = (name) => (name.startsWith('map/') || name === 'league.json' ? null : packed(name));
    const bare = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await bare.page.click('text=Lock my bet');
    say(await bare.page.isVisible('#strips path.line'), 'without the map’s files, the bet and the city’s forecast still work');
    const before = asks.length;
    await bare.page.click('#play'); await bare.page.waitForTimeout(1500);
    say(asks.length === before, 'and while the time moves, the missing files are not asked for again and again');
    await bare.page.close();
    files = () => null;
    const empty = await open({ viewport: { width: 360, height: 740 } }, at(run, '21:30'));
    say((await empty.page.innerText('#notice')).startsWith('The forecast could not be loaded'), 'with nothing to load, the page says so');
    files = packed;
    const late = await open({ viewport: { width: 1280, height: 900 } }, at(run + 9, '12:00'));
    say((await late.page.innerText('#notice')).startsWith('Last updated on') && (await late.page.innerText('#bet')).includes('too old to bet against'), 'nine days without a new run, the page gives the date of its forecast and takes no bet');
    await late.page.click('text=Play ten days in Delhi');
    say(await late.page.waitForSelector('#past .thermometer').then(() => true, () => false), 'the old days still work');
  },
};

try {
  for (const name of visits!.split(',')) { const visit = VISITS[name]; if (!visit) throw new Error(`There is no visit called ${name}.`); files = packed; sent = []; busy = false; setting = null; await visit(); }
} finally { await browser.close(); server.close(); }
