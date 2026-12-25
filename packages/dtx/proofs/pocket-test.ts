/** Drives the phone screens in a real browser at three widths. Build first. Usage: node proofs/pocket-test.ts [chromium|webkit] [folder for pictures] */
import { chromium, webkit, type Page } from 'playwright-core';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`], browser = await (engine === 'webkit' ? webkit : chromium).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text: string) => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}: ${text}`); if (!ok) missed++; };
const tap = (page: Page, where: string, name: string) => page.locator(where, { hasText: name }).first().click();

/** Anything that scrolls sideways, and any control that a thumb could miss. A control's reach counts what its ::after adds. */
const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = [], name = (e: Element) => `${e.className || e.tagName} “${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)}”`;
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide`);
  for (const e of document.querySelectorAll('.phone *')) {
    if (e.closest('svg,.plot .canvas,.under')) continue;
    const box = e.getBoundingClientRect();
    if (box.width && (box.right > innerWidth + 1 || box.left < -1)) out.push(`${name(e)} reaches ${Math.round(box.left)} to ${Math.round(box.right)}`);
    if (e.matches('button,[role=slider]') && box.width && !e.matches(':disabled')) {
      const after = getComputedStyle(e, '::after'), grown = after.position === 'absolute' ? -Math.min(0, parseFloat(after.top) || 0) - Math.min(0, parseFloat(after.bottom) || 0) : 0;
      if (box.height + grown < 43.5 || box.width < 43.5 && !e.matches('[role=slider]')) out.push(`${name(e)} is ${Math.round(box.width)} by ${Math.round(box.height + grown)}`);
    }
  }
  return out;
});

const errors: string[] = [];
for (const [width, height] of [[360, 640], [390, 760], [430, 860]] as const) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await context.newPage(), wrong: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${url}/proofs/pocket.html`);
  await page.waitForSelector('.phone .level');
  const look = async (screen: string) => { await page.waitForTimeout(260); wrong.push(...(await faults(page)).map((f) => `${screen}: ${f}`)); if (pictures) await page.screenshot({ path: `${pictures}/${width}-${screen}.png` }); };
  await look('chart');
  for (const n of ['Depth', 'Ladder', 'News']) { await tap(page, '.pages button', n); await look(n.toLowerCase()); }
  await tap(page, '.pages button', 'Chart');
  for (const [where, screen] of [['.strip', 'evidence'], ['.lenses .more', 'lenses'], ['.squawk', 'assistant'], ['.trade', 'ticket']] as const) { await page.locator(where).click(); await look(screen); if (screen === 'ticket') { await page.locator('.risk').click(); await look('ticket-open'); } await page.locator('.sheet .close').click(); }
  for (const n of ['Markets', 'Positions', 'Play']) { await tap(page, '.tabs button', n); await look(n.toLowerCase()); }
  want(`${width} pixels wide`, !wrong.length, wrong.length ? [...new Set(wrong)].slice(0, 8).join('\n       ') : 'nothing scrolls sideways, and every target is at least 44 pixels');
  await context.close();
}

const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}/proofs/pocket.html`);
await page.waitForSelector('.phone .level');
await page.waitForTimeout(300);
const box = (await page.locator('.plot').boundingBox())!, candles = () => page.screenshot({ clip: { x: 0, y: box.y, width: 390, height: box.height * 0.6 } });
const still = await candles();
await tap(page, '.lenses button', 'Momentum');
await page.mouse.move(5, 5);
await page.waitForTimeout(150);
want('A lens moves no candle', still.equals(await candles()), 'the chart above the lens is the same picture, pixel for pixel');
const drag = async (x: number, y: number, dx: number, dy: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 }); await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(260); };
await drag(200, box.y + box.height - 60, -90, 0);
const lens = await page.locator('.reading i').first().textContent();
want('A swipe across the lens turns it', lens === 'ATR 14', `Momentum to ${lens}`);

await page.locator('.trade').click();
await page.waitForTimeout(300);
const price = () => page.locator('.ticket input').nth(1).inputValue(), before = await price(), tag = (await page.locator('.level[data-kind=draft]').boundingBox())!;
await drag(tag.x + 20, tag.y + tag.height / 2, 0, 24);
const after = await price();
want('The order’s line and the ticket are one', Number(after.replace(',', '')) < Number(before.replace(',', '')), `dragging the line down took the price from ${before} to ${after}`);
const half = (await page.locator('.ticket').boundingBox())!;
want('The ticket leaves the chart in view', half.y / 760 > 0.45, `the ticket starts ${Math.round(half.y / 7.6)}% of the way down`);
const slide = (await page.locator('.slide').boundingBox())!;
await drag(slide.x + 28, slide.y + 28, 120, 0);
want('A short slide sends nothing', await page.locator('.ticket').isVisible(), 'the ticket is still there');
await drag(slide.x + 28, slide.y + 28, slide.width - 50, 0);
const said = await page.locator('.squawk').textContent();
want('A whole slide sends', !(await page.locator('.ticket').isVisible()) && !!said?.includes('waiting in the book'), String(said));
await tap(page, '.tabs button', 'Positions');
await page.locator('.out').first().click();
await page.waitForTimeout(250);
const words = await page.locator('.slide .words').textContent();
want('Exit writes the closing order', words === 'Slide to sell 200', String(words));

await page.setViewportSize({ width: 800, height: 380 });
await page.reload();
await page.waitForSelector('.phone .level');
await page.waitForTimeout(300);
if (pictures) await page.screenshot({ path: `${pictures}/side.png` });
const side = (await page.locator('.plot').boundingBox())!;
want('On its side the phone is all chart', side.height > 230 && !(await page.locator('.tabs').isVisible()), `${Math.round(side.height)} of 380 pixels are chart`);
await page.setViewportSize({ width: 1280, height: 800 });
await page.reload();
await page.waitForSelector('.five .level');
const tops = await page.locator('.five figure').evaluateAll((f) => f.map((e) => Math.round(e.getBoundingClientRect().top)));
want('A laptop shows five side by side', tops.length === 5 && new Set(tops).size === 1, `${tops.length} phones in one row at 1,280 pixels`);
want('Nothing went wrong', !errors.length, errors.join('\n') || 'no errors');
await browser.close();
close();
if (missed) process.exit(1);
