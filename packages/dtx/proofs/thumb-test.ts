/**
 * The first scene, played to its debrief on a phone by one thumb: it arrives, reads the chart through two lenses and the ladder, sends an order
 * with a stop, moves the stop on the chart, watches the number land, gets out, finishes, and reads the X-ray and the scorecard. Every press and
 * slide is a touch at the nearest point of its thing, and none may be farther than a thumb goes. Build first.
 * Usage: node proofs/thumb-test.ts [chromium|webkit] [folder for pictures]
 */
import { chromium, devices, webkit, type CDPSession, type Locator, type Page } from 'playwright-core';
import { onTheDay } from './been.ts';
import { faults } from './faults.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

/** A phone of 390 by 844 points, six of them to a millimetre. A right thumb turns about a point on the edge, a quarter of the way up, and goes 80 mm from it. */
const W = 390, H = 844, MM = 6.04, PIVOT = { x: W, y: H * 0.75 }, REACH = 80;
const { defaultBrowserType: _, ...iphone } = devices['iPhone 13']!, context = await browser.newContext({ ...iphone, viewport: { width: W, height: H } }), page: Page = await context.newPage(), touch: CDPSession | undefined = engine === 'chromium' ? await context.newCDPSession(page) : undefined;
page.setDefaultTimeout(20_000);
page.on('pageerror', (e) => { want('it runs without an error', false, e.message); });
const beat = (ms = 300) => page.waitForTimeout(ms), text = async (at: string) => ((await page.locator(at).first().textContent()) ?? '').trim(), until = (is: (arg: string) => boolean, arg = '', ms = 20_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
const there = (at: string, ms = 12_000) => page.locator(at).first().waitFor({ timeout: ms }).then(() => true, () => false), gone = (at: string) => page.locator(at).first().waitFor({ state: 'hidden' }).then(() => true, () => false);
let shot = 0;
const picture = async (name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/thumb-${++shot}-${name}.png` }); };

interface At { x: number; y: number }
/** Every press so far, and how far the thumb had to go for it. */
const went: { for: string; mm: number }[] = [];
const far = (p: At) => Math.hypot(p.x - PIVOT.x, p.y - PIVOT.y) / MM;
/** The point of a thing that is nearest to the thumb, kept a few points off its edge. */
async function nearest(of: Locator): Promise<At> { const r = (await of.boundingBox())!, within = (v: number, from: number, size: number) => Math.max(from + Math.min(12, size / 2), Math.min(from + size - Math.min(12, size / 2), v)); return { x: within(PIVOT.x - 40, r.x, r.width), y: within(PIVOT.y, r.y, r.height) }; }
const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: At) => touch!.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
async function press(name: string, of: Locator | string): Promise<void> {
  const l = typeof of === 'string' ? page.locator(of).first() : of;
  await l.waitFor(); await l.scrollIntoViewIfNeeded();
  const at = await nearest(l);
  went.push({ for: name, mm: far(at) });
  if (touch) { await send('touchStart', at); await beat(50); await send('touchEnd'); } else await page.touchscreen.tap(at.x, at.y);
  await beat();
}
/** A slide from one point to another, in a finger's small steps. */
async function slide(name: string, from: At, to: At): Promise<void> {
  went.push({ for: name, mm: Math.max(far(from), far(to)) });
  const steps = 14, on = (i: number) => ({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
  if (touch) { await send('touchStart', from); for (let i = 1; i <= steps; i++) { await send('touchMove', on(i)); await beat(16); } await send('touchEnd'); } else { await page.mouse.move(from.x, from.y); await page.mouse.down(); for (let i = 1; i <= steps; i++) { await page.mouse.move(on(i).x, on(i).y); await beat(16); } await page.mouse.up(); }
  await beat();
}
async function across(): Promise<void> { const knob = (await page.locator('.slide button').boundingBox())!, track = (await page.locator('.slide').boundingBox())!, y = knob.y + knob.height / 2; await slide('slide to send', { x: knob.x + knob.width / 2, y }, { x: track.x + track.width - 6, y }); }
const cramped = new Set<string>(), fits = async () => { for (const f of await faults(page)) cramped.add(f); };

const t = Date.now();
await onTheDay(page);
await page.goto(`${url}/index.html`);
await there('.greeting');
want('it arrives at a card that leads with the scene', /^Play a scene/.test(await text('.greeting .door')), await text('.greeting .door'));
await fits(); await picture('door');
await press('the door', '.greeting .door');
await there('.brief');
want('the scene says what it asks', /Your goal/.test(await text('.brief')), await text('.brief .goal'));
await fits(); await picture('brief');
await press('Start', '.brief .main');
await gone('.brief'); await there('.lenses');
const lens = () => text('.lenses [aria-checked=true]');

const plot = (await page.locator('.chart-page .plot').boundingBox())!, low = plot.y + plot.height - 60;
await slide('a lens', { x: 250, y: low }, { x: 130, y: low });
want('a swipe across the lower pane turns the lens', await lens() === 'Trend', await lens());
await fits(); await picture('lens');
await press('Chart again', '.dock [data-tab=Chart]');
want('Chart, pressed again, turns to the depth', await there('.page.quote'));
await fits(); await picture('depth');
await press('Chart again', '.dock [data-tab=Chart]');
want('and then to the ladder', await there('.page.ladder .rungs'));
await fits(); await picture('ladder');
await press('Chart again', '.dock [data-tab=Chart]');
await slide('the lens before', { x: 130, y: low }, { x: 250, y: low });
want('and back to the chart', await lens() === 'Price');

await press('Trade', '.dock .trade'); await there('.rising.ticket');
await press('the ticket’s rest', '.ticket .cost');
await press('a market order', page.locator('.ticket').getByRole('radio', { name: 'Market', exact: true }));
await press('a stop from the range', page.locator('.ticket .chips button').nth(1));
want('the ticket gives the order a stop', await until(() => /at risk/.test(document.querySelector('.ticket .cost')?.textContent ?? '')), await text('.ticket .cost'));
await fits(); await picture('ticket');
await press('the ticket’s rest', '.ticket .cost');
await across();
want('a slide sends it, and it fills', await until(() => /^Bought/.test(document.querySelector('.foot .squawk span')?.textContent ?? '')), await text('.foot .squawk span'));

// The stop, by the handle of its own line on the chart.
const chip = page.locator('.chart-page .level[data-kind=working]').first(), before = await text('.chart-page .level[data-kind=working]');
want('the stop is in view on the chart, with a handle of 44 points', await chip.evaluate((e) => { const r = e.getBoundingClientRect(); return !e.dataset['edge'] && r.height >= 43.5; }), before);
await fits(); await picture('held');
const handle = (await chip.boundingBox())!, grip = { x: handle.x + 30, y: handle.y + handle.height / 2 };
await slide('the stop, up', grip, { x: grip.x, y: grip.y - 12 });
const moved = await text('.chart-page .level[data-kind=working]');
want('and goes where the thumb takes it', moved !== before, `${before} to ${moved}`);

// The day, from the line at the foot, and away again with a pull.
await press('the line at the foot', '.foot .squawk'); await there('.rising.day');
await fits(); await picture('day');
const day = (await page.locator('.rising.day').boundingBox())!, middle = { x: 260, y: Math.max(day.y + 90, H * 0.55) };
// Only Chromium can be sent a finger's own slide here. Elsewhere a mouse pulls the sheet by its header.
if (touch) await slide('the day, away', middle, { x: 260, y: middle.y + 130 }); else { went.push({ for: 'the day, away', mm: far(middle) }); await page.mouse.move(200, day.y + 24); await page.mouse.down(); await page.mouse.move(200, day.y + 154); await page.mouse.up(); await beat(); }
want(`the day comes up, and goes with a pull on ${touch ? 'any part of it' : 'its header'}`, await gone('.rising.day'));

// The number, at the scene's own pace.
want('the number stands where the thumb is', (await there('.flash', 60_000)) && far(await nearest(page.locator('.flash .tells'))) < REACH, await text('.flash .tells'));
await picture('number');
await press('the line away', '.flash .tool');
await beat(4000);
await press('Positions', '.dock [data-tab=Positions]'); await there('.positions');
await fits(); await picture('positions');
// On a slow machine the stop may have been there first.
if (await there('.positions .out', 4000)) { await press('Exit', '.positions .out'); await there('.rising.ticket'); await across(); }
want('it gets out', await until(() => /^Sold|Nothing held/.test(`${document.querySelector('.foot .squawk span')?.textContent ?? ''}${document.querySelector('.positions .empty')?.textContent ?? ''}`)), await text('.foot .squawk span'));
await press('the line at the foot', '.foot .squawk'); await there('.rising.day');
await press('Finish', '.day [data-end]'); await press('Finish, meant', '.day [data-end]');
want('the end says what it came to', await there('.ending'), await text('.ending .score'));
await fits(); await picture('end');
await press('Open the X-ray', '.ending .main'); await there('.asking .options button');
const asks = page.locator('.asking .options');
for (let i = 0; i < await asks.count(); i++) await press('a guess', asks.nth(i).locator('button').first());
await fits(); await picture('asks');
await press('Show me', '.asking .main');
want('the X-ray opens', await there('.debrief .told-line, .debrief .trace, .debrief svg'));
await beat(600); await fits(); await picture('xray');
/** Scrolls a page under the thumb to its foot. */
for (let i = 0; i < 24 && !(await page.locator('.turn-over').evaluate((e) => e.getBoundingClientRect().bottom < innerHeight - 70)); i++) await slide('a page up', { x: 300, y: 720 }, { x: 300, y: 300 });
await picture('xray-foot');
await press('On to the scorecard', '.turn-over');
want('and then the scorecard', await there('.scorecard .tile'), (await text('.scorecard [data-tile=net]')).slice(0, 60));
await fits(); await picture('score');

const farthest = went.reduce((a, b) => (b.mm > a.mm ? b : a));
want(`no press is farther than a thumb goes, which is ${REACH} mm`, farthest.mm <= REACH, `${went.length} presses and slides. The farthest was ${farthest.for}, ${Math.round(farthest.mm)} mm`);
want('everything on the way is large enough and nothing goes sideways', !cramped.size, [...cramped].join(' | '));
await browser.close(); close();
if (missed) { console.log(`\n${missed} missed`); process.exit(1); }
console.log(`\nAll as it should be, in ${((Date.now() - t) / 1000).toFixed(0)} s, in ${engine}`);
