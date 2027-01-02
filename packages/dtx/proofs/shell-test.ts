/**
 * Drives the desk's frame in a real browser, on the live market: the mark on every name, the panes, the links, the command line
 * and the keys, on a tablet and on laptops. Build first. Usage: node proofs/shell-test.ts [chromium|firefox|webkit]
 */
import { COMPANIES, FIRST_INDEX, SERIES } from '@nepenthe/market-core';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit, type BrowserContextOptions, type Locator, type Page } from 'playwright-core';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const engine = process.argv[2] ?? 'chromium', path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };
const LAPTOP = { width: 1440, height: 900 };

async function open(name: string, more: BrowserContextOptions = {}, at = '/index.html'): Promise<Page> {
  const context = await browser.newContext({ viewport: LAPTOP, ...more }), page = await context.newPage();
  // WebKit's port for test machines draws without a graphics card, a few frames a second when several desks are open.
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 8000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  // Words drawn on a canvas are kept, because no other test can see them.
  await page.addInitScript(() => {
    const drawn = new Set<string>(), fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof fill>) { drawn.add(a[0]); fill.apply(this, a); };
    Object.assign(globalThis, { drawn });
  });
  // One speed, so that the desk stands where the test expects it. The director has a test of its own.
  await beenHere(page, { pace: 5 });
  await page.goto(url + at);
  await page.locator('.frame').first().waitFor();
  return page;
}
const settled = (page: Page) => page.waitForFunction(() => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00', undefined, { timeout: 30_000 });
const frame = (page: Page, kind: string): Locator => page.locator(`.frame[data-kind=${kind}]`), body = (page: Page, kind: string): Locator => page.locator(`.body[data-kind=${kind}]:visible`);
const ask = async (page: Page, words: string, key = 'Enter') => { await page.keyboard.press('/'); await page.keyboard.type(words); await page.keyboard.press(key); };
const boxes = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.frame')].map((f) => `${f.dataset['kind']} ${f.style.cssText}`).sort().join('\n'));

// Every way a visitor can meet a name: a symbol, a company, an index or a sector.
const NAMES = [...COMPANIES.flatMap((c) => [c.id, c.name, c.industry]), ...SERIES.slice(FIRST_INDEX).map((i) => i.name)], escape = (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\&-]/g, '\\$&');
const NAMED = `(?<![\\w&-])(${[...new Set(NAMES)].sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\w&-]|-TM)`;
/** The names on the page that are written wrongly for its feed, wherever they stand: in text, in a label, in the title or on a canvas. */
async function wrong(page: Page, marked: boolean): Promise<string[]> {
  return page.evaluate(([source, marked]) => {
    const texts: string[] = [document.title, ...(globalThis as unknown as { drawn: Set<string> }).drawn], out = new Set<string>();
    // Blocks are read one at a time, so that a name and its mark stay together and neighbours stay apart.
    const read = (el: Element): string => [...el.childNodes].map((n) => (n instanceof Element ? (getComputedStyle(n).display.startsWith('inline') && !n.matches('button,kbd,.num') ? read(n) : (texts.push(read(n)), ' ')) : n.nodeType === 3 ? n.textContent : '')).join('');
    texts.push(read(document.body));
    for (const el of document.querySelectorAll('*')) for (const a of ['title', 'aria-label', 'placeholder', 'alt']) { const v = el.getAttribute(a); if (v) texts.push(v); }
    for (const t of texts) { if (!marked && t.includes('™')) out.add(t.slice(0, 60)); if (marked) for (const m of t.matchAll(new RegExp(source as string, 'g'))) if (t[m.index + m[0].length] !== '™') out.add(`${m[0]} in “${t.slice(Math.max(0, m.index - 20), m.index + 40)}”`); }
    return [...out];
  }, [NAMED, marked] as const);
}

/** Anything cut off or lying over its neighbour in the strip, in a pane's header or in a watchlist row, and any scroll sideways. */
const untidy = (page: Page): Promise<string[]> => page.evaluate(() => {
  const out: string[] = [], shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} px wide on ${innerWidth}`);
  for (const line of document.querySelectorAll('.strip, .frame>header, .watch .row, .index-row, .pull')) {
    if (!shown(line)) continue;
    const parts = [...line.children].filter((c) => shown(c) && !c.matches('.quick')).map((c) => ({ c, r: c.getBoundingClientRect() })), name = `${line.className || line.parentElement!.dataset['kind']} ${line.textContent?.slice(0, 24)}`;
    for (const { c, r } of parts) {
      if (r.right > line.getBoundingClientRect().right + 1) out.push(`${name}: ${c.className || c.tagName} runs out by ${Math.round(r.right - line.getBoundingClientRect().right)} px`);
      for (const o of parts) if (o.c !== c && o.r.left >= r.left && o.r.left < r.right - 1 && Math.min(o.r.bottom, r.bottom) - Math.max(o.r.top, r.top) > 2) out.push(`${name}: ${o.c.className || o.c.tagName} lies on ${c.className || c.tagName}`);
      if (c.matches('.about,[role=gridcell]')) for (const k of c.children) if (shown(k) && k.getBoundingClientRect().right > r.right + 4) out.push(`${name}: ${k.className} is cut off`);
    }
  }
  return [...new Set(out)].slice(0, 6);
});

/** The mark, an order from the command line, and every workspace. */
async function names(): Promise<void> {
  const page = await open('the desk'), bad: string[] = [], look = async (where: string) => { bad.push(...(await wrong(page, true)).map((w) => `${where}: ${w}`)); };
  await settled(page);
  await look('Trade');
  await ask(page, 'B ITC 150');
  want('an order typed on the command line fills the ticket and is not sent', await frame(page, 'TICKET').locator('.name').textContent() === 'ITC™' && await body(page, 'TICKET').locator('.send').textContent() === 'Buy 150 at marketEnter' && await body(page, 'POS').locator('.empty').isVisible());
  await page.keyboard.press('Enter');
  await body(page, 'POS').locator('.oneline').waitFor({ timeout: 8000 }).catch(() => {});
  want('Enter sends it, and it fills', (await body(page, 'POS').locator('.oneline').textContent().catch(() => ''))?.includes('ITC™ +150') === true, await body(page, 'POS').textContent() ?? '');
  await look('an order');
  await page.keyboard.press('/');
  for (const words of ['', 'hdfc', 'bank', 'S INFY 50 @ 1200', 'tata ste 5m', 'nothing at all']) { await page.locator('.command input').fill(words); await look(`the command line on “${words}”`); }
  await page.keyboard.press('Escape');
  const seen: string[] = [];
  for (const key of '23456781') { await page.keyboard.press(key); await page.waitForTimeout(250); seen.push(await page.locator('.rail [aria-current]').textContent() ?? ''); await look(`workspace ${key}`); }
  want('the keys 1 to 8 turn to the eight workspaces', seen.join() === '2Charts,3Options,4Flow,5Markets,6News,7Study,8Play,1Trade', seen.join(', '));
  for (const code of ['HELP', 'GLOB', 'BRD', 'IDX', 'HEAT', 'SECT', 'MOV', 'FLOW', 'DES', 'LAY', 'KEYS', 'FEED', 'ORD', 'TRD', 'FUNDS', 'TAPE', 'Q', 'SCAN', 'ALERT']) { await ask(page, code); await page.waitForTimeout(120); await look(code); await page.keyboard.press('f'); await page.waitForTimeout(60); await look(`${code} as a table`); await page.keyboard.press('f'); }
  await page.keyboard.press('?'); await look('the keys'); await page.keyboard.press('Escape');
  await ask(page, 'NIFTY'); await page.waitForTimeout(200); await look('an index');
  want('every name, company, index and sector wears the mark, on the page and on the canvas', !bad.length, bad.slice(0, 5).join(' | '));
  want('the strip says the market is simulated', await page.locator('.feed').textContent() === 'SIM');
  await page.context().close();
}

/** Moving, sizing, closing and undoing, and what is there on the next visit. */
async function panes(): Promise<void> {
  const page = await open('arranging');
  await settled(page);
  const before = await boxes(page), chart = await page.locator('.plot canvas').first().elementHandle();
  const head = (await frame(page, 'TICKET').locator('header').boundingBox())!, to = (await frame(page, 'GP').boundingBox())!;
  await page.mouse.move(head.x + 200, head.y + 12); await page.mouse.down(); await page.mouse.move(to.x + 120, to.y + 300, { steps: 6 }); await page.mouse.move(to.x + 40, to.y + 300, { steps: 3 });
  // The light glides to where it means.
  await page.waitForTimeout(250);
  const landing = await page.locator('.landing').boundingBox();
  await page.mouse.up(); await page.waitForTimeout(250);
  const now = (await frame(page, 'TICKET').boundingBox())!;
  want('a pane dragged by its header lands where the light showed', !!landing && Math.abs(now.x - landing.x) < 4 && Math.abs(now.width - landing.width) < 8, `${landing && Math.round(landing.x)} and ${Math.round(now.x)} px, ${Math.round(now.width)} px wide`);
  want('the chart it was dragged past is the same chart', await chart!.evaluate((c) => c.isConnected));
  await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(250);
  want('undo puts it back to the pixel', await boxes(page) === before);

  const seam = page.locator('.seam[data-way=row]').first(), at = (await seam.boundingBox())!, wide = (await frame(page, 'WL').boundingBox())!.width;
  await page.mouse.move(at.x + 1, 400); await page.mouse.down(); await page.mouse.move(at.x + 61, 400, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
  want('the gap between two panes moves with the hand', Math.abs((await frame(page, 'WL').boundingBox())!.width - wide - 60) < 2);
  await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(250);
  want('one undo takes back the whole pull', await boxes(page) === before);

  await body(page, 'GP').click({ position: { x: 90, y: 200 } });
  await page.keyboard.press('z'); await page.waitForTimeout(200);
  want('Z gives a pane the whole desk', await page.locator('.frame').count() === 1);
  await page.keyboard.press('z'); await page.waitForTimeout(200);
  want('and Z gives it back', await boxes(page) === before);

  await ask(page, 'TCS 5m', 'Shift+Enter'); await page.waitForTimeout(400);
  want('Shift Enter opens a second chart beside the first', await frame(page, 'GP').count() === 2);
  await page.keyboard.press('Shift+X'); await page.waitForTimeout(200);
  want('Shift X closes it', await frame(page, 'GP').count() === 1);
  await ask(page, 'TAPE'); await page.waitForTimeout(200);
  const tabs = page.locator('.frame .tabs [role=tab]'), many = await tabs.count();
  await page.keyboard.press('`'); await page.waitForTimeout(120);
  want('a function opens as a tab, and a key goes from tab to tab', many === 2 && await body(page, 'TAPE').count() === 0);
  await page.locator('[data-row=BEL]').click(); await page.waitForTimeout(150);
  want('after all that, every pane still follows the name that is picked', new Set(await page.locator('.frame .about .name').allTextContents()).size === 1 && await frame(page, 'GP').locator('.name').textContent() === 'BEL™');
  await page.keyboard.press('Shift+ArrowLeft'); await page.waitForTimeout(100);
  want('Shift and an arrow go to the pane next door', await frame(page, 'WL').getAttribute('data-lit') === '');

  await page.locator('[data-row=TITAN]').click();
  const kept = await boxes(page);
  await page.reload(); await settled(page); await page.waitForTimeout(250);
  want('the desk is as it was left on the next visit', await boxes(page) === kept && await frame(page, 'WL').isVisible() && await page.locator('[data-row=TITAN]').getAttribute('aria-selected') === 'true');
  if (engine === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await ask(page, 'LAY'); await page.getByRole('button', { name: 'Copy a link to this layout' }).click(); await page.waitForTimeout(150);
    const link = await page.evaluate(() => navigator.clipboard.readText()), other = await open('a shared layout', {}, link.slice(url.length));
    await other.waitForTimeout(300);
    want('a link opens the same layout for someone else', (await boxes(other)).split('\n').length === (await boxes(page)).split('\n').length && link.length < 2000, `${link.length} characters`);
    await other.keyboard.press('ControlOrMeta+z'); await other.waitForTimeout(200);
    want('and undo gives them their own back', await other.locator('.tabs').count() === 0);
    await other.context().close();
  }
  await page.context().close();
}

/** The other face, the links, the card behind Alt, moved keys, and how soon a key shows. */
async function reading(): Promise<void> {
  const page = await open('reading', engine === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true } : { acceptDownloads: true });
  await settled(page);
  await body(page, 'GP').click({ position: { x: 90, y: 200 } }); await page.keyboard.press('f');
  const sheet = body(page, 'GP').locator('.sheet'), said = Number((await body(page, 'GP').locator('.facebar span').textContent())!.replaceAll(/\D/g, ''));
  want('a chart turns to its numbers', said > 5000 && await sheet.locator('.row').count() < 80, `${said} rows, ${await sheet.locator('.row').count()} of them drawn`);
  const [file] = await Promise.all([page.waitForEvent('download'), body(page, 'GP').getByRole('button', { name: 'Save a file' }).click()]), saved = readFileSync(await file.path(), 'utf8').split('\n');
  want('and they are saved as a file that says they are simulated', file.suggestedFilename() === 'RELIANCE-1m-TM.csv' && saved[0] === 'Time,Open,High,Low,Close,Volume' && saved.length > 5000 && /^20\d\d-[\d-]+ [\d:]+,\d+\.\d\d,/.test(saved[1]!), `${file.suggestedFilename()}, ${saved[1]}`);
  if (engine === 'chromium') {
    await page.locator('[data-row=TITAN]').click(); await page.keyboard.press('f'); await body(page, 'WL').getByRole('button', { name: 'Copy' }).click(); await page.waitForTimeout(150);
    want('a copied name carries its mark in letters', (await page.evaluate(() => navigator.clipboard.readText())).includes('TITAN-TM\t'));
    await page.keyboard.press('f');
  }
  await body(page, 'GP').getByRole('button', { name: 'Back to the picture' }).click();

  await page.locator('[data-row=TCS] .name').hover(); await page.keyboard.down('Alt'); await page.locator('.peek .depth').waitFor({ timeout: 3000 }).catch(() => {});
  want('Alt over a name shows its card', (await page.locator('.peek').textContent().catch(() => ''))?.startsWith('TCS™') === true && await page.locator('.peek .level').count() === 3 && await page.locator('.peek .sign').count() === 6);
  await page.keyboard.up('Alt');
  want('and lets it go', await page.locator('.peek').count() === 0);

  await page.keyboard.press('2'); await page.locator('.plot .legend').nth(3).waitFor(); await page.waitForTimeout(400);
  const plots = page.locator('.body.chart:visible'), box = (await plots.first().boundingBox())!;
  await page.mouse.move(box.x + 180, box.y + 150); await page.mouse.move(box.x + 200, box.y + 160); await page.waitForTimeout(250);
  want('a crosshair on one chart stands at the same moment on the linked ones', await page.locator('.body.chart:visible .legend b').count() === 4, (await page.locator('.body.chart:visible .legend b').allTextContents()).join(', '));
  await page.locator('[data-row=INFY]:visible').click(); await page.waitForTimeout(300);
  want('a name picked in one pane is picked in all that share its dot', (await page.locator('.frame[data-kind=GP]:visible .name').allTextContents()).join() === 'INFY™,INFY™,INFY™,INFY™');
  await page.keyboard.press('1');

  await body(page, 'GP').click({ position: { x: 90, y: 200 } }); await ask(page, 'KEYS'); await page.getByRole('button', { name: 'Move the key for: Open its depth' }).click(); await page.keyboard.press('j'); await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(80);
  const back = await page.getByRole('button', { name: 'Move the key for: Open its depth' }).textContent();
  await page.keyboard.press('ControlOrMeta+Shift+z'); await page.waitForTimeout(80);
  want('a key can be moved, and undo knows of it', back === 'D' && await page.getByRole('button', { name: 'Move the key for: Open its depth' }).textContent() === 'J');
  await page.locator('.rail button').nth(1).click(); await page.waitForTimeout(150); await page.locator('.rail button').first().click(); await page.waitForTimeout(150);
  await page.keyboard.press('Space'); await page.waitForTimeout(250);
  const paused = await page.locator('.clock time').textContent(); await page.waitForTimeout(500);
  const still = await page.locator('.clock time').textContent(); await page.keyboard.press('.'); await page.waitForTimeout(250);
  want('Space stops the market, and a full stop takes it on by one second', paused === still && await page.locator('.pace b').textContent() === 'Paused' && Number((await page.locator('.clock time').textContent())!.slice(-2)) === (Number(still!.slice(-2)) + 1) % 60);
  await page.keyboard.press('Space');

  await page.context().close();
}

/** How soon a key shows. It is measured alone, once the other parts have let go of the machine. */
async function speed(): Promise<void> {
  const page = await open('speed');
  await settled(page);
  // From the press to the next frame that has been drawn, with the market running.
  await page.evaluate(() => { const took: number[] = []; Object.assign(globalThis, { took }); addEventListener('keydown', (e) => { requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { took.push(performance.now() - e.timeStamp); }; c.port2.postMessage(0); }); }, true); });
  await page.locator('[data-row=INFY]:visible').click();
  for (let i = 0; i < 8; i++) for (const key of ['ArrowDown', 'f', 'f', 'z', 'z']) { await page.keyboard.press(key); await page.waitForTimeout(60); }
  // The last few may still be on their way to the screen.
  await page.waitForFunction(() => (globalThis as unknown as { took: number[] }).took.length >= 40, null, { timeout: 5000 }).catch(() => {});
  const at = (all: number[], share: number) => all.sort((a, b) => a - b)[Math.floor(all.length * share)]!, took = await page.evaluate(() => (globalThis as unknown as { took: number[] }).took);
  // The desk's own part of that: what it does with the key, and laying the page out again. Drawing is the machine's part. The budget is for a mid laptop, and a shared test machine is allowed twice as long.
  const work = await page.evaluate(async () => { const work: number[] = []; for (let i = 0; i < 8; i++) for (const key of ['ArrowDown', 'f', 'f', 'z', 'z']) { const from = performance.now(); (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); document.body.getBoundingClientRect(); work.push(performance.now() - from); await new Promise((done) => setTimeout(done, 60)); } return work; });
  want('the desk’s own work on a key is inside its budget', at(work, 0.9) < 100, `9 in 10 within ${at(work, 0.9).toFixed(0)} ms, half within ${at(work, 0.5).toFixed(0)} ms, against a budget of 50 on a laptop`);
  // A shared test machine draws without a graphics card, and one slow stretch of it is not the desk's, so half the keys must show within twice the budget. WebKit's own port for such machines takes a tenth of a second to draw anything, so there it is printed and not judged.
  want('a key shows on the next frames', took.length >= 40 && (engine === 'webkit' || at(took, 0.5) < 100), `9 in 10 within ${at(took, 0.9).toFixed(0)} ms, half within ${at(took, 0.5).toFixed(0)} ms, against a budget of 50 on a laptop`);
  await page.context().close();
}

/** Five sizes of screen in two lights, a finger, and another feed. A phone has a desk and a test of its own. */
async function sizes(): Promise<void> {
  for (const [width, height, density, dark, touch] of [[600, 900, 'comfortable', true, true], [820, 1180, 'compact', false, true], [1100, 700, 'comfortable', true, false], [1280, 800, 'pro', false, false], [1920, 1080, 'compact', true, false]] as const) {
    const page = await open(`${width} px`, { viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', ...(touch ? { hasTouch: true } : {}) }), bad: string[] = [];
    if (density !== 'comfortable') { await page.locator('.rail .last').click(); await page.getByRole('radio', { name: density === 'pro' ? 'Pro' : 'Compact' }).click(); await page.keyboard.press('Escape'); }
    await page.locator('.live[class*="-"]').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(150); bad.push(...await untidy(page));
    for (const at of [1, 3, 4, 0]) { await page.locator('.rail button').nth(at).click(); await page.waitForTimeout(350); bad.push(...(await untidy(page)).map((b) => `workspace ${at + 1}, ${b}`)); }
    want(`nothing is cut off or lies on its neighbour at ${width} by ${height}, ${density}, ${dark ? 'night' : 'day'}`, !bad.length && await page.locator('html').getAttribute('data-theme') === (dark ? 'dark' : 'light'), [...new Set(bad)].slice(0, 4).join(' | '));
    const frames = await page.locator('.frame').count();
    if (width < 1100) want('a tablet shows the chart and one side column', frames === 2 && await frame(page, 'GP').isVisible());
    if (width < 1100) { const cut: string[] = []; for (let n = 8; n; n--) { await page.keyboard.press(`${n}`); await page.waitForTimeout(150); cut.push(...await page.locator('.tabs:visible').evaluateAll((all, at) => all.filter((t) => t.scrollWidth > t.clientWidth + 1 || t.parentElement!.scrollHeight > t.parentElement!.clientHeight + 1).map((t) => `${at}: ${t.textContent}`), n)); } want('and every tab of every workspace is in view there', !cut.length, cut.join(', ')); }
    await page.context().close();
  }
  const page = await open('another feed', {}, '/proofs/unmarked.html'), bad: string[] = [];
  await page.locator('.plot .legend').first().waitFor();
  bad.push(...await wrong(page, false));
  for (const code of ['HELP', 'FEED', 'Q']) { await ask(page, code); await page.waitForTimeout(100); bad.push(...await wrong(page, false)); }
  await page.locator('[data-row=TCS] .name').hover(); await page.keyboard.down('Alt'); await page.waitForTimeout(200); bad.push(...await wrong(page, false)); await page.keyboard.up('Alt');
  want('on a feed that is not simulated no name wears it', !bad.length && await page.locator('.feed').textContent() === 'LIVE' && await page.locator('.pace').count() === 0, bad.slice(0, 5).join(' | '));
  await page.context().close();
}

/** The list with its orders and its depth, a price that is tapped, the three bars, and the tape when time runs too fast for it. */
async function flow(): Promise<void> {
  const page = await open('the flow'), list = body(page, 'WL'), names = () => list.locator('.row .name').allTextContents(), plain = (t: string) => t.replace('™', '');
  await settled(page);
  const all = await names(), moves = async () => (await list.locator('.row [role=gridcell]:nth-child(4)').allTextContents()).map((t) => Number(t.replace('−', '-').replace(/[^\d.-]/g, '')));
  // The order holds while prices move on, so the market is stopped and the order must be exact.
  await page.keyboard.press('Space'); await page.waitForTimeout(400);
  await list.getByRole('button', { name: 'Change' }).click(); await page.waitForTimeout(100);
  const sorted = await moves(), said = await list.locator('[aria-sort=descending]').textContent();
  await list.getByRole('button', { name: 'Name' }).click(); await page.waitForTimeout(100);
  const byName = await names();
  await list.getByRole('button', { name: 'Name' }).click(); await list.getByRole('button', { name: 'Name' }).click(); await page.waitForTimeout(100);
  want('a header puts the list in order, and a third press gives the order back', all.length === 50 && sorted.every((m, i) => !i || m <= sorted[i - 1]!) && said === 'Change' && byName.map(plain).join() === byName.map(plain).sort((a, b) => a.localeCompare(b)).join() && (await names()).join() === all.join(), `${sorted.slice(0, 5).join(', ')}; ${sorted.filter((m, i) => i && m > sorted[i - 1]!).length} out of place, ${said}, ${byName.slice(0, 4).join(' ')}, ${(await names()).slice(0, 4).join(' ')}`);
  const choose = async (name: string | RegExp) => { await frame(page, 'WL').locator('.which').click(); await page.getByRole('menuitemradio', { name }).click(); await page.waitForTimeout(100); };
  await choose(/^Metals/); const metals = await names(); await choose('Indices'); const indices = await names();
  want('the list turns to a sector or to the indices', metals.length === 4 && metals.includes('TATASTEEL™') && indices[0] === 'NIFTY 50™', `${metals.join(', ')}; ${indices.length} indices`);
  await choose('All fifty'); await list.locator('[data-row=INFY]').click();
  const stopped = await page.locator('.clock time').textContent(); await page.keyboard.press('Space');
  await page.waitForFunction((t) => document.querySelector('.clock time')?.textContent !== t, stopped);
  await frame(page, 'WL').locator('.which').click(); await page.getByLabel('A name for a new list').fill('My few'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const made = await names(); await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(100);
  want('a list of one’s own begins with the name that is picked, and undo takes it back', made.join() === 'INFY™' && (await names()).length === 0, made.join());
  await page.keyboard.press('ControlOrMeta+Shift+z'); await page.reload(); await settled(page);
  want('and it is there on the next visit', (await names()).join() === 'INFY™' && await frame(page, 'WL').locator('.which').textContent() === 'My few');
  await choose('All fifty');

  await list.locator('[data-row=ITC]').click(); await page.keyboard.press('ArrowRight'); await list.locator('.inrow .level').nth(4).waitFor();
  const best = list.locator('.inrow .level').first().getByRole('button').first(), at = (await best.getAttribute('aria-label')) ?? '';
  want('the right arrow opens the depth inside the row', await list.locator('.inrow .level').count() === 5, at);
  await best.click(); await page.waitForTimeout(150);
  want('a price that is tapped is written on the ticket as a limit, and not sent', /^(Buy|Sell) \d+ at \d/.test(await body(page, 'TICKET').locator('.send').textContent() ?? '') && await body(page, 'POS').locator('.empty').isVisible(), await body(page, 'TICKET').locator('.send').textContent() ?? '');
  await list.locator('.scroll').focus(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
  want('and the left arrow folds it away', await list.locator('.inrow').count() === 0);

  await page.keyboard.press('4'); await body(page, 'Q').locator('.lean').nth(2).waitFor(); await page.waitForTimeout(1500);
  const bars = await body(page, 'Q').locator('.lean').count(), words = await body(page, 'Q').locator('.pressure p').first().textContent() ?? '';
  want('three bars say who is pushing, and a line puts it in words', bars === 3 && words.length > 20, words);
  want('under ten times the tape is read trade by trade', await body(page, 'TAPE').locator('.prints .row, .print').count() > 5);
  await page.keyboard.press('>'); await page.keyboard.press('>'); await page.waitForTimeout(1500);
  const speed = await page.locator('.pace b').textContent(), slow = page.getByRole('button', { name: 'Slow to 5×' });
  want('above it the tape becomes a summary, and the ten-second bars are greyed', await body(page, 'TAPE').locator('.summary').isVisible() && await slow.first().isVisible(), speed ?? '');
  await slow.first().click(); await body(page, 'TAPE').locator('.summary').waitFor({ state: 'detached' }).catch(() => {});
  want('and one press goes back to a readable pace', await page.locator('.pace b').textContent() === '5×' && await body(page, 'TAPE').locator('.summary').count() === 0, await page.locator('.pace b').textContent() ?? '');
  await page.context().close();
}

const parts = { names, panes, reading, flow, sizes }, part = ([name, run]: [string, () => Promise<void>]) => run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); });
const only = process.env['ONLY'];
await Promise.all(Object.entries(parts).filter(([name]) => !only || only === name).map(part));
if (!only || only === 'speed') await part(['speed', speed]);
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
