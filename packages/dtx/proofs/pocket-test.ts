/**
 * Drives the phone's desk in a real browser, on the live market: its four screens, a name's pages, the ticket that slides, the day,
 * and a phone on its side. Build first. Usage: node proofs/pocket-test.ts [chromium|webkit] [folder for pictures]
 */
import { chromium, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`], browser = await (engine === 'webkit' ? webkit : chromium).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

async function open(name: string, more: BrowserContextOptions = {}, until = '09:40'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...more }), page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  // One speed, so that the desk stands where the test expects it. The director has a test of its own.
  await page.addInitScript(() => { try { if (!localStorage.getItem('dtx')) localStorage.setItem('dtx', '{"v":1,"pace":5}'); } catch { /* A page with nowhere to keep things. */ } });
  await page.goto(`${url}/index.html`);
  await page.locator('.phone').waitFor();
  await page.waitForFunction((t) => (document.querySelector('.moment time')?.textContent ?? '') >= t, until, { timeout: 30_000 });
  return page;
}
const tab = (page: Page, name: string) => page.locator('.dock button', { hasText: name }).tap(), leaf = (page: Page, name: string) => page.locator('.pages button', { hasText: name }).tap(), rest = (page: Page, ms = 250) => page.waitForTimeout(ms);
const picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
/** A finger that goes from one place to another. */
async function drag(page: Page, x: number, y: number, dx: number, dy: number): Promise<void> { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x + dx * i / 8, y + dy * i / 8); await page.mouse.up(); }

/** Anything that reaches past the edge, is cut short or that a thumb could miss, and any name without its mark. A control's reach counts what its ::after adds. */
const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = [], name = (e: Element) => `${e.className || e.tagName} “${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)}”`;
  if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push(`the page is ${document.documentElement.scrollWidth} by ${document.documentElement.scrollHeight}`);
  for (const e of document.querySelectorAll('.phone *')) {
    if (e.closest('svg,.canvas,[hidden]')) continue;
    const box = e.getBoundingClientRect();
    if (box.width && (box.right > innerWidth + 1 || box.left < -1)) out.push(`${name(e)} reaches ${Math.round(box.left)} to ${Math.round(box.right)}`);
    if (e.matches('button,[role=slider]') && box.width && !e.matches(':disabled')) {
      const after = getComputedStyle(e, '::after'), grown = after.position === 'absolute' ? -Math.min(0, parseFloat(after.top) || 0) - Math.min(0, parseFloat(after.bottom) || 0) : 0;
      if (box.height + grown < 43.5) out.push(`${name(e)} is ${Math.round(box.height + grown)} tall`);
    }
    if (e.matches('.name') && !e.textContent!.endsWith('™')) out.push(`${name(e)} has no mark`);
    if (!e.children.length && e.textContent && box.width && e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).textOverflow !== 'ellipsis' && getComputedStyle(e).display !== 'inline') out.push(`${name(e)} is cut`);
  }
  return out;
});

/** Every screen, page and sheet, at three widths and in two lights. */
async function screens(width: number, height: number, dark: boolean): Promise<void> {
  const page = await open(`${width} px`, { viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' }), bad: string[] = [], look = async (name: string) => { await rest(page); bad.push(...(await faults(page)).map((f) => `${name}: ${f}`)); await picture(page, `${name}-${width}`); };
  for (const p of ['Depth', 'Ladder', 'Options', 'News', 'About', 'Chart']) { await leaf(page, p); await look(p.toLowerCase()); }
  await tab(page, 'Trade'); await look('ticket'); await page.locator('.cost').tap(); await look('ticket, opened'); await page.locator('.ticket').getByRole('radio', { name: 'SL', exact: true }).tap(); await look('ticket, a stop limit');
  await page.locator('.slide button').press('Enter'); await page.locator('.dock').waitFor();
  for (const t of ['Markets', 'Positions', 'Play']) { await tab(page, t); await look(t.toLowerCase()); }
  await tab(page, 'Positions'); await page.locator('.positions .choice button', { hasText: 'Orders' }).tap(); await look('orders');
  await page.locator('.worth').tap(); await look('account'); await page.getByRole('button', { name: /^Contract note/ }).tap(); await look('note'); await page.locator('.close').tap();
  // Something to hold, with a stop and a target over it.
  await tab(page, 'Trade'); await page.locator('.cost').tap(); await page.getByRole('radio', { name: 'Market', exact: true }).tap(); await page.getByRole('button', { name: 'Size by risk' }).tap(); await rest(page); await page.getByRole('button', { name: 'More, target' }).tap(); await look('ticket, with exits');
  await page.locator('.slide button').press('Enter'); await page.locator('.dock').waitFor(); await tab(page, 'Positions'); await page.locator('.positions .choice button', { hasText: 'Held' }).tap(); await page.locator('.out.others').first().waitFor(); await look('held');
  await page.locator('.out.others').first().tap(); await look('holding'); await page.locator('.close').tap(); await tab(page, 'Chart'); await leaf(page, 'Ladder'); await look('ladder, with orders'); await leaf(page, 'Chart');
  await tab(page, 'Markets'); await page.getByRole('button', { name: 'More lists' }).tap(); await look('lists'); await page.locator('.close').tap(); await page.getByRole('button', { name: 'Find a name' }).tap(); await look('finding'); await page.getByRole('button', { name: 'Cancel' }).tap();
  await page.locator('.squawk').tap(); await look('day'); await page.locator('.behind').tap({ position: { x: 20, y: 20 } });
  want(`everything fits a ${width} by ${height} screen, and a thumb, by ${dark ? 'night' : 'day'}`, !bad.length, [...new Set(bad)].slice(0, 5).join(' | '));
  await page.context().close();
}

/** What a visit is made of: find a name, read it, trade it, leave it. */
async function trading(): Promise<void> {
  const page = await open('trading'), chart = page.locator('.title .name');
  await tab(page, 'Markets'); await page.locator('.name-row .spark path').nth(49).waitFor({ state: 'attached' }).catch(() => {});
  const rows = await page.locator('.name-row').count(), lines = await page.locator('.name-row .spark path').count();
  want('Markets lists the fifty, each with its day', rows === 50 && lines === 50, `${rows} rows, ${lines} lines`);
  await page.getByRole('button', { name: 'Find a name' }).tap(); await page.keyboard.type('tata s'); await rest(page);
  want('a name is found by typing', await page.locator('.name-row .name').first().textContent() === 'TATASTEEL™', (await page.locator('.name-row .name').allTextContents()).join(', '));
  await page.getByRole('button', { name: 'Cancel' }).tap();
  await page.getByRole('button', { name: 'More lists' }).tap(); await page.getByRole('menuitemradio', { name: /^Healthcare/ }).tap(); await rest(page);
  want('a list of a sector holds its companies', await page.locator('.name-row').count() === 5 && await page.locator('.which-list').textContent() === 'Healthcare™');
  await page.getByRole('button', { name: 'More lists' }).tap(); await page.getByLabel('A name for a new list').fill('Mine'); await page.keyboard.press('Enter'); await rest(page);
  want('a list of the visitor’s own begins with the name they are on', (await page.locator('.name-row .name').allTextContents()).join() === 'RELIANCE™');
  await page.getByRole('radio', { name: 'All fifty' }).tap(); await rest(page);
  const card = (await page.locator('[data-row=TITAN]').boundingBox().catch(() => null)) ?? (await page.locator('.name-row').nth(4).boundingBox())!, press = (type: string) => page.evaluate(([t, x, y]) => { const el = document.elementFromPoint(x as number, y as number)!; el.dispatchEvent(new PointerEvent(t as string, { bubbles: true, pointerType: 'touch', clientX: x as number, clientY: y as number })); if (t === 'pointerup') (el.closest('button') ?? el as HTMLElement).click(); }, [type, 40, Math.min(card.y, 600) + 20] as const);
  await press('pointerdown'); await rest(page, 700); const shows = await page.locator('.peek .level').count(); await press('pointerup'); await rest(page);
  want('a finger held on a name shows its card, and letting go opens nothing', shows === 3 && await page.locator('.peek').count() === 0 && await page.locator('.markets').isVisible(), `${shows} levels`);
  const canvas = await page.locator('.plot canvas').first().elementHandle();
  await page.locator('[data-row=TITAN]').tap();
  want('a name opens its chart', await chart.textContent() === 'TITAN™' && await page.locator('.plot').isVisible());
  want('and it is the chart that was there before, not a new one', await canvas!.evaluate((c) => c.isConnected));
  await leaf(page, 'About'); await page.locator('.about-page .range').waitFor();
  const y = (await page.locator('.about-page h3').boundingBox())!.y;
  await drag(page, 300, y + 4, -160, 4); await rest(page);
  want('a swipe past the last page stays', await page.locator('.pages [aria-selected=true]').textContent() === 'About');
  await drag(page, 100, y + 4, 180, 6); await rest(page);
  want('a swipe turns the page', await page.locator('.pages [aria-selected=true]').textContent() === 'News');

  await tab(page, 'Trade'); await rest(page);
  await page.getByRole('radio', { name: 'Buy', exact: true }).tap(); await page.locator('.cost').tap(); await page.getByRole('radio', { name: 'Market', exact: true }).tap(); await page.locator('.cost').tap(); await rest(page);
  const slide = (await page.locator('.slide').boundingBox())!;
  await drag(page, slide.x + 28, slide.y + 28, slide.width * 0.5, 0); await rest(page, 400);
  want('a short slide sends nothing', await page.locator('.ticket').isVisible());
  await drag(page, slide.x + 28, slide.y + 28, slide.width - 40, 0); await page.locator('.dock').waitFor(); await rest(page, 800);
  await tab(page, 'Positions'); await page.locator('.out').first().waitFor();
  want('a whole one does, and the shares are held', (await page.locator('.positions .list').textContent())!.startsWith('TITAN™+100 at '), (await page.locator('.positions .list').textContent())!);
  await page.locator('.out').first().tap(); await rest(page);
  want('Exit writes the closing order and leaves it to the visitor', await page.locator('.slide .words').textContent() === 'Slide to sell 100');
  await page.locator('.ticket .close').tap();

  await page.locator('.worth').tap(); await page.getByRole('radio', { name: 'A tap' }).tap(); await page.locator('.close').tap(); await page.locator('.out').first().tap(); await rest(page);
  want('a setting turns the slide into a tap', await page.locator('.slide').count() === 0);
  await page.locator('.sent-by-tap').tap(); await page.locator('.dock').waitFor(); await rest(page, 800);
  want('and the tap sends', (await page.locator('.positions .list').textContent())!.startsWith('Nothing held'));
  await page.locator('.squawk').tap(); await rest(page);
  want('the day tells what was done', /Sold 100 TITAN™ at [\d,.]+\.Bought|Sold 100 TITAN™[^]*Bought 100 TITAN™/.test((await page.locator('.day .recent').textContent())!));
  await page.getByRole('radio', { name: '60×' }).tap(); await rest(page);
  want('the pace is held to sixty', await page.locator('.speed').textContent() === '60×' && await page.locator('.day').getByRole('radio').count() === 5);
  await page.goBack(); await rest(page);
  want('the way back closes the sheet first', await page.locator('.day').count() === 0 && await page.locator('.phone').isVisible());

  const bar = (await page.locator('.pausing').boundingBox())!;
  await page.locator('.pausing').tap(); await rest(page);
  const at = await page.locator('.moment time').textContent(); await rest(page, 1200);
  const strip = await page.evaluate(() => { const all = [...document.querySelectorAll('.moment button>*')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); return all.every((r, i) => !i || r.left >= all[i - 1]!.right); });
  want('and the longer word on the strip lies on nothing', strip);
  want('a tap on the clock stops the market', await page.locator('.speed').textContent() === 'Paused' && await page.locator('.moment time').textContent() === at);
  await drag(page, bar.x + 20, bar.y + 20, 2, 60); await rest(page);
  want('a pull on it brings the day down', await page.locator('.day').isVisible() && await page.locator('.speed').textContent() === 'Paused');
  await page.locator('.close').tap(); await page.locator('.pausing').tap();

  await tab(page, 'Chart'); await leaf(page, 'Depth'); await page.reload(); await page.locator('.deck').waitFor(); await rest(page);
  want('the next visit opens where this one ended', await chart.textContent() === 'TITAN™' && await page.locator('.pages [aria-selected=true]').textContent() === 'Depth');
  await leaf(page, 'Chart'); await page.setViewportSize({ width: 844, height: 390 }); await rest(page, 500);
  const side = (await page.locator('.plot').boundingBox())!;
  await picture(page, 'side');
  want('on its side the phone is all chart', side.height >= 340 && side.width === 844 && !await page.locator('.dock').isVisible() && !(await faults(page)).length, `${Math.round(side.height)} of 390 pixels, ${(await faults(page)).join(' | ')}`);
  await page.setViewportSize({ width: 1280, height: 800 }); await page.locator('.desk .frame').first().waitFor();
  want('and a wide window gets the wide desk, on the same market', await page.locator('.phone').count() === 0 && await page.locator('.frame .about .name').first().textContent() === 'TITAN™');
  await page.context().close();
}

/** A thing under a thumb must be the same thing when the thumb lifts, whatever the market did in between. */
async function steady(): Promise<void> {
  const page = await open('steady'), swapped: string[] = [];
  const watch = async (name: string) => { await rest(page); swapped.push(...(await page.evaluate(() => { const all = [...document.querySelectorAll('.phone :is(button,input,[role=slider])')]; return new Promise<string[]>((done) => { setTimeout(() => { done(all.filter((e) => !e.isConnected).map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 30))); }, 900); }); })).map((t) => `${name}: ${t}`)); };
  await tab(page, 'Trade'); await page.locator('.cost').tap(); await page.getByRole('radio', { name: 'Market', exact: true }).tap(); await page.locator('.slide button').press('Enter'); await page.locator('.dock').waitFor(); await tab(page, 'Positions'); await page.locator('.positions .list .name').first().waitFor(); await rest(page, 900);
  for (const n of ['Orders', 'Trades', 'Held']) { await page.locator('.positions .choice button', { hasText: n }).tap(); await watch(n); }
  for (const n of ['Markets', 'Chart', 'Trade']) { await tab(page, n); await watch(n); if (n === 'Trade') await page.locator('.ticket .close').tap(); }
  await tab(page, 'Trade'); await rest(page); const price = page.locator('.ticket').getByRole('textbox', { name: 'Limit price' }); await price.tap(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('1610.5', { delay: 150 });
  const during = await price.inputValue(); await price.blur(); await rest(page); want('a price typed key by key stays as it is typed', during === '1610.5' && await price.inputValue() === '1,610.50', `${during}, then ${await price.inputValue()}`); await page.locator('.ticket .close').tap();
  await page.locator('.squawk').tap(); await watch('The day');
  want('no button is swapped for another while the market runs', !swapped.length, [...new Set(swapped)].slice(0, 5).join(' | '));
  await page.context().close();
}

const parts: Record<string, () => Promise<void>> = { steady, small: () => screens(360, 740, false), usual: () => screens(390, 844, true), large: () => screens(430, 932, false), trading };
await Promise.all(Object.entries(parts).map(([name, run]) => run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); })));
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
