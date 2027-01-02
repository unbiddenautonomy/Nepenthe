/**
 * Looks at the whole market in a real browser: the ten indices, how many companies rise, what moves an index, the market's six signs and
 * the charts of them all. Build first, with the record of earlier days in place. Usage: node proofs/market-test.ts [chromium|firefox|webkit] [folder for pictures]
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

/** A scene holds the same market, with no record of days before it. */
async function scene(): Promise<void> {
  const page = await open('a visitor of a scene');
  await page.keyboard.press('8'); await page.locator('[data-scene=true-or-false] .go').click(); await page.locator('.brief').waitFor(); await page.keyboard.press('Enter'); await page.locator('.brief').waitFor({ state: 'detached', timeout: 60_000 });
  await ask(page, 'BRD'); await page.waitForFunction(() => [...document.querySelectorAll('.crowd .sign b')].every((b) => b.textContent !== '…'), undefined, { timeout: 15_000 }).catch(() => {});
  want('in a scene the signs are read and not ranked', await page.locator('.crowd .sign').count() === 6 && await page.locator('.crowd .among:not(.none)').count() === 1, (await page.locator('.crowd .sign b').allTextContents()).join(', '));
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
  await page.locator('.whole-market [data-pull]').first().tap(); await page.locator('.deck').waitFor();
  want('a company there opens its chart', (await page.locator('.title .name').textContent())!.endsWith('™') && await page.locator('.sheet').count() === 0);
  await page.context().close();
}

const parts: Record<string, () => Promise<void>> = { desk, phone, scene }, only = process.env['ONLY'];
for (const [name, run] of Object.entries(parts)) if (!only || only === name) await run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
