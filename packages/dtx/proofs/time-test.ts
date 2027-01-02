/**
 * Drives the day's timeline in a real browser with the director at the wheel: how it paces the day, skipping, holding a pace, looking
 * back, and the line that calls out what happens. On a laptop and on a phone. Build first.
 * Usage: node proofs/time-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

async function open(name: string, more: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more })).newPage();
  await beenHere(page);
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 8000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await page.goto(`${url}/index.html`);
  return page;
}
const text = async (page: Page, at: string) => (await page.locator(at).first().textContent()) ?? '', seconds = (t: string) => { const [h = 0, m = 0, s = 0] = t.split(':').map(Number); return h * 3600 + m * 60 + s; };
const beat = (page: Page, ms = 250) => page.waitForTimeout(ms), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
/** Waits until something on the page is so, and says whether it came to be. */
const until = (page: Page, is: (arg: string) => boolean, arg = '', ms = 20_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
const speed = async (page: Page, at = '.pace b') => Number((await text(page, at)).replace(/[^\d]/g, '') || 0);

async function laptop(): Promise<void> {
  const page = await open('the desk'), clock = async () => seconds(await text(page, '.clock time')), why = () => text(page, '.callout .why'), line = () => text(page, '.callout [role=status]');
  await page.locator('.frame').first().waitFor();
  await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
  want('the day has its lanes: the sessions, what is due, the pace and the time', await page.locator('.lanes .band').count() >= 3 && await page.locator('.lanes .head').count() === 1 && await page.locator('.lanes .due').count() > 0, `${await page.locator('.lanes .band').count()} sessions`);

  // Whatever is going on at ten, a quiet stretch comes.
  const quick = await until(page, () => document.querySelector('.callout .why')?.textContent?.startsWith('Quick') === true, '', 60_000), fast = await speed(page);
  want('nothing stirs, so the day runs quickly', quick && fast === 120, `${fast}×`);
  await page.keyboard.press('b'); await beat(page);
  want('a ticket in hand slows it', await speed(page) === 3 && (await why()).includes('ticket in hand'), await why());
  await page.keyboard.press('Enter');
  want('and it runs at its true speed while an order fills', await until(page, () => document.querySelector('.pace b')?.textContent === '1×', '', 8000), await why());
  want('the line calls out the fill, by its name', await until(page, () => /^Bought 100 \S+™/.test(document.querySelector('.callout [role=status]')?.textContent ?? '')), await line());
  want('the day’s profit stands beside it, and the trade is on the timeline', (await text(page, '.callout')).includes('Day ') && await page.locator('.lanes .dot[data-side=B]').count() === 1);

  // A held speed, by the key, by the button and on the next visit.
  await page.keyboard.press('>'); await beat(page);
  const locked = await speed(page);
  want('a key holds a speed, and the director stands down', [5, 20].includes(locked) && (await why()).startsWith('Held at') && await page.getByRole('button', { name: 'Let the director set the pace' }).getAttribute('aria-pressed') === 'true', await why());
  await page.reload(); await page.locator('.callout').waitFor(); await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
  want('the next visit holds it too', await speed(page) === locked, `${await speed(page)}×`);
  await page.keyboard.press('a'); await beat(page);
  want('and a key hands it back', !(await why()).startsWith('Held') && await page.getByRole('button', { name: 'Hold this pace' }).getAttribute('aria-pressed') === 'false', await why());

  // Three skips, from a market that stands still, each to something the visitor cares about.
  await page.keyboard.press('Space'); await beat(page);
  // Before the skips, which may run to the end of a quiet day.
  const day = (await page.locator('.ribbon .lanes').boundingBox())!;
  await page.mouse.click(day.x + day.width - 60, day.y + day.height - 24); await beat(page);
  want('what has not happened cannot be looked at', (await text(page, '.said')).includes('has not happened yet') && await page.locator('.callout .back').count() === 0, await text(page, '.said'));
  const stops: string[] = [];
  for (let i = 0; i < 3; i++) {
    const from = await clock();
    await page.keyboard.press('n'); await until(page, (t) => (document.querySelector('.clock time')?.textContent ?? '') !== t, await text(page, '.clock time'));
    const stood = await until(page, () => document.querySelector('.pace b')?.textContent === 'Paused'); await beat(page, 400);
    stops.push(`${stood && await clock() > from ? '' : 'did not stop at '}${await text(page, '.clock time')}`);
  }
  want('a skip runs on to the next event and leaves a stopped market stopped', !stops.join().includes('did not'), stops.join(', '));
  await picture(page, 'skipped');
  want('and the line says what it stopped for, not what it passed', Math.abs(await clock() - seconds(await text(page, '.callout time'))) < 700, `${await text(page, '.callout time')} at ${await text(page, '.clock time')}: ${await line()}`);

  // Looking back, with the market still standing.
  const lanes = page.locator('.ribbon .lanes'), box = (await lanes.boundingBox())!, head = (await page.locator('.lanes .head').first().boundingBox())!, x = box.x + (head.x - box.x) * 0.86;
  await page.mouse.click(x, box.y + box.height - 24); await beat(page, 500);
  const then = await lanes.getAttribute('aria-valuetext') ?? '', at = seconds(then), times = (await page.locator('.body[data-kind=TAPE]:visible time, .body[data-kind=TAPE]:visible .num:first-child').allTextContents()).filter((t) => /^\d\d:\d\d:\d\d$/.test(t));
  await picture(page, 'back');
  want('a press on the day behind looks back at that moment', /^\d\d:\d\d$/.test(then) && at < await clock() && await page.locator('.callout .back').isVisible() && Math.abs((await lanes.boundingBox())!.width - box.width) < 1, `${then}, with the clock at ${await text(page, '.clock time')}`);
  want('the chart goes there', (await text(page, '.body[data-kind=GP] .legend')).includes(` ${then}`), (await text(page, '.body[data-kind=GP] .legend')).slice(0, 40));
  want('and so does the tape', !times.length || times.every((t) => seconds(t) <= at + 60), times.slice(0, 2).join(', '));
  await lanes.focus(); await page.keyboard.press('ArrowLeft'); await beat(page);
  want('an arrow key looks back a minute more', seconds(await lanes.getAttribute('aria-valuetext') ?? '') === at - 60, await lanes.getAttribute('aria-valuetext') ?? '');
  await page.keyboard.press('Escape'); await beat(page);
  want('Escape comes back to now', await page.locator('.callout .back').count() === 0 && (await lanes.getAttribute('aria-valuetext'))!.startsWith('Now'));

  // The line opens the whole day's list.
  await page.locator('.callout .says').click(); await page.locator('.recent').waitFor();
  const told = await page.locator('.recent button').allTextContents();
  await picture(page, 'list');
  want('the line opens a list of all that happened, the latest first', told.length > 3 && told.every((t, i) => !i || t.slice(0, 5) <= told[i - 1]!.slice(0, 5)), told[0]);
  await page.locator('.recent button').nth(2).click(); await beat(page);
  want('and a press on one goes back to it', await page.locator('.recent').count() === 0 && await lanes.getAttribute('aria-valuetext') === told[2]!.slice(0, 5), await lanes.getAttribute('aria-valuetext') ?? '');
  await page.keyboard.press('0'); await beat(page);

  // The page still answers while it skips.
  await page.keyboard.press('n'); const press = Date.now(); await page.keyboard.press('?'); await page.locator('.allkeys').waitFor();
  want('the desk answers while it skips', Date.now() - press < (engine === 'chromium' ? 600 : 3000), `${Date.now() - press} ms`);
  await page.context().close();
}

/** The two short frames that hold less: a narrow laptop and a tablet. */
async function narrow(): Promise<void> {
  for (const [width, height, dark] of [[1100, 700, true], [820, 1180, false], [600, 900, false]] as const) {
    const page = await open(`${width} px`, { viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
    await page.locator('.callout').waitFor(); await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
    await page.keyboard.press('n'); await beat(page, 1500);
    const boxes = await page.evaluate(() => { const r = (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, right: b.right, height: b.height, width: b.width }; }; return { line: r('.callout'), foot: r('.ribbon'), lanes: r('.lanes'), wide: document.documentElement.scrollWidth, tall: document.documentElement.scrollHeight }; });
    await picture(page, `narrow-${width}`);
    want(`the timeline keeps its place at ${width} by ${height}`, boxes.wide <= width && boxes.tall <= height && boxes.foot.bottom <= height + 1 && boxes.foot.right <= width + 1 && boxes.lanes.width > width * 0.5 && boxes.lanes.height >= 34 && boxes.line.height >= 26, `${Math.round(boxes.lanes.width)} by ${Math.round(boxes.lanes.height)} px`);
    await page.context().close();
  }
}

async function phone(): Promise<void> {
  const page = await open('the phone', { viewport: { width: 390, height: 844 }, hasTouch: true }), clock = async () => seconds(await text(page, '.moment time'));
  await page.locator('.phone').waitFor(); await until(page, () => (document.querySelector('.moment time')?.textContent ?? '') >= '10:00');
  const quick = await until(page, () => document.querySelector('.speed')?.textContent === '60×', '', 60_000);
  want('a phone’s quiet stretch runs at sixty', quick, await text(page, '.speed'));
  await page.locator('.squawk').tap(); await page.locator('.day').waitFor(); await beat(page, 400);
  const same = await page.evaluate(async () => { const b = document.querySelector('.day .drive button')!; await new Promise((r) => setTimeout(r, 700)); return b.isConnected; });
  want('its buttons hold still while the clock goes on', same);
  await page.locator('.day').getByRole('button', { name: 'Pause', exact: true }).tap(); await beat(page);
  const from = await clock();
  const still = await text(page, '.moment time'); await page.getByRole('button', { name: 'Next event' }).tap(); await until(page, (t) => (document.querySelector('.moment time')?.textContent ?? '') !== t, still); await until(page, () => document.querySelector('.speed')?.textContent === 'Paused');
  want('its sheet skips to the next event', await clock() > from, await text(page, '.moment time'));
  await page.locator('.squawk').first().tap(); await page.locator('.day').waitFor(); await beat(page, 400);
  const slow = await page.locator('.day').getByRole('radio', { name: 'Director' }).getAttribute('aria-checked');
  want('and says who sets the pace', slow === 'true');
  const lanes = page.locator('.day .lanes'), box = (await lanes.boundingBox())!, overlap = await page.evaluate(() => { const all = [...document.querySelectorAll<HTMLElement>('.day .lanes :is(.half,.head span)')].filter((e) => e.textContent).map((e) => ({ text: e.textContent!, r: e.getBoundingClientRect(), head: e.closest('.head') !== null })).filter((x) => !x.head); return all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom).map((b) => `${a.text} on ${b.text}`)); });
  want('the hours on its timeline stand clear of each other', !overlap.length, overlap.join(', '));
  await picture(page, 'phone-day');
  const head = (await page.locator('.day .lanes .head').first().boundingBox())!;
  await page.touchscreen.tap(box.x + (head.x - box.x) * 0.7, box.y + box.height - 10); await beat(page, 500);
  await page.locator('.day .close').tap(); await page.locator('.day').waitFor({ state: 'detached' }).catch(() => {}); await beat(page);
  await picture(page, 'phone-back');
  const back = page.getByRole('button', { name: /Back to now/ });
  want('a tap on the day behind looks back, and a line says so', await back.isVisible(), await back.textContent().catch(() => '') ?? '');
  await back.tap(); await beat(page);
  want('and one tap comes back', await back.count() === 0);
  await page.context().close();
}

const parts = { laptop, narrow, phone };
await Promise.all(Object.entries(parts).map(([name, run]) => run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); })));
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
