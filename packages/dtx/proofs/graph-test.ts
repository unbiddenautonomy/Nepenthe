/**
 * Drives the desk's real chart with the market held still: its lenses, its studies, its drawings, the names beside it and the orders
 * on it. Build first. Usage: node proofs/graph-test.ts [chromium|firefox|webkit]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { INTERVALS } from '../src/contract/feed.ts';
import { LENSES, TOOL, TOOLS, TYPES, type Drawing } from '../src/desk/charts.ts';
import { serve } from './serve.ts';

const engine = process.argv[2] ?? 'chromium', path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

interface Look { from: number; to: number; top: number; bottom: number; first: number; last: number; wide: number; bars: number }
type Proof = { chartAt(id: string): import('../src/panes/chart-use.ts').ChartUse; broker: import('../src/contract/broker.ts').Broker; feed: import('../src/contract/feed.ts').Feed; controls: import('../src/contract/feed.ts').Controls };
type G = { proof: Proof };

async function open(more: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more }), page = await context.newPage();
  // WebKit's port for test machines draws without a graphics card, a few frames a second when several desks are open.
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 8000);
  page.on('pageerror', (e) => { want('the chart runs without an error', false, e.message); });
  await page.goto(`${url}/proofs/graph.html`);
  await ready(page);
  return page;
}
/** Two whole frames, and a moment. */
const frames = async (page: Page) => { await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); await page.waitForTimeout(40); };
/** Several desks start at once here, on a machine with few cores, so the start alone may take its time. */
const ready = async (page: Page) => {
  await page.locator('.legend').first().waitFor({ state: 'attached', timeout: 40_000 });
  await still(page);
};
/** The chart takes its dates and its heights some frames after they are asked for, and those come late when the machine is busy. It is measured once it has stood still through four looks with frames between them. */
const still = async (page: Page): Promise<Look> => {
  for (let was = '', same = 0, i = 0; same < 4 && i < 200; i++) { await frames(page); const is = await stands(page).then((s) => JSON.stringify(s), () => `not yet ${i}`); same = is === was ? same + 1 : 0; was = is; }
  return stands(page);
};
const id = (page: Page) => page.evaluate(() => (document.querySelector('.body.chart')?.id ?? 'body-pocket-chart').slice(5));
/** Where the candles stand: the dates in view, the place of two prices and of two bars, all in fractions of a pixel. */
const stands = async (page: Page, pane?: string): Promise<Look> => page.evaluate((pane) => {
  const { view } = (globalThis as unknown as G).proof.chartAt(pane), scale = view!.chart.timeScale(), r = scale.getVisibleLogicalRange()!, { bars } = view!, close = bars[Math.min(100, bars.length - 1)]!.close;
  return { from: r.from, to: r.to, top: view!.anchor.priceToCoordinate(close * 1.01)!, bottom: view!.anchor.priceToCoordinate(close * 0.99)!, first: scale.logicalToCoordinate(Math.ceil(r.from) as never)!, last: scale.logicalToCoordinate(bars.length - 1 as never)!, wide: scale.width(), bars: bars.length };
}, pane ?? await id(page));
const apart = (a: Look, b: Look) => Math.max(...(Object.keys(a) as (keyof Look)[]).map((k) => Math.abs(a[k] - b[k])));
const which = (a: Look, b: Look) => (Object.keys(a) as (keyof Look)[]).filter((k) => Math.abs(a[k] - b[k]) > 0.01).map((k) => `${k} ${a[k].toFixed(2)}>${b[k].toFixed(2)}`).join(" ");
/** Whether something comes to be so. A slow machine draws a change some frames after the click. */
const comes = async (so: () => Promise<boolean>): Promise<boolean> => { for (const end = Date.now() + 6000; Date.now() < end;) { if (await so()) return true; await new Promise((r) => setTimeout(r, 50)); } return so(); };
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('graph')!) as { arranged: { drawings: Record<string, Drawing[]>; studies: Record<string, { of: string; with?: number[] }[]>; lenses: { name: string }[] } });
const drawings = async (page: Page) => (await kept(page)).arranged.drawings['RELIANCE'] ?? [];
const plot = async (page: Page) => (await page.locator('.canvas:visible').first().boundingBox())!;
const tool = (page: Page, name: string) => page.locator('.tools:visible').getByRole('button', { name, exact: true });
/** Puts a drawing down as a hand does: a drag for two places, and a press for each one more. */
async function draw(page: Page, name: string, places: [number, number][]): Promise<void> {
  const box = await plot(page), at = (p: [number, number]) => [box.x + p[0], box.y + p[1]] as const, [a, b, c] = places;
  await tool(page, name).click();
  await page.mouse.move(...at(a!)); await page.mouse.down();
  if (b) await page.mouse.move(...at(b), { steps: 4 });
  await page.mouse.up();
  if (c) { await page.mouse.move(...at(c), { steps: 3 }); await page.mouse.down(); await page.mouse.up(); }
  await page.waitForTimeout(60);
}

/** The plan's own check: changing the lens changes no candle, zoom, drawing or crosshair. */
async function lenses(): Promise<void> {
  const page = await open(), box = await plot(page);
  await draw(page, 'Trend line', [[120, 260], [320, 160]]);
  await page.keyboard.press('Escape');
  // A view of the visitor's own, neither the first nor the last there is.
  await page.mouse.move(box.x + 300, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 420, box.y + 200, { steps: 5 }); await page.mouse.up();
  await page.mouse.wheel(0, -240); await page.waitForTimeout(150); await page.mouse.move(box.x + 260, box.y + 180); await page.waitForTimeout(150);
  const before = await still(page), drawn = JSON.stringify(await drawings(page)), under = () => page.locator('.legend .ohlc b').first().textContent(), hair = await under(), far: string[] = [], seen: string[] = [];
  for (let i = 1; i <= LENSES.length; i++) {
    await page.keyboard.press(']'); await page.waitForTimeout(120);
    const lens = await page.locator('[data-menu=lens] b').textContent() ?? '', now = await stands(page);
    seen.push(lens);
    if (apart(before, now) > 0.01 || JSON.stringify(await drawings(page)) !== drawn || await under() !== hair) far.push(`${lens} by ${which(before, now)}, crosshair ${await under()}`);
  }
  want('changing the lens changes no candle, zoom, drawing or crosshair', !far.length && !!hair && seen.length === new Set(seen).size, far.join('; ') || `${seen.join(', ')}, with the crosshair on ${hair}`);
  await page.keyboard.press('['); await page.waitForTimeout(80);
  want('and the bracket keys go both ways round', await page.locator('[data-menu=lens] b').textContent() === 'Pressure');
  await page.context().close();
}

async function studies(): Promise<void> {
  const page = await open(), rows = () => page.locator('.slot .what b').allTextContents(), pane = await id(page), says = () => page.locator('.legend p:not(.ohlc)').allTextContents();
  await page.keyboard.press(']'); await page.keyboard.press('i'); await page.locator('.panel.studies').waitFor();
  const first = await rows();
  await page.keyboard.type('supertrend'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const added = await rows();
  await page.locator('.slot .what', { hasText: 'EMA 20' }).click(); await page.getByRole('button', { name: 'More, length' }).click(); await page.getByRole('button', { name: 'More, length' }).click(); await page.waitForTimeout(80);
  const longer = await rows();
  want('a study is found by its name, put on, and given another length', first.join() === 'Volume,EMA 20,EMA 50,ADX 14' && added.at(-1) === 'Supertrend 10' && longer.includes('EMA 22'), longer.join(', '));
  await page.keyboard.press('Escape');
  const words = await says();
  want('every study on the chart says in words what it reads', words.length === 5 && words.every((w) => /[a-z]{4,}/.test(w) && !/NaN|undefined/.test(w)), words.join(' | '));
  await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(80); const back = (await kept(page)).arranged.studies[`${pane}/Trend`]?.map((s) => `${s.of}${s.with ?? ''}`).join();
  want('one undo takes back both presses of the length', back === 'VOL,EMA,EMA50,ADX,ST', back);
  await page.locator('[data-menu=lens]').click(); await page.getByLabel('A name for a lens of your own').fill('Mine'); await page.getByRole('button', { name: 'Keep', exact: true }).click(); await page.waitForTimeout(100);
  await page.reload(); await ready(page);
  await page.keyboard.press('i'); await page.locator('.panel.studies').waitFor();
  want('a lens of one’s own is kept, and is there on the next visit', await page.locator('[data-menu=lens] b').textContent() === 'Mine' && (await rows()).join() === 'Volume,EMA 20,EMA 50,ADX 14,Supertrend 10', (await rows()).join());
  await page.keyboard.press('Escape'); await page.keyboard.press('ControlOrMeta+z');
  for (const code of ['macd 5 35 5', 'lens volatility', 'ichimoku']) { await page.keyboard.press('/'); await page.keyboard.type(code); await page.keyboard.press('Enter'); await page.waitForTimeout(80); }
  want('and all of it can be typed', await page.locator('[data-menu=lens] b').textContent() === 'Volatility' && (await says()).some((w) => w.startsWith('Cloud')) && (await kept(page)).arranged.studies[`${pane}/Mine`]?.at(-1)?.with?.join() === '5,35,5');
  await page.keyboard.press('f'); await page.locator('.sheet').waitFor();
  const heads = await page.locator('.sheet .heads span').allTextContents();
  want('their numbers are on the other face', heads.includes('Bands 20 Upper') && heads.includes('ATR 14'), heads.join(', '));
  await page.context().close();
}

async function shapes(): Promise<void> {
  const page = await open(), pane = await id(page), before = await still(page), wrong: string[] = [];
  for (const type of TYPES) {
    await page.locator('[data-menu=type]').click(); await page.getByRole('menuitemradio', { name: type, exact: true }).click(); // Heikin-Ashi may reach a little further than the bars it is made of, and lines leave out the highs and lows, so the scale is theirs to set.
    if (!await comes(async () => { const now = await stands(page); return Math.abs(now.first - before.first) + Math.abs(now.last - before.last) + Math.abs(now.from - before.from) <= 0.01; })) wrong.push(`${type} ${which(before, await stands(page))}`);
  }
  want('seven ways to draw the bars keep the same dates in view', !wrong.length, wrong.join());
  await page.locator('[data-menu=type]').click(); await page.getByRole('menuitemradio', { name: 'Candles', exact: true }).click();
  const many: string[] = [];
  for (const interval of INTERVALS) {
    await page.evaluate(([pane, interval]) => { (globalThis as unknown as G).proof.chartAt(pane!).setMenu('interval'); void interval; }, [pane, interval]);
    await page.locator('.panel .pick').nth(INTERVALS.indexOf(interval)).click();
    await comes(async () => !many.length || ` ${(await stands(page)).bars}` !== many.at(-1)!.slice(many.at(-1)!.indexOf(' ')));
    const { bars, last } = await still(page); many.push(`${interval} ${bars}`);
    if (bars < 5 || last < 0) want(`${interval} has bars`, false, `${bars} bars, the last at ${last}`);
  }
  want('ten intervals each show their own bars', many.length === 10 && new Set(many.map((m) => m.split(' ')[1])).size === 10, many.join(', '));
  await page.locator('.choice [role=radio]', { hasText: '5m' }).first().click(); await page.waitForTimeout(300);
  await page.keyboard.press('/'); await page.keyboard.type('CMP TCS'); await page.keyboard.press('Enter'); await page.locator('.beside').waitFor();
  const byHand = () => page.evaluate(async (pane) => {
    const { feed, chartAt } = (globalThis as unknown as G).proof, { view } = chartAt(pane), left = Math.ceil(view!.chart.timeScale().getVisibleLogicalRange()!.from), from = view!.bars[left]!.time, percent = async (id: string) => { const all = await feed.candles(id, '5m', 0, Infinity), start = all.filter((c) => c.time <= from).at(-1)!.close; return ((all.at(-1)!.close / start - 1) * 100).toFixed(2); };
    return [await percent('RELIANCE'), await percent('TCS')];
  }, pane), onIt = async () => (await page.locator('.beside .num').allTextContents()).map((t) => t.replace('−', '-').replace(/[+%]/g, ''));
  let sums: string[] = [], shown: string[] = [];
  want('a name beside this one is counted in percent from the left edge', await comes(async () => { [sums, shown] = [await byHand(), await onIt()]; return sums.join() === shown.join(); }), `${shown.join(' and ')}, by hand ${sums.join(' and ')}`);
  await page.context().close();
}

async function drawn(): Promise<void> {
  const page = await open(), PLACES: Record<string, [number, number][]> = { trend: [[100, 200], [300, 140]], level: [[200, 330]], channel: [[60, 380], [180, 330], [120, 410]], fib: [[330, 390], [430, 270]], box: [[60, 100], [120, 140]], measure: [[150, 250], [230, 210]], plan: [[460, 300], [520, 340]], note: [[340, 120]] };
  const made: number[] = [];
  for (const t of TOOLS) { await draw(page, TOOL[t].name, PLACES[t]!); if (t === 'note') { await page.keyboard.type('Look here'); await page.keyboard.press('Enter'); } await page.keyboard.press('Escape'); made.push((await drawings(page)).length); }
  const all = await drawings(page);
  want('eight tools each draw', made.join() === '1,2,3,4,5,6,7,8' && all.map((d) => d.of).join() === TOOLS.join() && all.at(-1)!.words === 'Look here' && all[2]!.at.length === 3, all.map((d) => d.of).join(', '));
  const text = JSON.stringify(all), places = () => page.evaluate((pane) => { const { view } = (globalThis as unknown as G).proof.chartAt(pane); return view!.moments.place(JSON.parse(localStorage.getItem('graph')!).arranged.drawings.RELIANCE[0].at[0].time); }, pane), pane = await id(page), at = await places();
  for (const i of ['15m', '1h', '1m']) { await page.locator('.choice [role=radio]', { hasText: new RegExp(`^${i}$`) }).first().click(); await page.waitForTimeout(200); await still(page); }
  want('they keep their moments and prices through other intervals', await comes(async () => JSON.stringify(await drawings(page)) === text && Math.abs(await places() - at) < 1e-6));
  await page.reload(); await ready(page);
  want('and are there on the next visit, on this name alone', JSON.stringify(await drawings(page)) === text);
  const box = await plot(page);
  // The middle of the trend line, away from both ends.
  await page.mouse.click(box.x + 200, box.y + 170); await page.locator('.picked').waitFor();
  await page.mouse.move(box.x + 200, box.y + 170); await page.mouse.down(); await page.mouse.move(box.x + 220, box.y + 190, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(60);
  const moved = (await drawings(page))[0]!;
  want('a drawing is picked by a press and moved by a drag', moved.of === 'trend' && moved.at[0]!.time > all[0]!.at[0]!.time && moved.at[0]!.price < all[0]!.at[0]!.price);
  await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(60);
  want('one undo puts it back', JSON.stringify(await drawings(page)) === text);
  await page.mouse.click(box.x + 200, box.y + 170); await page.getByRole('button', { name: 'Lock it where it is' }).click();
  await page.mouse.move(box.x + 200, box.y + 170); await page.mouse.down(); await page.mouse.move(box.x + 230, box.y + 200, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(60);
  want('a locked one stays where it is', (await drawings(page))[0]!.locked === true && JSON.stringify((await drawings(page))[0]!.at) === JSON.stringify(all[0]!.at));
  await page.keyboard.press('Delete'); await page.waitForTimeout(60);
  want('Delete takes the picked one away', (await drawings(page)).length === 7);
  await tool(page, 'Snap to the bars’ own prices').click();
  const early = await page.evaluate((pane) => { const { view } = (globalThis as unknown as G).proof.chartAt(pane), last = view!.bars.at(-1)!; try { view!.mark([{ time: last.time + 600, side: 'buy' }]); return view!.under(last.time + 600) === view!.bars.length - 1; } catch { return false; } finally { view!.mark([]); } }, pane);
  await page.waitForTimeout(200);
  want('a trade that is heard of before its bar stands on the last one', early);
  const target = await page.evaluate((pane) => { const { view } = (globalThis as unknown as G).proof.chartAt(pane), i = view!.bars.length - 12, b = view!.bars[i]!; return { x: view!.chart.timeScale().logicalToCoordinate(i as never)!, y: view!.anchor.priceToCoordinate(b.high)!, high: Math.round(b.high * 100), time: b.time }; }, pane);
  await draw(page, 'Horizontal line', [[target.x, target.y - 6]]);
  const snapped = (await drawings(page)).at(-1)!.at[0]!;
  want('the magnet takes the high of the bar under the hand', snapped.price === target.high && snapped.time === target.time, `${snapped.price} for ${target.high}`);
  await tool(page, 'Take away every drawing on RELIANCE™').click(); await page.waitForTimeout(60); const none = (await drawings(page)).length; await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(60);
  want('all of them go at once, and undo brings them back', none === 0 && (await drawings(page)).length === 8);
  await page.context().close();
}

/** The market is played on by hand here, a few seconds at a time, so that nothing fills by surprise. */
async function orders(): Promise<void> {
  const page = await open(), pane = await id(page), step = (n: number) => page.evaluate((n) => { (globalThis as unknown as G).proof.controls.step(n); }, n), account = () => page.evaluate(() => (globalThis as unknown as G).proof.broker.account()), y = (price: number) => page.evaluate(([pane, price]) => (globalThis as unknown as G).proof.chartAt(pane as string).view!.anchor.priceToCoordinate(price as number)!, [pane, price] as const);
  for (const name of ['Limit', 'SL', 'SL-M', 'Delivery', 'Market', 'Intraday']) await page.getByRole('radio', { name, exact: true }).click();
  for (const name of ['More, shares', 'Less, shares']) await page.getByRole('button', { name }).click();
  await step(5); await page.waitForTimeout(150);
  want('choosing on the ticket sends nothing', (await account()).orders.length === 0, `${(await account()).orders.length} orders`);
  const last = await page.evaluate((pane) => (globalThis as unknown as G).proof.chartAt(pane).view!.bars.at(-1)!.close, pane), price = Math.round(last * 0.996 * 10) / 10;
  await page.keyboard.press('/'); await page.keyboard.type(`B RELIANCE 100 @ ${price}`); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const box = await plot(page), draft = page.locator('.level[data-kind=draft]');
  want('the order on the ticket stands on the chart before it is sent', (await draft.textContent())?.startsWith('Buy 100Limit') === true && (await account()).orders.length === 0, await draft.textContent() ?? '');
  const down = async (from: number, by: number) => { const top = await y(from); await page.mouse.move(box.x + 60, box.y + top); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + top + by, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); };
  // The chart makes room for the new line first, which a slow browser does a few frames later.
  const before = await still(page);
  await down(price, 24);
  const typed = Number((await page.getByLabel('Price', { exact: true }).inputValue()).replaceAll(',', ''));
  want('its line moves the ticket’s price, a tick at a time, and not the chart', typed < price && Math.abs(typed * 10 - Math.round(typed * 10)) < 1e-6 && apart(before, await still(page)) < 0.01, `${price} to ${typed}, and the chart by ${apart(before, await still(page))}`);
  await page.getByRole('button', { name: /^Buy 100 at/ }).click(); 
  /** An order is on its way for as long as the machine takes to carry it, so the market goes on a second at a time until it is there. */
  const arrives = (so: () => Promise<boolean>) => comes(async () => await so() || (await step(1), false));
  const working = page.locator('.level[data-kind=working]');
  want('once sent it stands there as a working order, and the draft is gone', await arrives(async () => await working.count() === 1 && await draft.count() === 0), await working.textContent().catch(() => '') ?? '');
  await still(page); await down(typed, 18); await arrives(async () => (await account()).orders[0]!.request.price !== Math.round(typed * 100));
  const [order] = (await account()).orders;
  want('a drag changes the price of the order itself', order!.request.price! < Math.round(typed * 100) && order!.request.price! % 10 === 0 && ['open', 'sent'].includes(order!.state), `${typed} to ${order!.request.price! / 100}, ${order!.state}`);
  await working.focus(); await page.keyboard.press('ArrowUp');
  want('an arrow key moves it one tick', await arrives(async () => (await account()).orders[0]!.request.price === order!.request.price! + 10));
  await working.getByRole('button').click();
  want('and its cross cancels it', await arrives(async () => (await account()).orders[0]!.state === 'cancelled' && await working.count() === 0), `${(await account()).orders[0]!.state}, ${await working.count()} on the chart`);
  await page.keyboard.press('/'); await page.keyboard.type('B RELIANCE 200'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  want('what is held stands at its average, with what it has made', await arrives(async () => await page.locator('.level[data-kind=held]').count() === 1 && (await page.locator('.level[data-kind=held]').textContent())?.startsWith('Long 200') === true), await page.locator('.level[data-kind=held]').textContent().catch(() => '') ?? '');
  await draw(page, 'Plan a trade', [[300, 260], [360, 300]]); await page.getByRole('button', { name: 'Write the order' }).click(); await page.waitForTimeout(100);
  const send = await page.locator('.send').textContent() ?? '';
  want('a plan writes its entry on the ticket and sends nothing', /^Buy .* at \d/.test(send) && (await account()).orders.length === 2, send);
  await page.context().close();
}

/** The six vital signs, wherever they stand, and that they are of the name they stand beside. */
async function signs(): Promise<void> {
  const page = await open(), cells = () => page.locator('.plot>.signs .sign').evaluateAll((all) => all.map((e) => [...e.children].slice(0, 2).map((c) => c.textContent).join(': '))), read = async () => { await page.waitForFunction(() => { const b = [...document.querySelectorAll('.plot>.signs .sign b')]; return b.length === 6 && b.every((e) => e.textContent !== '…'); }); return cells(); };
  const first = await read();
  want('six vital signs stand over the chart', first.map((c) => c.split(':')[0]).join() === 'Move,Range used,Activity,Cost,Pressure,State' && /normal day|None/.test(first[0]!) && /% of usual/.test(first[1]!) && /× usual/.test(first[2]!), first.join(', '));
  await page.keyboard.press('/'); await page.keyboard.type('VITAL TCS'); await page.keyboard.press('Enter'); await page.locator('.panel.vital .signlist').waitFor();
  const said = await page.locator('.panel.vital dd').allTextContents(), other = await read();
  want('typing VITAL says each in full, and how it ranks among thirty days', said.length === 6 && said.filter((t) => /than on (\d+%|every one|none) of the last 30 days at 10:00/.test(t)).length === 5 && other.join() !== first.join() && (await page.locator('.panel.vital').textContent())!.includes('TCS'), said[0]);
  const over = page.locator('.plot>.signs'), left = (n: number) => over.first().waitFor({ state: n ? 'attached' : 'detached' }).then(() => true, () => false);
  await page.getByRole('button', { name: 'Take them off this chart' }).click(); const gone = await left(0); await page.keyboard.press('Escape'); await page.locator('.panel.vital').waitFor({ state: 'detached' });
  await page.keyboard.press('/'); await page.keyboard.type('VITAL'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Keep them over this chart' }).click(); const again = await left(1); if (await page.locator('.panel.vital').count()) await page.keyboard.press('Escape');
  want('they can be taken off a chart and put back', gone && again && await over.count() === 1);
  await page.locator('.row .name[data-id=ITC], .name[data-id=ITC]').first().hover(); await page.keyboard.down('Alt'); await page.locator('.peek .sign').first().waitFor();
  await comes(async () => !(await page.locator('.peek .sign b').allTextContents()).slice(0, 4).includes('…')); await page.waitForTimeout(100);
  const peek = await page.locator('.peek .sign b').allTextContents(), box = (await page.locator('.peek').boundingBox())!;
  want('the Peek card has them too, and stays on the screen', peek.length === 6 && !peek.slice(0, 4).includes('…') && box.y >= 0 && box.y + box.height <= 900, `${peek.join(', ')}, ${Math.round(box.height)} px tall`);
  await page.keyboard.up('Alt'); await page.keyboard.press('2'); await page.waitForTimeout(500);
  want('four charts of one name do not say it four times', await page.locator('.plot>.signs:visible').count() === 0);
  await page.keyboard.press('1'); await page.setViewportSize({ width: 1180, height: 700 }); await page.waitForTimeout(500); await read();
  const row = await page.locator('.plot>.signs').evaluate((e) => { const all = [...e.children].map((c) => c.getBoundingClientRect()), r = e.getBoundingClientRect(); return { wide: Math.round(r.width), over: Math.round(all.at(-1)!.right - r.right), least: Math.round(Math.min(...all.slice(1).map((c, i) => c.left - all[i]!.right))) }; });
  want('and they fit over the chart of a small laptop', row.over <= 0 && row.least >= 6, `${row.wide} px wide, at least ${row.least} px between two`);
  await page.context().close();
  const small = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine === 'firefox' ? {} : { isMobile: true }) });
  await small.getByRole('tab', { name: 'About' }).tap(); await small.locator('.about-page .signlist').waitFor();
  want('a phone lists them on its About page', await small.locator('.about-page dd b').count() === 6 && await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), (await small.locator('.about-page dd b').allTextContents()).join(', '));
  await small.context().close();
}

/** A phone: the chips, the swipe, one pane under the bars, and the sheets. */
async function phone(): Promise<void> {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine === 'firefox' ? {} : { isMobile: true }) }), pane = 'pocket-chart', chip = () => page.locator('.lenses [aria-checked=true]').textContent(), before = await stands(page, pane), far: string[] = [];
  const panes = () => page.evaluate((pane) => (globalThis as unknown as G).proof.chartAt(pane).view!.chart.panes().length, pane);
  for (const lens of ['Trend', 'Momentum', 'Pressure', 'Price']) { await page.getByRole('radio', { name: lens }).tap(); await page.waitForTimeout(100); const by = apart(before, await stands(page, pane)); if (by > 0.01 || await panes() !== 2) far.push(`${lens} by ${which(before, await stands(page, pane))}, ${await panes()} panes`); }
  want('on a phone a lens changes one pane under the bars and nothing else', !far.length, far.join('; '));
  const box = await plot(page), low = await page.evaluate((pane) => (globalThis as unknown as G).proof.chartAt(pane).view!.tops()[1]!, pane) + 60;
  // Playwright can tap and not swipe, so the finger is told to the page event by event.
  const swipe = (by: number) => page.evaluate(([x, y, by]) => { const el = document.elementFromPoint(x!, y!)!, say = (type: string, at: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: at, clientY: y!, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 })); const { setPointerCapture } = Element.prototype; Element.prototype.setPointerCapture = () => {}; say('pointerdown', x!); for (let i = 1; i <= 4; i++) say('pointermove', x! + by! * i / 4); say('pointerup', x! + by!); Element.prototype.setPointerCapture = setPointerCapture; }, [box.x + 180, box.y + low, by]);
  await swipe(-80); await page.waitForTimeout(120); const next = await chip(); await swipe(80); await page.waitForTimeout(120);
  want('a swipe across that pane turns to the next lens, and back', next === 'Trend' && await chip() === 'Price' && apart(before, await stands(page, pane)) < 0.01, `${next}, then ${await chip()}`);
  await page.getByRole('button', { name: 'More' }).tap(); await page.getByRole('menuitemradio', { name: /^Volatility/ }).tap(); await page.waitForTimeout(150);
  want('the rest are on a sheet, and the chip says which is on', await page.locator('.lenses .more').textContent() === 'Volatility' && await page.locator('.rising').count() === 0);
  await page.locator('.dock .trade').tap(); await page.locator('.level[data-kind=draft]').waitFor();
  const grip = (await page.locator('.level[data-kind=draft]').boundingBox())!;
  want('the order being written stands on the chart with a handle a thumb can hold', grip.height >= 44, `${grip.height} px tall`);
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.phone button, .phone input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.chip,.legend') && r.height < 43.5; }).map((e) => `${e.textContent || e.ariaLabel} ${Math.round(e.getBoundingClientRect().height)}`));
  want('and every key is at least 44 px tall', !small.length, small.join(', '));
  await page.context().close();
}

/** Thirty sessions of minutes, with five studies. Frame rates are printed and never fail the run, because a shared machine cannot promise them. */
async function speed(): Promise<void> {
  const page = await open(), pane = await id(page), box = await plot(page);
  for (const s of ['ema 50', 'bollinger', 'vwap', 'rsi', 'macd']) { await page.keyboard.press('/'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(40); }
  await page.evaluate((pane) => { const { view } = (globalThis as unknown as G).proof.chartAt(pane); view!.chart.timeScale().setVisibleLogicalRange({ from: view!.bars.length - 1400, to: view!.bars.length }); }, pane);
  await page.mouse.move(box.x + 100, box.y + 200); await page.mouse.down();
  await page.evaluate(() => { const g = globalThis as unknown as { gaps: number[]; on: boolean }; g.gaps = []; g.on = true; let last = performance.now(); const next = (t: number) => { g.gaps.push(t - last); last = t; if (g.on) requestAnimationFrame(next); }; requestAnimationFrame(next); });
  // One move to a frame, as a hand's are. Some engines take a hundred moves before they draw once.
  for (let i = 1; i <= 100; i++) { await page.mouse.move(box.x + 100 + i * 5, box.y + 200); await page.evaluate(() => new Promise(requestAnimationFrame)); }
  const gaps = await page.evaluate(() => { const g = globalThis as unknown as { gaps: number[]; on: boolean }; g.on = false; return g.gaps.slice(3).sort((a, b) => a - b); }), { bars } = await stands(page);
  await page.mouse.up();
  want('thirty sessions of minutes pan with five studies', bars > 10_500, `${bars} bars at ${(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(0)} frames a second, slowest in twenty ${gaps[Math.floor(gaps.length * 0.95)]!.toFixed(0)} ms`);
  await page.context().close();
}

const parts = { lenses, studies, shapes, drawn, orders, signs, phone }, part = ([name, run]: [string, () => Promise<void>]) => run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); });
const only = process.argv[3];
await Promise.all(Object.entries(parts).filter(([n]) => !only || n === only).map(part));
if (!only || only === 'speed') await part(['speed', speed]);
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
