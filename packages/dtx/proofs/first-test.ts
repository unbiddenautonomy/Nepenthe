/**
 * The first minute, in a real browser: the card at the door and where its three doors lead, a first trade at a reader's pace on a laptop and on
 * a phone, timed from the moment the page is asked for, the hints, each shown once, and the tour with every stop done by hand. Build first.
 * Usage: node proofs/first-test.ts [chromium|firefox|webkit] [folder for pictures] [one part]
 */
import { chromium, firefox, webkit, devices, type BrowserContextOptions, type Page } from 'playwright-core';
import { onTheDay } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures, only] = process.argv.slice(2), path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };
const LAPTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 } }, { defaultBrowserType: _, isMobile, ...iphone } = devices['iPhone 13']!, PHONE: BrowserContextOptions = { ...iphone, ...(engine === 'firefox' ? {} : { isMobile }), viewport: { width: 390, height: 844 } };
/** The most a first trade may take, and how long a reader stops at the card, at the first hint and at the ticket, in milliseconds. A computer that draws without a graphics card is given no more. */
/** The build's machines draw a page several times slower than a phone does, and get five seconds for it. */
const MOST = process.env.CI ? 25_000 : 20_000, READS = { card: 4000, hint: 2500, ticket: 3500 };

async function arrive(name: string, more: BrowserContextOptions): Promise<{ page: Page; since: number }> {
  const page = await (await browser.newContext(more)).newPage(), since = Date.now();
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 12_000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await onTheDay(page);
  await page.goto(`${url}/index.html`);
  return { page, since };
}
const beat = (page: Page, ms = 300) => page.waitForTimeout(ms), text = async (page: Page, at: string) => ((await page.locator(at).first().textContent()) ?? '').trim(), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/first-${name}.png` }); };
const until = (page: Page, is: (arg: string) => boolean, arg = '', ms = 15_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
const gone = (page: Page, at: string) => page.locator(at).waitFor({ state: 'detached' }).then(() => true, () => false), there = (page: Page, at: string, ms = 12_000) => page.locator(at).first().waitFor({ timeout: ms }).then(() => true, () => false);
const seen = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('dtx') ?? '{}') as { seen?: string[] }).seen ?? []);
/** Whether a note is on the page whole. */
const inside = (page: Page, at: string) => page.evaluate((at) => { const r = document.querySelector(at)?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }, at);
/** Slides a knob across its track with a finger's small steps. */
async function slide(page: Page): Promise<void> {
  const knob = (await page.locator('.slide button').boundingBox())!, track = (await page.locator('.slide').boundingBox())!, y = knob.y + knob.height / 2, from = knob.x + knob.width / 2, to = track.x + track.width - 4;
  await page.mouse.move(from, y); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(from + (to - from) * i / 12, y); await beat(page, 16); }
  await page.mouse.up();
}

async function firstTrade(name: string, more: BrowserContextOptions, phone: boolean): Promise<Page> {
  const { page, since } = await arrive(name, more);
  await page.locator('.greeting').waitFor();
  const ready = Date.now() - since; await page.locator('.greeting .running time').waitFor();
  const line = () => text(page, '.greeting .running time'), then = await line();
  want(`${name}: a card says what this is`, /simulated Indian market/.test(await text(page, '.greeting h3')) && /2,\d00 simulated traders/.test(await text(page, '.greeting p')), await text(page, '.greeting p'));
  want(`${name}: it has three doors`, (await page.locator('.greeting .door').count()) === 3);
  await beat(page, READS.card);
  want(`${name}: the market runs behind it`, (await line()) > then, `${then} to ${await line()}`);
  await picture(page, `${phone ? 'phone' : 'laptop'}-card`);
  // A phone's card leads with the scene, and a laptop's with the trade.
  const doors = (await page.locator('.greeting .door b').allTextContents()).join(', '), trade = page.locator('.greeting .door', { hasText: 'Trade now' }), busiest = await text(page, '.greeting .door .name');
  want(`${name}: the door it leads with suits it`, doors.startsWith(phone ? 'Play a scene' : 'Trade now'), doors);
  await (phone ? trade.tap() : trade.click());
  want(`${name}: the door leads to the busiest name`, (await there(page, '.nudge[data-of=keys]')) && (await text(page, phone ? '.deck .title .name' : '.frame[data-kind=GP] .name')).includes(busiest.replace('™', '').trim()), busiest);
  await beat(page, READS.hint);
  want(`${name}: the first hint is whole`, await inside(page, '.nudge'), await text(page, '.nudge p'));
  await picture(page, `${phone ? 'phone' : 'laptop'}-hint`);
  if (phone) await page.locator('.dock .trade').tap(); else await page.keyboard.press('b');
  await there(page, '.nudge[data-of=send]');
  await beat(page, READS.ticket);
  want(`${name}: the ticket has its stop already`, /At risk₹[\d,]+|₹[\d,]+ at risk/.test(((await page.locator(phone ? '.rising.ticket' : '.body[data-kind=TICKET]').textContent()) ?? '').replaceAll(/\s+/g, ' ')), await text(page, '.nudge p'));
  want(`${name}: and its hint is whole`, await inside(page, '.nudge'));
  await picture(page, `${phone ? 'phone' : 'laptop'}-ticket`);
  if (phone) await slide(page); else await page.keyboard.press('Enter');
  const filled = await until(page, () => /at risk/.test(document.querySelector('.callout .says,.foot .squawk span')?.textContent ?? '')), took = Date.now() - since;
  want(`${name}: a first trade within ${MOST / 1000} seconds of arriving`, filled && took <= MOST, `${(took / 1000).toFixed(1)} s, ${(Object.values(READS).reduce((a, n) => a + n) / 1000).toFixed(1)} of them reading. The card was there after ${(ready / 1000).toFixed(1)}`);
  want(`${name}: the squawk line says where the stop is and what is at risk`, filled, await text(page, phone ? '.foot .squawk span' : '.callout .says span'));
  want(`${name}: one more hint, for a trade that is live`, await there(page, '.nudge[data-of=manage]'), await text(page, '.nudge p').catch(() => ''));
  await picture(page, `${phone ? 'phone' : 'laptop'}-filled`);
  return page;
}

async function laptop(): Promise<void> {
  const page = await firstTrade('a laptop', LAPTOP, false);
  const risk = Number(/puts ₹([\d,]+) at risk/.exec(await text(page, '.callout .says span'))?.[1]?.replaceAll(',', '') ?? 0);
  // The price goes on moving between the ticket and the fill.
  want('the first order is sized from the visitor’s own rule', risk > 1000 && risk <= 3000, `₹${risk}`);
  await page.locator('.nudge .tool').click();
  want('a hint goes when it is put away', await gone(page, '.nudge[data-of=manage]'));
  await page.keyboard.press('s'); await beat(page, 400);
  want('the second order is an ordinary one, and has no hint', (await page.locator('.nudge').count()) === 0, (await page.locator('.nudge').allTextContents()).join());
  await page.keyboard.press('Enter');
  // The next visit: nothing that was met comes back.
  await page.reload();
  await page.locator('.frame').first().waitFor(); await beat(page, 1500);
  want('neither the card nor a hint is shown twice', (await page.locator('.greeting,.nudge').count()) === 0, `${(await seen(page)).join(' ')}. ${(await page.locator('.greeting,.nudge').allTextContents()).join()}`);
  await page.locator('.strip .brand').click();
  want('the brand brings the card back', await there(page, '.greeting'));
  await page.locator('.greeting footer .plain').click();
  want('it tells how the market is made', (await page.locator('.made li').count()) === 4);
  await picture(page, 'laptop-made');
  await page.keyboard.press('Escape'); await page.locator('.door').first().waitFor(); await page.keyboard.press('Escape');
  want('Escape goes back, and then to the desk', await gone(page, '.greeting'));
  await page.context().close();
}

/** Every stop is done with the keys it names, and never with its own button. */
async function laptopTour(): Promise<void> {
  const { page } = await arrive('the tour', LAPTOP), at = async (name: string) => { const ok = await until(page, (n) => document.querySelector('.tour-stop header b')?.textContent === n, name, 12_000); await beat(page, 400); return ok && (await inside(page, '.tour-stop')); }, done = () => there(page, '.tour-stop .did', 6000);
  await page.locator('.door').nth(2).click();
  want('the third door is a tour, and its first stop is the day', await at('The day'), await text(page, '.tour-stop header small'));
  await picture(page, 'tour-day');
  want('a door that is pressed at once does not stop the morning', await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00', '', 30_000), await text(page, '.clock time'));
  const r = (await page.locator('.ribbon .whole').boundingBox())!;
  await page.mouse.click(r.x + r.width * 0.11, r.y + r.height / 2);
  want('pressing a moment does it', await done());
  want('then the chart', await at('The chart'));
  await picture(page, 'tour-chart');
  await page.keyboard.press(await text(page, '.tour-stop p kbd'));
  want('a key turns its lens', await done());
  want('then the ticket', await at('The ticket'));
  await page.keyboard.press('b'); await beat(page, 400);
  await picture(page, 'tour-ticket');
  await page.keyboard.press('Enter');
  want('an order is sent', await done());
  want('then the wire', await at('The wire'));
  await page.locator('.callout .says').click();
  want('its line opens the day’s story', await done());
  want('then the scorecard', (await at('The scorecard')) && (await page.locator('.panel.history').count()) === 0);
  await page.keyboard.press('/'); await page.keyboard.type('score'); await page.keyboard.press('Enter');
  want('it opens from the command line', await done());
  await picture(page, 'tour-score');
  want('then the X-ray', (await at('The X-ray')) && (await page.locator('.body[data-kind=SCORE]').count()) === 0);
  await page.keyboard.press('8');
  want('a key turns to where it opens', await done());
  await picture(page, 'tour-xray');
  want('and the tour ends', await at('That is the desk'), await text(page, '.tour-stop p'));
  await page.locator('.tour-stop .main').click();
  want('which leads back to trading', (await gone(page, '.tour-stop')) && (await there(page, '.frame[data-kind=GP]')));
  await page.context().close();
}

/** The same six on a phone, where a stop may also be shown. */
async function phoneTour(): Promise<void> {
  const { page } = await arrive('the phone’s tour', PHONE);
  await page.locator('.door').nth(2).click();
  const names = ['The day', 'The chart', 'The ticket', 'The wire', 'The scorecard', 'The X-ray'], met: string[] = [];
  let whole = true;
  for (const name of names) {
    if (!(await until(page, (n) => document.querySelector('.tour-stop header b')?.textContent === n, name, 12_000))) break;
    await beat(page, 400);
    if (!(await inside(page, '.tour-stop'))) whole = false;
    await picture(page, `phone-${names.indexOf(name) + 1}`);
    if (name === 'The ticket') { await page.locator('.dock .trade').click(); await page.locator('.slide').waitFor(); await beat(page, 400); await picture(page, 'phone-3-open'); await slide(page); await beat(page, 1500); /* A slow computer may still have had the tour's note over the knob. */ if (await page.locator('.slide').count()) await slide(page); } else await page.locator('.tour-stop footer .plain').first().click();
    if (await there(page, '.tour-stop .did', 6000)) met.push(name);
  }
  want('a phone’s tour has the same six stops', met.length === 6, met.join(', '));
  want('and each is whole on its screen', whole);
  want('it ends under Play', (await until(page, () => document.querySelector('.tour-stop header b')?.textContent === 'That is the desk')) && (await page.locator('.dock [data-tab=Play][aria-selected=true]').count()) === 1);
  await page.locator('.tour-stop .main').click(); await page.locator('.dock [data-tab=Play]').click();
  await page.getByRole('button', { name: 'About this desk' }).click();
  want('and Play brings the card back', await there(page, '.greeting'));
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await firstTrade('a phone', PHONE, true);
  const small = await page.evaluate(() => [...document.querySelectorAll('.nudge button,.dock button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).length);
  want('every button under a thumb is large enough', small === 0, `${small} too small`);
  await page.context().close();
}

/** The second door, and a scene that no hint disturbs. */
async function scene(): Promise<void> {
  const { page } = await arrive('the second door', LAPTOP);
  await page.locator('.door').nth(1).click();
  want('the second door is a scene', await there(page, '.brief', 20_000), await text(page, '.brief h3'));
  await page.locator('.brief .main').click(); await page.locator('.brief').waitFor({ state: 'detached', timeout: 25_000 }); await beat(page, 1500);
  want('a scene has no hints', (await page.locator('.nudge').count()) === 0 && !(await seen(page)).includes('keys'), (await seen(page)).join(' '));
  await page.context().close();
}

const t = Date.now();
// A trade against the clock has the computer to itself.
const does = (part: () => Promise<void>) => (!only || part.name === only ? part() : undefined);
await does(laptop);
await does(phone);
await Promise.all([laptopTour, phoneTour, scene].map(does));
await browser.close(); close();
console.log(missed ? `\n${missed} missed` : `\nAll as it should be, in ${((Date.now() - t) / 1000).toFixed(0)} s, in ${engine}`);
process.exit(missed ? 1 : 0);
