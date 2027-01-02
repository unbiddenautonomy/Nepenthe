/**
 * Looks at the whole market in a real browser: the ten indices, how many companies rise, what moves an index, the market's six signs, the
 * charts of them all, the map, the movers, the sectors, the evening's flows and a company's own page. Build first, with the record of earlier days in place. Usage: node proofs/market-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`], browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };
const TIME = '10:00:00', numberIn = (s: string | null | undefined): number => Number((s ?? '').replaceAll(',', '').replace('−', '-').replace(/[^\d.-]/g, ''));

async function open(name: string, more: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more })).newPage();
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 10_000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await beenHere(page, { pace: 60 });
  await page.goto(`${url}/index.html`);
  await page.waitForFunction((t) => (document.querySelector('.clock time,.moment time')?.textContent ?? '') >= t, TIME.slice(0, more.hasTouch ? 5 : 8), { timeout: 60_000 });
  return page;
}
const ask = async (page: Page, words: string) => { await page.keyboard.press('/'); await page.keyboard.type(words); await page.keyboard.press('Enter'); };
const body = (page: Page, kind: string) => page.locator(`.body[data-kind=${kind}]:visible`), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
/** The market stands still, so that two numbers on the page are of one moment. */
const hold = async (page: Page) => { await page.keyboard.press('Space'); await page.waitForTimeout(400); };
/** Bars that the chart holds, as its other face counts them. */
async function rowsOf(page: Page): Promise<{ many: number; first: string }> {
  await body(page, 'GP').click({ position: { x: 120, y: 150 } }); await page.keyboard.press('f');
  const many = numberIn(await body(page, 'GP').locator('.facebar span').textContent()), first = await body(page, 'GP').locator('.sheet .row').nth(1).textContent() ?? '';
  await page.keyboard.press('f');
  return { many, first };
}

async function desk(): Promise<void> {
  const page = await open('the desk');
  want('INDIA VIX stands on the strip beside two indices', (await page.locator('.indices .name').allTextContents()).join() === 'NIFTY 50™,NIFTY BANK™,INDIA VIX™');
  await page.keyboard.press('5'); await page.locator('.pull').first().waitFor(); await page.locator('.rise .of-up').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.market-signs .among:not(.none)').length === 5, undefined, { timeout: 15_000 }).catch(() => {});
  want('the market’s six signs are read, and five of them are ranked', await page.locator('.market-signs .sign').count() === 6 && await page.locator('.market-signs .among:not(.none)').count() === 5, (await page.locator('.market-signs .sign').allTextContents()).join(', '));
  await hold(page);
  await picture(page, 'markets');
  const change = numberIn(await page.locator('.pulls h4 .change').textContent()), parts = (await page.locator('.pulls li .num').allTextContents()).map(numberIn), sum = parts.reduce((a, x) => a + x, 0), level = numberIn(await page.locator('[data-index=NIFTY] .tally>.num').first().textContent()), share = numberIn(await page.locator('[data-index=NIFTY] .change').textContent());
  want('what the companies did adds up to what the index did', Math.abs(sum - change) < 0.1 * parts.length && Math.abs(change / (level - change) * 100 - share) < 0.02, `${parts.length} rows come to ${sum.toFixed(1)}, and the index moved ${change}, which is ${share}%`);
  const up = numberIn((await page.locator('.market-signs .sign b').first().textContent())!.split(' of ')[0]), drawn = numberIn(await page.locator('.risers figcaption b').first().textContent());
  want('the sign and the line count the same companies', up === drawn && up >= 0 && up <= 50, `${up} and ${drawn}`);
  const rise = (await page.locator('.rise').boundingBox())!;
  await page.mouse.move(rise.x + 24, rise.y + 80); await page.waitForTimeout(100);
  want('a pointer on the line reads that minute', /^09:\d\d$/.test(await page.locator('.rise .at').textContent() ?? '') && await page.locator('.rise circle').count() === 2, await page.locator('.rise').getAttribute('aria-valuetext') ?? '');
  await page.locator('.market-signs').first().click(); await page.locator('.panel.vital .signlist').waitFor();
  want('a press on the signs says them in full, each against earlier days', await page.locator('.panel.vital dt').count() === 6 && /on \d+% of the last \d\d days at 10:\d\d|on (every one|none) of the last/.test(await page.locator('.panel.vital').textContent() ?? ''));
  await picture(page, 'signs'); await page.keyboard.press('Escape');

  want('the ten are listed, each with how many of its companies are up', await page.locator('.index-row').count() === 10 && (await page.locator('.index-row small').allTextContents()).filter((t) => /^\d+ of \d+ up$/.test(t)).length === 9);
  await page.locator('[data-index=BANKNIFTY]').click(); await page.waitForTimeout(600);
  want('an index that is picked is on the chart, and its companies beside it', await page.locator('.frame[data-kind=GP]:visible .name').first().textContent() === 'NIFTY BANK™' && await page.locator('.pulls li').count() === 5 && await page.locator('[data-index=BANKNIFTY]').getAttribute('aria-pressed') === 'true');
  await hold(page);
  const charts: string[] = [];
  for (const id of await page.locator('.index-row').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset['index']!))) { await page.locator(`[data-index=${id}]`).click(); await body(page, 'GP').locator('.ohlc').waitFor(); await page.waitForTimeout(300); const { many } = await rowsOf(page); if (many < 11_000) charts.push(`${id} has ${many}`); }
  want('each of the ten has a chart that reaches back thirty sessions', !charts.length, charts.join(', '));
  want('a gauge that nobody trades shows no volume', await page.locator('[data-index=INDIAVIX]').getAttribute('aria-pressed') === 'true' && !(await body(page, 'GP').textContent())!.includes('Volume') && /C[\d.]+ ?[+−\d]/.test(await body(page, 'GP').locator('.ohlc').textContent() ?? '') && !/V\d/.test(await body(page, 'GP').locator('.ohlc').textContent() ?? ''));
  await ask(page, 'NIFTY 1d'); await page.waitForTimeout(900);
  const days = await rowsOf(page);
  want('and so have its days', days.many > 480, `${days.many} days, the first is ${days.first.slice(0, 11)}`);
  await picture(page, 'index-days');
  await ask(page, 'NIFTY 1m'); await page.keyboard.press('1'); await page.waitForTimeout(500);
  await page.locator('.indices .name').nth(1).hover(); await page.keyboard.down('Alt'); await page.locator('.peek .pull').first().waitFor();
  want('Alt over an index shows who moves it', await page.locator('.peek .pull').count() === 5 && await page.locator('.peek button').count() === 0); await page.keyboard.up('Alt');
  await ask(page, 'Q NIFTY'); await page.locator('.body[data-kind=Q]:visible .pull').first().waitFor();
  want('the quote of an index says what it is made of, and has no book', await body(page, 'Q').locator('.depth').count() === 0 && (await body(page, 'Q').textContent())!.includes('made from its members'));
  await page.context().close();
}

/** Every company side by side: the map, the movers, the sectors, the evening's flows, and a company's own page. */
async function panes(): Promise<void> {
  const page = await open('the market’s panes'), map = body(page, 'HEAT'), movers = body(page, 'MOV'), tab = (name: string) => page.locator('.tabs:visible button', { hasText: name }).click(), lens = (name: string) => page.locator('.heat-tools:visible').getByRole('radio', { name, exact: true }).click(), list = (name: string) => movers.getByRole('radio', { name, exact: true }).click();
  await page.keyboard.press('5'); await map.locator('.parcel').nth(49).waitFor(); await hold(page);
  const tiles = await map.locator('.parcel').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { id: (e as HTMLElement).dataset['tile']!, x: r.x, y: r.y, w: r.width, h: r.height, much: Number(getComputedStyle(e).getPropertyValue('--much')), says: e.getAttribute('aria-label')!, cut: [...e.querySelectorAll('.num')].some((n) => n.getBoundingClientRect().width > r.width) }; }));
  const over = tiles.flatMap((a, i) => tiles.slice(i + 1).filter((b) => a.x + a.w > b.x + 1 && b.x + b.w > a.x + 1 && a.y + a.h > b.y + 1 && b.y + b.h > a.y + 1).map((b) => `${a.id} on ${b.id}`)), size = (id: string) => { const t = tiles.find((x) => x.id === id)!; return t.w * t.h; };
  want('the map holds all fifty, the heavier the larger, and none lies on another', tiles.length === 50 && !over.length && size('HDFCBANK') > size('SBIN') && size('SBIN') > size('TECHM'), over.join(', '));
  want('a figure that does not fit its tile is left out', tiles.every((t) => !t.cut), tiles.filter((t) => t.cut).map((t) => t.id).join(', '));
  const changeOf = (t: { says: string }) => numberIn(t.says.split(', ')[1]), ranked = tiles.toSorted((a, b) => Math.abs(changeOf(a)) - Math.abs(changeOf(b)));
  want('a larger move is a stronger colour', ranked.every((t, i) => !i || t.much >= ranked[i - 1]!.much - 0.01) && ranked.at(-1)!.much > ranked[0]!.much, `${ranked[0]!.says} at ${ranked[0]!.much}, and ${ranked.at(-1)!.says} at ${ranked.at(-1)!.much}`);
  const gainer = movers.locator('.mover').first(), best = tiles.reduce((a, t) => (changeOf(t) > changeOf(a) ? t : a));
  want('the first of the gainers is the one that the map shows up most', await gainer.getAttribute('data-mover') === best.id, `${await gainer.getAttribute('data-mover')} and ${best.says}`);
  await picture(page, 'map');
  await map.locator('[data-tile=TITAN]').click(); await page.waitForTimeout(500);
  want('a press on a tile turns the chart to it, and the line below the map', await page.locator('.frame[data-kind=GP]:visible .name').first().textContent() === 'TITAN™' && (await map.locator('.told .name').textContent()) === 'TITAN™' && await map.locator('[data-tile=TITAN]').getAttribute('aria-selected') === 'true');
  const before = await map.locator('.told .name').textContent(); await map.locator('.map').focus(); await page.keyboard.press('ArrowLeft'); const beside = await map.locator('.told .name').textContent(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  want('the arrow keys walk the map, and Enter turns the chart', beside !== before && await page.locator('.frame[data-kind=GP]:visible .name').first().textContent() === beside, `${before} to ${beside}`);
  for (const name of ['Week', 'Month', 'Busy', 'Traded', 'News']) { await lens(name); await page.waitForTimeout(60); const seen = new Set(await map.locator('.parcel').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')!.split(', ')[1]))); want(`the ${name} lens says something else of them`, name === 'News' ? seen.size > 1 : seen.size > 10, [...seen].slice(0, 4).join(', ')); }
  await lens('Busy'); await map.locator('[data-tile=RELIANCE]').click(); await page.waitForTimeout(300);
  const busy = numberIn((await map.locator('[data-tile=RELIANCE]').getAttribute('aria-label'))!.split(', ')[1]); await page.keyboard.press('1'); const act = body(page, 'GP').locator('.sign', { hasText: 'Activity' }).locator('b'); await act.waitFor(); await page.waitForTimeout(700); const sign = numberIn((await act.textContent())!.split('×')[0]); await page.keyboard.press('5');
  want('the map and the sign over the chart count usual trade the same way', Math.abs(busy - sign) < 0.25, `${busy} and ${sign}`);

  const order = async (name: string) => { await list(name); await page.waitForTimeout(80); return (await movers.locator('.mover').evaluateAll((all) => all.map((e) => e.textContent!))); };
  const falls = (await movers.locator('.mover .change').allTextContents(), await list('Losers'), await page.waitForTimeout(80), (await movers.locator('.mover .change').allTextContents()).map(numberIn));
  want('the losers go from the largest fall', falls.length > 5 && falls.every((n, i) => n < 0 && (!i || n >= falls[i - 1]!)), falls.slice(0, 4).join(', '));
  for (const name of ['Most traded', 'Busy', 'Breakouts', 'At the edge']) { const all = await order(name); want(`${name} lists names, or says that there are none`, all.length > 0 || await movers.locator('.empty').isVisible(), all[0] ?? await movers.locator('.empty').textContent() ?? ''); }
  const wide = await movers.locator('.mover').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  want('no row of movers is wider than its pane', wide === 0);

  await tab('Sectors'); const sect = body(page, 'SECT'); await sect.locator('.sector-row').nth(7).waitFor(); await sect.locator('.round circle').nth(7).waitFor();
  want('the eight sectors stand beside each other, and on the chart of who leads', await sect.locator('.sector-row').count() === 8 && await sect.locator('.sector-name').count() === 8 && (await sect.locator('.sector-row').allTextContents()).every((t) => (t.match(/%/g) ?? []).length === 3));
  const bank = [numberIn(await page.locator('[data-index=BANKNIFTY] .change').textContent()), numberIn(await sect.locator('[data-sector-row=BANKNIFTY] .change').first().textContent())];
  want('a sector moved as much here as in the list of indices', bank[0] === bank[1], bank.join(' and ')); await picture(page, 'sectors');
  await sect.locator('[data-sector-row=NIFTYIT]').click(); await page.waitForTimeout(400); want('a press on a sector turns the chart to it', await page.locator('.frame[data-kind=GP]:visible .name').first().textContent() === 'NIFTY IT™');

  await tab('Flows'); const flow = body(page, 'FLOW'); await flow.locator('.bars rect').nth(39).waitFor();
  const at = async () => await flow.locator('.flow-bars figcaption').textContent(), latest = await at(); await flow.locator('.bars').focus(); await page.keyboard.press('ArrowLeft');
  want('twenty evenings of what institutions did, each read by key or pointer', await flow.locator('.bars rect').count() === 40 && await at() !== latest, `${latest}, then ${await at()}`);
  want('and the names that were taken home most', (await flow.locator('.home').allTextContents()).length === 5 && (await flow.locator('.home').allTextContents()).every((t) => /\d%$/.test(t)), (await flow.locator('.home').allTextContents()).join(', ')); await picture(page, 'flows');

  for (const [name, needs] of [['HDFCBANK', /A year’s low.*Part of the index.*Results.*It is part of.*In the same trade/], ['NIFTY', /A year’s low.*Previous close/], ['INDIAVIX', /Expected moves.*A year’s low/]] as const) {
    await ask(page, `DES ${name}`); const page2 = body(page, 'DES'); await page2.locator('.ranged').waitFor(); await page.waitForTimeout(200);
    const text = (await page2.textContent())!; want(`the page of ${name} says what it is and where it stands`, needs.test(text) && !text.includes('undefined') && !text.includes('NaN'), text.slice(0, 90)); await picture(page, `company-${name}`);
  }
  await page.context().close();
}

/** A scene holds the same market, with no record of days before it. */
async function scene(): Promise<void> {
  const page = await open('a visitor of a scene');
  await page.keyboard.press('8'); await page.locator('[data-scene=true-or-false] .go').click(); await page.locator('.brief').waitFor(); await page.keyboard.press('Enter'); await page.locator('.brief').waitFor({ state: 'detached', timeout: 60_000 });
  await ask(page, 'BRD'); await page.waitForFunction(() => [...document.querySelectorAll('.crowd .sign b')].every((b) => b.textContent !== '…'), undefined, { timeout: 15_000 }).catch(() => {});
  want('in a scene the signs are read and not ranked', await page.locator('.crowd .sign').count() === 6 && await page.locator('.crowd .among:not(.none)').count() === 1, (await page.locator('.crowd .sign b').allTextContents()).join(', '));
  await ask(page, 'FLOW'); await body(page, 'FLOW').locator('.empty,.bars').first().waitFor(); await ask(page, 'HEAT'); await body(page, 'HEAT').locator('.parcel').first().waitFor();
  want('the map shows the names that trade there', await body(page, 'HEAT').locator('.parcel').count() > 0, `${await body(page, 'HEAT').locator('.parcel').count()} tiles, and the flows say: ${(await body(page, 'FLOW').textContent().catch(() => ''))?.slice(0, 80)}`);
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await open('the phone', { viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.locator('.dock button', { hasText: 'Markets' }).tap(); await page.locator('.market-signs .among:not(.none)').nth(4).waitFor({ state: 'attached' });
  want('six signs stand over the names', await page.locator('.market-signs .sign').count() === 6 && (await page.locator('.market-signs').boundingBox())!.height < 130);
  await picture(page, 'phone-markets');
  await page.locator('.market-signs').tap(); await page.locator('.whole-market .pull').nth(10).waitFor(); await page.locator('.whole-market .rise .of-up').waitFor(); await page.locator('.whole-market .signlist dt').nth(5).waitFor();
  want('and open into the whole of it', await page.locator('.whole-market .signlist dt').count() === 6 && await page.locator('.whole-market .rise svg').isVisible());
  await picture(page, 'phone-whole');
  const turn = (name: string) => page.locator('.views').getByRole('radio', { name, exact: true }).tap(), fits = async () => await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await page.locator('.whole-market').evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
  await turn('Map'); await page.locator('.whole-market .parcel').nth(49).waitFor(); await page.locator('.whole-market [data-tile=TITAN]').tap(); await page.waitForTimeout(200);
  want('a tap on the map says what the tile is, and a button opens it', await page.locator('.whole-market .told .name').textContent() === 'TITAN™' && await page.locator('.opens').isVisible() && (await page.locator('.opens').boundingBox())!.height >= 44 && await fits()); await picture(page, 'phone-map');
  await turn('Sectors'); await page.locator('.whole-market .sector-row').nth(7).waitFor(); await page.locator('.whole-market .round circle').nth(7).waitFor(); want('the sectors fit its width', await fits() && (await page.locator('.whole-market .sector-row').first().boundingBox())!.height >= 44); await picture(page, 'phone-sectors');
  await turn('Flows'); await page.locator('.whole-market .bars rect').nth(39).waitFor(); want('and so do the evening’s flows', await fits()); await picture(page, 'phone-flows');
  await turn('Map'); await page.locator('.opens').tap(); await page.locator('.deck').waitFor(); const opened = await page.locator('.title .name').textContent();
  want('the button opens the chart of it', await page.locator('.sheet').count() === 0, opened ?? ''); await page.getByRole('tab', { name: 'About' }).or(page.getByRole('button', { name: 'About' })).first().tap(); await page.locator('.about-page .ranged').waitFor(); await page.locator('.about-page .signlist dt').nth(5).waitFor();
  want('what a company is, its range and its signs are one page', await page.locator('.about-page').evaluate((e) => e.scrollWidth <= e.clientWidth + 1) && (await page.locator('.about-page').textContent())!.includes('Part of the index')); await picture(page, 'phone-about');
  await page.locator('.dock button', { hasText: 'Markets' }).tap(); await page.locator('.market-signs').tap(); await turn('Signs'); await page.locator('.whole-market .pull').nth(10).waitFor();
  await page.locator('.whole-market [data-pull]').first().tap(); await page.locator('.deck').waitFor();
  want('a company there opens its chart', (await page.locator('.title .name').textContent())!.endsWith('™') && await page.locator('.sheet').count() === 0);
  await page.context().close();
}

const parts: Record<string, () => Promise<void>> = { desk, panes, phone, scene }, only = process.env['ONLY'];
for (const [name, run] of Object.entries(parts)) if (!only || only === name) await run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
