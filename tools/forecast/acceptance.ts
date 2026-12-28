/**
 * Opens the built room the way a visitor does, with a few of one real night's files behind it. The first three visits guess
 * by mouse, by touch on a phone, and by keys alone. The fourth comes back two days after a guess and finds it graded. The
 * fifth compares the models, asks one of them why, and turns the bench's dial. The sixth trains models in the workshop, and the
 * seventh reads how it works. The eighth looks at every page by day and by night. The ninth opens the room inside the site's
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
import { OPENS } from '../../packages/graded-forecast/core/explain.ts';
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
/** The guesses that were sent to the crowd, as they came, and whether the site is too busy to take one. */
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

/** All that the city and the page that compares the models show, or tell a screen reader. */
const told = (page: Page): Promise<string> => page.evaluate(() => {
  const out: string[] = [];
  for (const root of document.querySelectorAll<HTMLElement>('#city, #compare')) {
    if (!root.checkVisibility()) continue;
    out.push(root.innerText);
    for (const e of root.querySelectorAll('*')) if (e.checkVisibility()) for (const name of ['aria-label', 'aria-valuetext', 'title', 'alt']) out.push(e.getAttribute(name) ?? '');
  }
  return out.join('\n');
});
/** What the forecasters say of tomorrow evening in Delhi, as the page writes it. */
const spoken = (ahead = 1): string[] => (['ai', 'physics', 'best'] as const).map((who) => `${today.pm[who][delhi]![ahead - 1]!.toFixed(1)}°`);
/** The ways to compare the models, and what each of them draws. */
const VIEWS = [['ranking', ''], ['winners', '#winners-map .badge'], ['fades', '#decay path.line'], ['everywhere', '#cities tbody tr'], ['alikes', '#alike circle.one'], ['inside', '']] as const;
/** Opens a page of the room, and waits until it is filled. */
const turn = async (page: Page, to: 'forecast' | 'compare' | 'build' | 'play' | 'about', view = 'ranking'): Promise<void> => {
  await page.click(`#${to}-tab`);
  await page.waitForSelector({ forecast: '#map', compare: '#ranks button', build: '#ways button', play: '#past h3', about: '#panels button' }[to], { state: 'attached' });
  if (to === 'compare') { await page.click(`#${view}-tab`); await page.waitForFunction(() => document.querySelector('#swarm-says')!.textContent !== '' || !document.querySelector('#inside')!.checkVisibility()); }
};
/** What was asked for has been drawn. */
const settled = (page: Page): Promise<unknown> => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done); }); }));
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const kept = (page: Page): Promise<{ day: number; city: string; temp: number; saw: boolean }[]> => page.evaluate(() => JSON.parse(localStorage.getItem('graded-forecast:bets') ?? '[]'));

const VISITS: Record<string, () => Promise<void>> = {
  async mouse() {
    const say = says('By mouse'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    const before = [await told(page)], numbers = spoken();
    await page.waitForFunction(() => { const c = document.querySelector<HTMLCanvasElement>('#map canvas')!; return c.width > 0 && new Set(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data).size > 100; });
    say(true, 'the map is painted');
    for (const [id] of VIEWS) { await turn(page, 'compare', id); before.push(await told(page)); }
    await turn(page, 'forecast');
    say(numbers.every((n) => before.every((text) => !text.includes(n))) && !(await page.isVisible('#city-tabs')) && !(await page.locator('.said li').count()), 'no forecaster’s number for tomorrow is on screen or read out before the guess, on any page');
    await picture(page, 'laptop-1-guess');
    const slider = (await page.locator('.thermometer input').boundingBox())!, shown = () => page.innerText('.thermometer output'), first = await shown();
    await page.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2); await page.mouse.down(); await page.mouse.move(slider.x + slider.width * 0.7, slider.y + slider.height / 2, { steps: 5 }); await page.mouse.up();
    const guess = await shown();
    say(guess !== first, `the thermometer moves from ${first} to ${guess}`);
    await page.click('text=Lock my guess');
    const after = await told(page), [stored] = await kept(page);
    say(numbers.every((n) => after.includes(n)) && after.includes(`Locked: ${guess}`), `once it is locked, all three forecasters show: ${numbers.join(', ')}`);
    say(stored?.day === run + 1 && stored.temp === parseFloat(guess) && !stored.saw, 'the guess is kept on the device, for tomorrow');
    await page.waitForFunction(() => localStorage.getItem('graded-forecast:bets')!.includes('"sent":true'));
    const { device, ...rest } = JSON.parse(sent[0]!) as Record<string, unknown>;
    say(sent.length === 1 && /^[0-9a-f]{32}$/.test(String(device)) && JSON.stringify(rest) === JSON.stringify({ v: 1, day: textOf(run + 1), city: 'delhi', temp: parseFloat(guess), rain: 0.2 }), `the crowd gets the guess and a random number: ${sent[0]}`);
    await picture(page, 'laptop-2-locked');

    await page.click('text=See the next 5 days');
    const best = `${today.pm.best[delhi]![0]!.toFixed(1)}°`, rows = await page.$$eval('#said tbody tr', (all) => all.map((r) => [r.className, r.querySelector('td:nth-child(3)')!.textContent!]));
    say((await page.innerText('.answer b')) === best && (await page.locator('.week button').count()) === 10, `the answer comes first: ${best}, and then five days, morning and evening`);
    say(rows.length === 9 && rows.some(([who, x]) => who === 'you' && x === guess) && WEATHER.every((who) => rows.some(([, x]) => x === `${today.pm[who][delhi]![0]!.toFixed(1)}°`)), 'all seven weather models, ours and the visitor stand on one scale');
    await picture(page, 'laptop-3-days');
    await page.click('.week tr:first-child td:nth-of-type(3) button');
    say((await page.innerText('.answer b')) === `${today.am.best[delhi]![2]!.toFixed(1)}°` && (await page.innerText('#when')).endsWith('5:30 AM'), 'a press on another morning opens it, and turns the map to it');
    await page.click('#hours-tab');
    for (const name of ['Rain', 'Wind', 'Humidity', 'Cloud', 'Pressure', 'Temperature']) { await page.click(`#strip button:text-is("${name}")`); if ((await page.locator('.strip:visible').count()) !== 1) say(false, `${name} is not the one strip on screen`); }
    const when = () => page.innerText('#when'), then = await when(), strips = (await page.locator('#strips').boundingBox())!;
    await page.mouse.move(strips.x + strips.width * 0.6, strips.y + 60);
    say((await when()) !== then, 'pointing at the hours moves the map to that hour');
    await page.click('[data-city=mumbai]');
    say((await page.inputValue('#pick')) !== String(delhi) && (await page.isVisible('#city-tabs')), 'a click on a city opens it, and the visitor has seen its forecast on the map');
    for (const name of ['Rain', 'Wind', 'Temperature']) await page.click(`#colour button:text-is("${name}")`);
    for (const name of ['physics', 'gap', 'ai']) await page.selectOption('#model', name);
    // The map has stood on tomorrow, and there it shows every city's forecast.
    await page.click('#guess-tab'); await page.click('text=Lock my guess');
    await page.waitForTimeout(300);
    say((await kept(page)).length === 2 && sent.length === 1, 'a guess made after seeing the forecast is kept, and the crowd does not get it');

    await turn(page, 'compare', 'winners');
    say((await page.inputValue('#filters [data-of=ahead]')) === '3', 'the day that was opened is the day that the models are compared on');
    await page.selectOption('#filters [data-of=ahead]', '1');
    const firsts = new Map<string, number>();
    for (let n = 0; n < places.length; n++) { const [first] = [...WEATHER].sort((a, b) => table.cities.average[TEMPERATURE.indexOf(a)]![0]![n]! - table.cities.average[TEMPERATURE.indexOf(b)]![0]![n]!); firsts.set(first!, (firsts.get(first!) ?? 0) + 1); }
    const won = await page.$$eval('#won b', (all) => all.map((b) => Number(b.textContent)));
    await page.waitForFunction(() => document.querySelectorAll('#winners-map .pin .badge').length === 30);
    say(won.join() === [...firsts.values()].sort((a, b) => b - a).join(), `the map shows who is closest in each city. ${await page.innerText('#winners-title')}: ${(await page.innerText('#won')).replace(/\s+/g, ' ')}`);
    await picture(page, 'laptop-4-who-wins');
    await page.click('#among button:text-is("Ours too")');
    say((await page.innerText('#won')).includes('Our best model'), `with ours among them: ${(await page.innerText('#won')).replace(/\s+/g, ' ')}`);
    await page.click('#marks button:nth-child(2)');
    const mumbai = places.findIndex((p) => p.id === 'mumbai'), seven = WEATHER.map((who) => today.pm[who][mumbai]![0]!), apart = `${(Math.max(...seven) - Math.min(...seven)).toFixed(1)}°`;
    // The numbers on the map come with its next frame.
    const shows = await page.waitForFunction((text) => document.querySelector('[data-city=mumbai] b')!.textContent === text, apart, { timeout: 3000 }).then(() => true, () => false);
    say(shows && (await page.locator('[data-city=mumbai] circle').count()) === 7, `and how far apart all seven are: ${apart} in Mumbai`);
    await turn(page, 'forecast');
    say((await page.locator('#where #map').count()) === 1 && !(await page.locator('#map .badge, #map circle').count()), 'the map is back on the first page, with its weather');
    await page.click('#run'); await page.waitForTimeout(500); await page.click('#run');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong, and nothing was asked of another site');
  },

  async touch() {
    const say = says('By touch'), { page, wrong } = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, at(run, '20:00'), 'dark');
    say((await sideways(page)) <= 0, 'the page fits 360 pixels');
    say((await page.locator('#city').boundingBox())!.y < (await page.locator('#map').boundingBox())!.y, 'the city comes before the map');
    await page.tap('[data-city=mumbai]');
    say((await page.innerText('#go')) === 'Guess for Mumbai', 'a tap on a city opens it');
    await page.tap('#go');
    await page.waitForFunction(() => { const { top } = document.querySelector('#city')!.getBoundingClientRect(); return top > 0 && top < 200; });
    say(true, 'the button on the map leads back to the city');
    const slider = (await page.locator('.thermometer input').boundingBox())!, shown = () => page.innerText('.thermometer output'), first = await shown();
    await page.touchscreen.tap(slider.x + slider.width * 0.3, slider.y + slider.height / 2);
    const guess = await shown();
    say(guess !== first, `a tap moves the thermometer from ${first} to ${guess}`);
    await page.tap('text=Lock my guess');
    say((await page.innerText('#guess h2')) === `Locked: ${guess} in Mumbai`, 'the guess is locked');
    await page.selectOption('#pick', { label: 'Delhi' }); await page.tap('text=Skip to the forecast');
    say((await page.isVisible('.answer')) && !(await kept(page)).some((b) => b.city === 'delhi'), 'a visitor who only wants the forecast gets it');
    await picture(page, 'phone-1-forecast');
    await page.evaluate(() => { scrollTo(0, 900); });
    await page.tap('#play-tab');
    say((await page.locator('#pages').boundingBox())!.y >= 0 && (await page.locator('#play h2').boundingBox())!.y < 300, 'the tabs stay in reach, and a page opens at its top');
    for (let day = 1; day <= 10; day++) {
      await page.waitForFunction((n) => document.querySelector('.count')?.textContent === `Evening ${n} of 10`, day);
      const hidden = await page.innerText('#past');
      if (/\b\d{1,2} \w+ \d{4}\b/.test(hidden) || hidden.includes('AI model')) say(false, 'an old day gives itself away before its guess');
      await page.tap('#past >> text=Lock my guess');
      if (!/^That was \d+ \w+ \d{4}\. The airport read/.test(await page.innerText('#past .result'))) say(false, `old day ${day} is not graded`);
      if ((await page.locator('#tally .scores tr').count()) !== 5) say(false, `the score is not there after day ${day}`);
      if (day === 2) await picture(page, 'phone-2-old-day');
      await page.tap(day < 10 ? 'text=Next evening' : 'text=See how you did');
    }
    say(/^You were off by .+° on average$/.test(await page.innerText('#past h3')), `ten old days: ${(await page.innerText('#past h3')).toLowerCase()}`);
    say((await sideways(page)) <= 0, 'the page still fits');
    await picture(page, 'phone-3-ten-days');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong, and nothing was asked of another site');
  },

  async keys() {
    const say = says('By keys'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, at(run, '21:30'));
    const on = () => page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute('aria-label') ?? e.innerText.trim() ?? ''; });
    const walk = async (to: string, back = false) => { for (let n = 0; n < 90; n++) { await page.keyboard.press(back ? 'Shift+Tab' : 'Tab'); if ((await on()).startsWith(to)) return true; } return false; };
    if (!(await walk('Your guess for Delhi'))) { say(false, 'the thermometer cannot be reached'); return; }
    const spoke = () => page.evaluate(() => document.activeElement!.getAttribute('aria-valuetext')), first = await spoke();
    for (let n = 0; n < 4; n++) await page.keyboard.press('ArrowRight');
    say(parseFloat((await spoke())!) === parseFloat(first!) + 2, `four presses go from “${first}” to “${await spoke()}”`);
    say(await walk('Lock my guess'), 'the button follows');
    await page.keyboard.press('Enter');
    say(/^Locked: /.test(await on()), `the focus lands on “${await on()}”`);
    say(await walk('Your guess', true) && (await page.keyboard.press('ArrowRight'), await on()) === 'Next 5 days' && await page.isVisible('.answer'), 'an arrow key goes to the next part of the city');
    say(await walk('Forecast', true), 'the pages can be reached');
    await page.keyboard.press('End');
    say((await on()) === 'How it works' && await page.isVisible('#short') && new URL(page.url()).hash === '#about', 'the last page is one press away, and has an address of its own');
    await page.keyboard.press('ArrowLeft');
    await page.waitForSelector('#past .thermometer');
    say(await walk('Your guess for Delhi at 5:30 PM, in'), 'an old day has its thermometer');
    await page.keyboard.press('ArrowLeft'); await walk('Lock my guess'); await page.keyboard.press('Enter');
    say((await on()) === 'Next evening' && (await page.innerText('#past [role=status]')).startsWith('That was'), 'its grade is announced, and the next evening is one press away');
    await page.reload(); await page.waitForSelector('#past .thermometer');
    say(await page.isVisible('#play'), 'the page that was open is open again after a reload');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async graded() {
    // The night is dated two days back, so that the guess falls on the last day whose reading is in the city's file.
    const say = says('Coming back'), day = last;
    files = dated(day - 1); busy = true;
    const { page, wrong, again } = await open({ viewport: { width: 1280, height: 900 } }, at(day - 1, '21:30'));
    await page.focus('.thermometer input'); await page.keyboard.press('ArrowRight'); await page.click('text=Lock my guess');
    await turn(page, 'play');
    const [bet] = await kept(page);
    say(bet?.day === day && (await page.innerText('#mine')).includes('The result is here on'), `a guess of ${bet?.temp}° for ${textOf(day)} waits for its grade`);
    const early = sent.length;
    busy = false;
    await again(at(day - 1, '22:00'));
    await page.waitForFunction(() => localStorage.getItem('graded-forecast:bets')!.includes('"sent":true'));
    await again(at(day - 1, '22:30')); await page.waitForTimeout(300);
    say(early === 0 && sent.length === 1, 'the site was too busy for the guess, so it went to the crowd with the next visit, once');
    const some = (value: number) => places.map((_, n) => (n === delhi ? value : null)), crowd = { n: places.map((_, n) => (n === delhi ? 7 : 2)), temp: some(20.5), rain: some(0.1) };
    files = (name) => (name === 'today.json' ? JSON.stringify({ ...today, last: { ...today.last!, crowd } }) : packed(name));
    await again(at(day + 1, '08:00')); await turn(page, 'play');
    await page.waitForSelector('#mine .scores');
    const read = today.last!.airport[1][delhi]!, mine = await page.innerText('#mine li');
    say(mine.includes(`You said ${bet!.temp.toFixed(1)}° and the airport read ${read}°: off by ${Math.abs(bet!.temp - read).toFixed(1)}°`) && mine.includes(`the crowd of 7 by ${Math.abs(20.5 - read).toFixed(1)}°`), mine);
    await picture(page, 'laptop-5-graded');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async models() {
    const say = says('Through the models'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30')), filter = (id: string, value: string) => page.selectOption(`#filters [data-of=${id}]`, value);
    await turn(page, 'compare');
    const order = () => page.$$eval('#ranks button', (all) => all.map((b) => (b as HTMLElement).dataset['name']!)), stands = async (a: string, b: string) => { const all = await order(); return all.indexOf(a) < all.indexOf(b); };
    const all = [...TEMPERATURE].sort((a, b) => table.average[0]![TEMPERATURE.indexOf(a)]! - table.average[0]![TEMPERATURE.indexOf(b)]!);
    say((await order()).join() === all.join() && (await page.getAttribute('#ranks [aria-pressed=true]', 'data-name')) === all[0] && (await page.locator('#ranks button:visible').count()) === 9, `the ranking has the league's own order, and starts with nine: ${await page.innerText('#verdict')}`);
    const places_ = () => page.$$eval('#ranks button:not([hidden]) .place', (all) => all.map((p) => Number(p.textContent)));
    say((await places_())[0] === 1 && (await places_()).every((p, i) => p <= i + 1), `the places count those that are shown: ${(await places_()).join(', ')}`);
    await page.click('#more');
    say((await page.locator('#ranks button:visible').count()) === 15 && (await places_()).join() === [...table.rank[0]!].sort((a, b) => a! - b!).join(), 'one press shows all fifteen, with the places of the job');
    await picture(page, 'laptop-6-ranking');
    const byAirport = await stands('ai', 'physics');
    await page.click('#other-judge button');
    say(byAirport && (await stands('physics', 'ai')) && (await page.inputValue('#filters [data-of=judge]')) === 'analysis', `another judge puts the physics model in front: ${await page.innerText('#verdict')}`);
    await page.click('#other-judge button'); await filter('where', String(delhi));
    await page.click('#sure summary');
    for (const topic of ['temperature', 'rain']) {
      await filter('topic', topic); await page.click('#again');
      await page.waitForFunction(() => document.querySelector('#again-says')!.textContent!.startsWith('Worked out'));
      const told = await page.innerText('#again-says');
      say(told.includes('the job’s own'), `${topic} in Delhi, again from the raw numbers. ${told}`);
    }
    await filter('topic', 'temperature'); await filter('where', '-1');
    const drawn: number[] = [];
    for (const [id, what] of VIEWS) { await page.click(`#${id}-tab`); if (what) { await page.waitForSelector(what); drawn.push(await page.locator(what).count()); } }
    say(drawn.join() === '30,15,30,8' && (await page.locator('#cities .won-it').count()) === 30, `the models are set side by side: ${drawn[1]} lines, ${drawn[3]} on the map of who thinks alike, and the closest of the seven in ${await page.locator('#cities .won-it').count()} cities`);
    const titles = await page.$$eval('.finding', (all) => all.map((t) => t.textContent!));
    say(titles.length === 6 && titles.every((t) => t.length > 20), `every picture says what comes out of it: ${titles.join(' | ')}`);

    // From a model to why it says what it says. The forecast stays closed until the guess.
    await page.click('#ranking-tab'); await page.click('#open-model .btn.fill');
    say(await page.isVisible('#guess') && !(await page.isVisible('#why')), 'the open model keeps its forecast to itself before the guess');
    await page.click('text=Skip to the forecast'); await page.click('#why-tab'); await page.waitForSelector('#why .stairs li');
    const whole = () => page.$$eval('#why .stairs .end b', (ends) => ends.map((b) => parseFloat(b.textContent!)));
    for (const who of OPENS.temperature) {
      await page.selectOption('#why-of [data-of=model]', who); await settled(page);
      const stairs = await page.$$eval('#why .stairs li:not(.end) b', (all) => all.map((b) => parseFloat(b.textContent!.replace('−', '-')))), [from, to] = await whole(), saved = today.pm[who as 'team'][delhi]![0]!;
      say(stairs.length > 0 && Math.abs(from! + stairs.reduce((a, b) => a + b, 0) - to!) < 0.15 && Math.abs(to! - saved) < 0.06, `for ${who}, ${stairs.length} steps lead from ${from}° to ${to}°, which the job saved`);
    }
    await page.selectOption('#why-of [data-of=model]', 'ours'); await settled(page);
    const first = (await whole())[1];
    await page.focus('#told-ai'); for (let n = 0; n < 40; n++) await page.keyboard.press('ArrowRight');
    say((await whole())[1] !== first && (await page.innerText('#why-title')).startsWith('Then it would say'), `told a warmer AI forecast, the trees move from ${first}° to ${(await whole())[1]}°`);
    await page.click('#changes button'); say((await whole())[1] === first, 'and back again');
    await picture(page, 'laptop-7-why');

    await turn(page, 'build'); await page.click('#bench-tab');
    await page.waitForFunction(() => document.querySelector('#bench-says')!.textContent !== '');
    const bench = () => page.innerText('#bench-says'), thirty = await bench(), miss = table.cities.average[TEMPERATURE.indexOf('running')]![0]![delhi]!;
    say(thirty.includes(`Learning from the last 30 days, it is off by ${miss.toFixed(2)}°`), 'with 30 days the bench has the league’s own number');
    await page.focus('#dial'); await page.keyboard.press('Home'); const short = await bench(); await page.keyboard.press('End'); const long = await bench();
    say(short.includes('chase the noise') && long.includes('has gone'), 'a few days and very many both say what is wrong with them');
    await page.selectOption('#bench-of [data-of=city]', { label: 'Mumbai' });
    await page.waitForFunction(() => document.querySelector('#bench-says')!.textContent!.includes('Mumbai'));
    await turn(page, 'forecast');
    say((await page.innerText('#pick option:checked')) === 'Mumbai', 'another city on one page is the city on every page');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async workshop() {
    const say = says('In the workshop'), { page, wrong } = await open({ viewport: { width: 1280, height: 800 } }, at(run, '21:30'));
    asks.length = 0;
    await page.click('#build-tab'); await page.waitForSelector('#scored .btn', { state: 'attached', timeout: 60_000 });
    const score = async () => { await page.waitForFunction(() => { const sit = [...document.querySelectorAll<HTMLButtonElement>('#scored .btn')].find((b) => b.textContent!.startsWith('Take the final')); return sit && !sit.disabled; }, null, { timeout: 60_000 }); return parseFloat(await page.innerText('#scored .total')); };
    const all = await score(), plain = parseFloat((await page.innerText('#scored .race div:nth-child(3) b')));
    say(all < plain - 0.1, `told everything, a model of the visitor's own is off by ${all}°, and the plain average by ${plain}°`);
    const groups = await page.$$eval('#choices fieldset', (sets) => sets.map((s) => `${s.querySelector('legend')!.textContent}: ${[...s.querySelectorAll('.row .soft')].at(-1)!.textContent}`));
    say(groups.join() === 'Base features: 8 of 8 on,Engineered features: 17 of 17 on,Traps: 0 of 2 on', `base and engineered features stand apart. ${groups.join('. ')}`);
    const tick = async (id: string) => { await page.click(`#choices [data-of=${id}]`); await page.waitForTimeout(250); return score(); };
    const one = await tick('alike'), seen = await page.locator('#scored .total').evaluate((e) => { const { top, bottom } = e.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), two = await tick('gfs');
    say(seen, 'the score stays on screen beside the feature that was turned off');
    say(one !== all && two !== one && (await page.innerText('#scored [role=status]')).startsWith('Without “NOAA GFS”'), `with less to look at it is ${one}° and then ${two}°. ${await page.innerText('#scored [role=status]')}`);
    await page.click('fieldset:has(legend:text-is("Engineered features")) button:text-is("Turn all on")'); await page.waitForTimeout(250); await score();
    await page.click('fieldset:has(legend:text-is("Engineered features")) button:text-is("Turn all off")'); await page.waitForTimeout(250);
    const base = await score();
    say(base > all && (await page.getAttribute('#presets button:text-is("Base only")', 'aria-pressed')) === 'true', `with every engineered feature off it is ${base}°`);
    await page.click('#presets button:text-is("None")'); await page.waitForTimeout(250);
    const none = await score(), circles = await page.locator('#scored circle').count();
    say(none > all + 0.05 && circles === 6, `with nothing on it is back at ${none}°, and all ${circles} tries can be gone back to`);
    await page.locator('#scored circle').first().press('Enter'); await page.waitForTimeout(250);
    say((await score()) === all && await page.isChecked('#choices [data-of=alike]'), 'the first try comes back with its features');
    await page.click('#choices button:text-is("Straight line")'); await page.waitForTimeout(250); await score();
    await page.click('text=Which feature matters most?'); await page.click('#scored button:text-is("Take each one away")');
    await page.waitForFunction(() => [...document.querySelectorAll('#scored p')].some((p) => p.textContent!.startsWith('The bar on each')), null, { timeout: 60_000 });
    say((await page.$$eval('#choices em', (every) => every.filter((e) => e.textContent).length)) === 25, 'each feature shows what it is worth');
    await page.click('text=Is it really better, or just lucky?'); await page.click('#scored button:text-is("Take the final exam")');
    say((await page.locator('#scored rect.sat').count()) === 7 && (await page.innerText('#scored')).includes('In the exam it'), 'and the exam is set to every try');
    await picture(page, 'laptop-8-workshop');
    say(asks.filter((path) => path.includes('workshop')).length <= 5, 'its files are asked for once');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async panels() {
    const say = says('How it works'), { page, wrong } = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30')), panel = (name: string) => page.innerText(name);
    await turn(page, 'about');
    say((await page.locator('#short li').count()) === 4, `four steps say it in short: ${(await page.$$eval('#short b', (all) => all.map((b) => b.textContent))).join(', ')}`);
    const show = async (name: string) => { await page.click(`#${name}-tab`); await page.waitForSelector(`#${name} .inside`); };
    await show('card');
    const card = await panel('#card'), miss = (who: 'team' | 'ai') => table.average[0]![table.forecasters.indexOf(who)]!.toFixed(2);
    say(card.includes(`it misses by ${miss('team')}°`) && card.includes(`ECMWF’s AI model by ${miss('ai')}°`) && card.includes('Not for'), `the Card has the league's own numbers: ${miss('team')}° for ours and ${miss('ai')}° for the AI model`);
    await show('board');
    const cells = await page.$$eval('#board .all tbody tr:not(.count-of) td', (all) => all.map((c) => parseFloat(c.firstChild!.textContent!)));
    say(cells.length === 75 && table.average.every((of) => of!.every((x) => cells.includes(Number(x.toFixed(2))))), 'the Board has all seventy-five averages');
    const first = await panel('#board .worst li');
    await page.selectOption('#board select', 'ai');
    say((await page.locator('#board .worst li').count()) === 10 && (await panel('#board .worst li')) !== first, `ten worst misses for each forecaster, the first of them ${first.split('\n')[0]}`);
    await page.click('#board button:text-is("Rain")'); say((await page.locator('#board figure').count()) === 4, 'four forecasters show how honest their chances of rain are');
    await page.click('#board button:text-is("Live")'); say((await panel('.board')).includes('No live day has been graded yet'), 'the live record is a table of its own, and empty on its first day');
    await show('trace');
    const closed = await panel('#trace'), pick = (id: string, value: string) => page.selectOption(`#trace [data-of=${id}]`, value);
    say(!(await page.locator('#votes').count()) && spoken().every((n) => !closed.includes(n)), 'the Trace stays closed before the guess');
    await page.click('#trace .btn:text("Open the forecast")');
    for (const place of ['delhi', 'mumbai']) {
      await pick('city', String(places.findIndex((p) => p.id === place)));
      for (const hour of ['0', '1']) for (let ahead = 1; ahead <= 5; ahead++) {
        await pick('hour', hour); await pick('day', String(ahead));
        if (!(await panel('#sum')).includes('It is the same forecast.')) say(false, `${place}, ${hour}, ${ahead} ahead: ${await panel('#sum')}`);
      }
    }
    say(true, `the trees' votes come to what the job saved, in two cities, at both hours and for five days. ${await panel('#sum')}`);
    await page.focus('#trace input[type=range]'); await page.keyboard.press('Home'); for (let n = 0; n < 3; n++) await page.keyboard.press('ArrowRight');
    say((await panel('#trace h3')).startsWith('Tree 3 asks') && (await page.locator('#trace .path li').count()) > 0, `any tree can be read: ${await panel('#trace h3')}`);
    await page.click('#trace .btn.fill'); await page.waitForTimeout(600); await page.click('#trace .btn.fill');
    say(Number(await page.inputValue('#trace input[type=range]')) > 3, 'and they can be watched as they vote');
    await pick('topic', 'rain');
    say((await panel('#sum')).includes('It is the same forecast.'), `for rain too. ${await panel('#sum')}`);
    await show('ledger');
    say((await panel('#ledger')).includes('$0') && (await page.locator('#ledger .mornings i').count()) === 30, 'the Ledger counts');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  /** Every page and every part of it, by day and by night, on a laptop and on a phone. */
  async looks() {
    const say = says('To the eye');
    await Promise.all(([['a laptop', { width: 1280, height: 900 }], ['the site’s window', { width: 960, height: 600 }], ['a phone', { width: 360, height: 740 }]] as const).map(async ([name, viewport]) => {
      const { page } = await open({ viewport, reducedMotion: 'reduce' }, at(run, '21:30')), low = { ratio: Infinity, says: '' }, faint = new Set<string>(), wide = new Set<string>(), small = new Set<string>();
      let read = 0;
      const look = async (where: string) => {
        if ((await sideways(page)) > 0) wide.add(where);
        for (const text of await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => e.checkVisibility() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13 && !e.closest('svg')).map((e) => e.textContent!.slice(0, 30)))) small.add(`${where}: ${text}`);
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
          const { count, pairs } = await words(page);
          read += count;
          for (const { text, on, says } of pairs) { const ratio = contrast(text, on); if (ratio < MIN_TEXT) faint.add(`${where}: "${says}" ${text} on ${on}, ${theme}, ${ratio.toFixed(2)}`); if (ratio < low.ratio) Object.assign(low, { ratio, says: `"${says}", ${theme}` }); }
        }
        await picture(page, `${name.split(' ').at(-1)!}-${where.replace(/\W+/g, '-')}`);
      };
      await look('the guess');
      await page.click('text=Lock my guess'); await look('the locked guess');
      for (const id of ['days', 'hours', 'why']) { await page.click(`#${id}-tab`); if (id === 'why') await page.waitForSelector('#why .stairs li'); await look(id); }
      for (const [id] of VIEWS) { await turn(page, 'compare', id); await look(id); }
      await turn(page, 'build'); await page.waitForSelector('#scored circle', { timeout: 60_000 }); await look('the workshop');
      await page.click('#bench-tab'); await page.waitForFunction(() => document.querySelector('#bench-says')!.textContent !== ''); await look('the bench');
      await turn(page, 'play'); await page.click('#past >> text=Lock my guess'); await look('play');
      await turn(page, 'about'); await look('in short');
      for (const id of ['card', 'board', 'trace', 'ledger']) { await page.click(`#${id}-tab`); await page.waitForSelector(`#${id} .inside`); await look(id); if (id === 'board') { await page.click('#board button:text-is("Rain")'); await look('board, rain'); } }
      say(!faint.size, faint.size ? `in ${name}, below ${MIN_TEXT} to 1: ${[...faint].slice(0, 12).join(' | ')}` : `in ${name}, ${read} pieces of text by day and by night all reach ${MIN_TEXT} to 1. The faintest is ${low.says} at ${low.ratio.toFixed(2)}`);
      say(!wide.size && !small.size, wide.size + small.size ? `in ${name}, too wide: ${[...wide].join(', ')}. Too small: ${[...small].slice(0, 8).join(' | ')}` : `in ${name}, nothing runs off the side, and no text is smaller than 13 pixels`);
      await page.close();
    }));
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
    // A message to the site arrives a moment after the room sends it.
    const heard = (name: string) => page.waitForFunction((name) => ((0, eval)('told') as Told[]).some((m) => m.name === name), name, { timeout: 5000 }).catch(() => {});
    await heard('reading');
    const first = await told();
    say(JSON.stringify(first) === JSON.stringify([{ v: 1, type: 'ready', id: 'graded-forecast' }, { v: 1, type: 'signal', id: 'graded-forecast', name: 'closest', value: best }, { v: 1, type: 'signal', id: 'graded-forecast', name: 'reading', value: temp }]), `it says that it is ready, that the closest was ${best}, and that the airport read ${temp}`);
    say((await frame.locator('html').getAttribute('data-theme')) === 'dark' && !(await frame.locator('h1').evaluate((e) => e.getBoundingClientRect().width > 1 && e.parentElement!.getBoundingClientRect().width > 1)), 'it takes up the site’s night, and leaves the title to the site');
    await ask({ type: 'control', name: 'city', value: 'mumbai' }); await ask({ type: 'control', name: 'city', value: 'atlantis' }); await ask({ type: 'control', name: 'truth', value: 'analysis' });
    await frame.locator('#guess:has-text("Mumbai")').waitFor();
    await frame.locator('text=Lock my guess').click(); await heard('bet');
    say((await told()).some((m) => m.name === 'bet' && m.value === textOf(run + 1)), 'it opens the city that the site asks for, no city that there is not, and it says when a guess is locked');
    await frame.locator('#run').click();
    const hour = () => frame.locator('#when').innerText(), a = await hour();
    await page.waitForTimeout(900); const b = await hour();
    await ask({ type: 'pause' }); await page.waitForTimeout(200); const c = await hour(); await page.waitForTimeout(900); const d = await hour();
    await ask({ type: 'resume' }); await page.waitForTimeout(900); const e = await hour();
    say(a !== b && c === d && d !== e, `it rests while the site asks for it: ${[a, b, c, d, e].join(' | ')}`);
    await frame.locator('#compare-tab').click(); await frame.locator('#ranks button').first().waitFor();
    say((await frame.locator('#filters [data-of=judge]').inputValue()) === 'analysis', 'the models are compared by the judge that the site asked for');
    await picture(page, 'window-compare');
    say(!wrong.length, wrong.length ? wrong.join(' | ') : 'nothing went wrong');
  },

  async setting() {
    const say = says('Another setting'), usual = { v: 1, level: 'live', bets: 'on', open_on_truth: 'airport', hide_until_bet: true, own_ai_run: 'off' };
    setting = { ...usual, level: 'recorded', open_on_truth: 'analysis' };
    asks.length = 0;
    const still = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await still.page.click('text=Lock my guess'); await still.page.waitForTimeout(300); await turn(still.page, 'compare');
    say((await still.page.innerText('#notice')).startsWith('Recorded on') && (await still.page.inputValue('#filters [data-of=judge]')) === 'analysis', `it says so: ${await still.page.innerText('#notice')}`);
    say(!sent.length && !asks.some((path) => path.startsWith('/api/')), 'a recorded room takes a guess, and asks the site’s server for nothing at all');
    say(!still.wrong.length, still.wrong.length ? still.wrong.join(' | ') : 'nothing went wrong');
    await still.page.close();
    setting = { ...usual, bets: 'off', hide_until_bet: false };
    const plain = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30')), all = await told(plain.page);
    say((await plain.page.isVisible('.answer')) && all.includes(spoken()[2]!), 'the forecast can be open from the start');
    await plain.page.click('#guess-tab');
    const promise = await plain.page.innerText('#guess');
    await plain.page.click('text=Lock my guess'); await plain.page.waitForTimeout(300);
    await turn(plain.page, 'compare'); await plain.page.click('#sure summary');
    say(promise.includes('on this device') && !sent.length && !(await plain.page.isVisible('#crowd')), 'and guesses can stay on the device');
    await plain.page.close();
  },

  async trouble() {
    const say = says('In trouble');
    files = (name) => (name.startsWith('map/') || name === 'league.json' || name === 'models.json' ? null : packed(name));
    const bare = await open({ viewport: { width: 1280, height: 900 } }, at(run, '21:30'));
    await bare.page.click('text=Lock my guess'); await bare.page.click('#hours-tab');
    say(await bare.page.isVisible('#strips path.line'), 'without the map’s files, the guess and the city’s forecast still work');
    const before = asks.length;
    await bare.page.click('#run'); await bare.page.waitForTimeout(1500);
    say(asks.length === before, 'and while the time moves, the missing files are not asked for again and again');
    await bare.page.click('#compare-tab'); await bare.page.waitForSelector('#notice:not([hidden])');
    say((await bare.page.innerText('#notice')).startsWith('This page could not be loaded'), 'a page whose files are missing says so');
    files = packed;
    await bare.page.click('#forecast-tab'); await turn(bare.page, 'compare');
    say(!(await bare.page.isVisible('#notice')), 'and opens on the next try');
    await bare.page.close();
    files = () => null;
    const empty = await open({ viewport: { width: 360, height: 740 } }, at(run, '21:30'));
    say((await empty.page.innerText('#notice')).startsWith('The forecast could not be loaded'), 'with nothing to load, the page says so');
    files = packed;
    const late = await open({ viewport: { width: 1280, height: 900 } }, at(run + 9, '12:00'));
    await late.page.click('#guess-tab');
    say((await late.page.innerText('#notice')).startsWith('Last updated on') && (await late.page.innerText('#guess')).includes('too old to guess against'), 'nine days without a new run, the page gives the date of its forecast and takes no guess');
    await late.page.click('#play-tab');
    say(await late.page.waitForSelector('#past .thermometer').then(() => true, () => false), 'the old days still work');
  },
};

try {
  for (const name of visits!.split(',')) { const visit = VISITS[name]; if (!visit) throw new Error(`There is no visit called ${name}.`); files = packed; sent = []; busy = false; setting = null; await visit(); }
} finally { await browser.close(); server.close(); }
