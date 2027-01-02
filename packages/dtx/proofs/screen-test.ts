/**
 * Asks the whole market questions in a real browser, and waits to be told: the ready scans, one that a visitor makes, a list that follows a scan,
 * and alerts on a price, a reading, the wire and a scan, on a laptop and on a phone. Build first. Usage: node proofs/screen-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`], browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };
const numberIn = (s: string | null | undefined): number => Number((s ?? '').replaceAll(',', '').replace('−', '-').replace(/[^\d.-]/g, ''));
const SLOW = engine === 'webkit' ? 25_000 : 12_000;

async function open(name: string, more: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more })).newPage();
  page.setDefaultTimeout(SLOW);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await beenHere(page, { pace: 60 });
  await page.goto(`${url}/index.html`); await past(page, '10:00');
  return page;
}
const past = (page: Page, t: string) => page.waitForFunction((t) => (document.querySelector('.clock time,.moment time')?.textContent ?? '') >= t, t, { timeout: 60_000 });
const ask = async (page: Page, words: string) => { await page.keyboard.press('/'); await page.keyboard.type(words); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
const body = (page: Page, kind: string) => page.locator(`.body[data-kind=${kind}]:visible`), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
/** Looks again until it is so, for as long as a press may take on a slow machine. */
const comes = async (page: Page, so: () => Promise<boolean>, within = SLOW): Promise<boolean> => { for (const end = Date.now() + within; Date.now() < end; await page.waitForTimeout(100)) if (await so().catch(() => false)) return true; return false; };
const lastOf = async (page: Page) => numberIn(await page.locator('.frame[data-kind=GP]:visible .about .num').first().textContent());
/** Two prices so close to the last one that the market goes to one of them within minutes. */
const near = async (page: Page) => { const last = await lastOf(page); return [last + 0.3, last - 0.3].map((p) => p.toFixed(2)); };

async function screen(): Promise<void> {
  const page = await open('the screener'), pane = body(page, 'SCAN'), many = async (name: string) => numberIn(await pane.locator(`[data-scan="${name}"] .num`).textContent()), rows = pane.locator('.match'), third = async () => (await rows.locator('[role=cell]:nth-child(4)').allTextContents()).map(numberIn);
  await page.keyboard.press('5'); await ask(page, 'SCAN STRONG RISE'); await rows.first().waitFor();
  want('sixteen scans come with the desk, and each says how many names fit it', await pane.locator('.scans [role=radio]').count() === 16 && await comes(page, async () => (await pane.locator('.scans .num').allTextContents()).filter((t) => t === '·').length <= 1), (await pane.locator('.scans [role=radio]').allTextContents()).join(', '));
  await page.keyboard.press('Space'); await page.waitForTimeout(700);
  const ids = await rows.evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset['match']!)), adx = await third();
  want('the names that fit are the ones that are counted, with what was asked beside each', ids.length === await many('Strong rise') && (await pane.locator('.fits header small').textContent()) === `${ids.length} of 50` && adx.every((n) => n > 25), `${ids.length} names, with an ADX from ${Math.min(...adx)} to ${Math.max(...adx)}`);
  await picture(page, 'scan');
  await pane.locator(`[data-match="${ids[1]}"]`).click(); want('a press on a name turns the chart to it', await comes(page, async () => await page.locator('.frame[data-kind=GP]:visible .name').first().textContent() === `${ids[1]}™`));

  await pane.getByRole('button', { name: 'Change a copy' }).click(); await pane.locator('.asks').nth(2).waitFor();
  want('one of the desk’s own is copied before it is changed', await comes(page, async () => await pane.locator('.scans [role=radio]').count() === 17 && await pane.locator('[data-scan="Strong rise 2"]').getAttribute('aria-checked') === 'true'));
  const field = pane.locator('.asks').first().getByRole('textbox').last(); await field.fill('40'); await field.press('Enter');
  want('a number that is changed is asked for at once', await comes(page, async () => { const now = await third(); return now.length === adx.filter((n) => n > 40).length && now.every((n) => n > 40); }), `${await rows.count()} names above 40`);
  await pane.getByRole('button', { name: 'Add a condition' }).click(); await pane.locator('.asks').nth(3).waitFor();
  await pane.locator('.asks').nth(3).getByLabel('What to read').selectOption({ label: 'Relative strength index' });
  want('a condition is put together from plain lists', await comes(page, async () => await pane.locator('.asks').nth(3).getByLabel('On bars of').inputValue() === '1d'), (await pane.locator('.asks').nth(3).getByLabel('Which side').locator('option').allTextContents()).join(', '));
  await picture(page, 'scan-builder');
  const last = pane.locator('.asks').nth(3).getByRole('textbox').last(); await last.fill('20'); await last.press('Enter'); await comes(page, async () => await rows.count() > 0); const before = await rows.count(); await last.fill('101'); await page.keyboard.press('Enter');
  want('and when nobody fits, it says so', await comes(page, async () => await pane.locator('.fits .empty').textContent() === 'No company fits this just now.'));
  await pane.locator('.fits h3').click(); await page.keyboard.press('Control+z'); want('undo takes the last change back', await comes(page, async () => before > 0 && await rows.count() === before), `${await rows.count()} names, and ${before} before`);
  const called = pane.getByLabel('What this scan is called'); await called.fill('Very strong'); await called.press('Enter');
  want('it may be called anything', await comes(page, async () => await pane.locator('[data-scan="Very strong"]').count() === 1 && await pane.locator('h3').textContent() === 'Very strong'));
  await pane.getByRole('button', { name: 'Done' }).click();

  // A list of names may be whatever fits a scan.
  const strong = await rows.evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset['match']!).sort().join());
  await page.keyboard.press('1'); await page.locator('.frame[data-kind=WL]:visible .which').click(); await page.locator('.listmenu .pick', { hasText: 'Very strong' }).click();
  const names = async () => (await page.locator('.body[data-kind=WL]:visible .row .name').allTextContents()).map((t) => t.replace('™', '')).sort().join();
  want('a watchlist follows a scan', await comes(page, async () => await names() === strong), strong); await picture(page, 'scan-list');
  await page.keyboard.press('5'); await pane.waitFor(); await pane.getByRole('button', { name: 'Change', exact: true }).click(); await called.fill('Strongest'); await called.press('Enter'); await page.waitForTimeout(200); await page.keyboard.press('1');
  want('and follows it to its new name', await comes(page, async () => (await page.locator('.frame[data-kind=WL]:visible .which').textContent())!.includes('Strongest')));
  await page.reload(); await past(page, '09:15'); await page.keyboard.press('5'); await pane.locator('[data-scan=Strongest]').waitFor();
  want('a scan of one’s own is there the next time', true);
  if (!await pane.getByRole('button', { name: 'Forget it' }).isVisible()) await pane.locator('[data-scan=Strongest]').click().then(() => pane.getByRole('button', { name: 'Change', exact: true }).click());
  await pane.getByRole('button', { name: 'Forget it' }).click(); await page.keyboard.press('1');
  want('a list that followed a scan which is gone shows all fifty', await comes(page, async () => (await page.locator('.frame[data-kind=WL]:visible .which').textContent())!.includes('All fifty')));
  await page.context().close();
}

async function alerts(): Promise<void> {
  const page = await open('the alerts'), pane = body(page, 'ALERT'), cards = page.locator('.calls .rang'), chart = body(page, 'GP'), own = pane.locator('.alert');
  await page.keyboard.press('Space'); await page.waitForTimeout(400);
  const [up, down] = await near(page) as [string, string];
  await ask(page, `ALERT ${up}`); await ask(page, `ALERT RELIANCE ${down}`);
  want('an alert can be typed, and is a line on the chart', await comes(page, async () => await chart.locator('.chip.alerts').count() === 2), (await chart.locator('.chip.alerts').allTextContents()).join(', '));
  await ask(page, 'ALERT'); await own.nth(1).waitFor();
  want('the pane says what each of them waits for, and how far away it is', (await own.allTextContents()).some((t) => t.includes(`Up to ₹${Number(up).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`)) && (await own.locator('.stands').allTextContents()).every((t) => /^0\.0\d% away$/.test(t)), (await own.allTextContents()).join(', '));
  await picture(page, 'alerts');
  // A line is moved by hand, and undo puts it back.
  const chip = chart.locator('.chip.alerts').first(), from = (await chip.boundingBox())!, was = await chip.textContent();
  await page.mouse.move(from.x + 8, from.y + from.height / 2); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + 8, from.y + from.height / 2 - 15 * i); await page.mouse.up();
  want('its line can be moved by hand', await comes(page, async () => { const now = await chart.locator('.chip.alerts').allTextContents(); return now.length === 2 && !now.includes(was!); }), (await chart.locator('.chip.alerts').allTextContents()).join(', '));
  await page.keyboard.press('Control+z'); want('and undo puts it back', await comes(page, async () => (await chart.locator('.chip.alerts').allTextContents()).includes(was!)));
  await page.keyboard.press('Space'); await cards.first().waitFor({ timeout: 40_000 });
  const told = await cards.first().locator('.tells>span').textContent();
  want('the market goes there, and a card says so', /^RELIANCE™ (rose|fell) to your alert at ₹[\d,.]+\.$/.test(told!), told!); await picture(page, 'alert-rings');
  want('the day’s line and its squawk hold it too', await page.locator('.flag[data-of=alert]').count() > 0);
  want('one that has rung rests', await comes(page, async () => await own.locator('.stands b').count() > 0 && /^Rang at \d\d:\d\d$/.test((await own.locator('.stands b').first().textContent())!)) && await chart.locator('.chip.alerts').count() < 2);
  await cards.first().getByRole('button', { name: /Put this/ }).click(); want('the card can be put away', await comes(page, async () => !(await cards.locator('.tells>span').allTextContents()).includes(told!)));

  // The plus sign beside the scale, a reading, the wire and a scan.
  await page.keyboard.press('Space'); const plot = chart.locator('.canvas'), b = (await plot.boundingBox())!; await page.mouse.move(b.x + 200, b.y + 60); await page.mouse.move(b.x + 210, b.y + 64); await page.locator('.at-this').click(); await page.locator('.listmenu .pick', { hasText: 'Tell me when it trades here' }).click();
  const active = async () => await own.locator('xpath=self::*[not(contains(@class,"rests"))]').count(), n = await active(); want('the plus sign beside the scale sets one where it stands', await comes(page, async () => await active() >= 1), `${n} wait`);
  const kind = (name: string) => pane.getByRole('radio', { name, exact: true }).click(), put = () => pane.getByRole('button', { name: 'Tell me', exact: true }).click();
  await kind('A reading'); await put(); want('a reading can be waited for', await comes(page, async () => (await own.allTextContents()).some((t) => /RSI 14 below 30.*Now \d/.test(t))), (await own.allTextContents()).find((t) => t.includes('RSI')) ?? '');
  await kind('The wire'); await kind('The whole market'); await put(); want('and so can any line of the wire', await comes(page, async () => (await own.allTextContents()).some((t) => t.includes('Any line of the wire'))));
  await kind('A scan'); await pane.getByLabel('Which scan').selectOption('Busy, going nowhere'); await put(); want('and a name that joins a scan', await comes(page, async () => (await own.allTextContents()).some((t) => t.includes('A name joins Busy, going nowhere'))), (await own.allTextContents()).join(' | '));
  await put(); await page.waitForTimeout(200); want('the same one is not set twice', (await own.allTextContents()).filter((t) => t.includes('A name joins')).length === 1);
  want('a line of the wire and a scan ring every time unless they are told not to', await own.filter({ hasText: 'Any line of the wire' }).getByRole('button', { name: 'Every time' }).count() === 1); await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); }); await page.keyboard.press('Space');
  want('a line of the wire rings it', await cards.filter({ hasNotText: 'your alert at' }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false), (await cards.allTextContents()).join(' | '));

  const sound = pane.page().locator('.sound:visible'); want('the desk is silent until it is asked for a sound', await sound.getAttribute('aria-pressed') === 'false'); await sound.click(); want('and then it says that it will make one', await comes(page, async () => await sound.getAttribute('aria-pressed') === 'true'));
  const held = await own.count(); await page.reload(); await past(page, '09:15'); await ask(page, 'ALERT'); want('alerts are there the next time', await comes(page, async () => await own.count() === held) && await sound.getAttribute('aria-pressed') === 'true', `${held} alerts`);
  await page.context().close();
}

/** A scene is a day of its own, and no alert of another day rings there. */
async function scene(): Promise<void> {
  const page = await open('a visitor of a scene'); await ask(page, 'ALERT RELIANCE 1'); await ask(page, 'ALERT'); await body(page, 'ALERT').locator('.alert').first().waitFor();
  await page.keyboard.press('8'); await page.locator('[data-scene=true-or-false] .go').click(); await page.locator('.brief').waitFor(); await page.keyboard.press('Enter'); await page.locator('.brief').waitFor({ state: 'detached', timeout: 60_000 });
  await ask(page, 'ALERT'); await body(page, 'ALERT').locator('.set-alert').waitFor(); want('a scene begins with no alert', await body(page, 'ALERT').locator('.alert').count() === 0);
  await ask(page, 'SCAN'); const pane = body(page, 'SCAN'); await pane.locator('.scans [role=radio]').nth(15).waitFor(); await page.waitForTimeout(700); want('and its screener works on the names that trade there', !(await pane.textContent())!.includes('undefined') && !(await pane.textContent())!.includes('NaN'), (await pane.locator('.fits').textContent())!.slice(0, 120)); await picture(page, 'scan-scene');
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await open('the phone', { viewport: { width: 390, height: 844 }, hasTouch: true }), sheet = page.locator('.rising'), small = async (within: string) => await page.locator(`${within} :is(button,input,select):visible`).evaluateAll((all) => all.map((e) => ({ name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24), h: e.getBoundingClientRect().height + (e.closest('.choice') ? 6 : 0), font: e.tagName === 'BUTTON' ? 16 : Number.parseFloat(getComputedStyle(e).fontSize) })).filter((x) => x.h < 43.5 || x.font < 16).map((x) => `${x.name} ${x.h} ${x.font}`)), wide = async () => await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.rising,.rising .list,.alert-board')].some((e) => e.scrollWidth > e.clientWidth + 1));
  await page.locator('.dock button', { hasText: 'Markets' }).tap(); await page.getByRole('button', { name: 'More lists' }).tap(); await sheet.locator('.pick', { hasText: 'Strong rise' }).tap(); await page.locator('.of-scan').waitFor();
  const rows = page.locator('.name-row'); want('the names that fit a scan are a list like any other', await comes(page, async () => await rows.count() > 1 && await rows.count() === numberIn(await page.locator('.of-scan .num').textContent())), `${await rows.count()} rows, the first is ${await rows.first().textContent()}`);
  want('with what was asked in the place of the company’s name', /ADX 14 \d/.test((await rows.first().textContent())!)); await picture(page, 'phone-scan');
  await page.locator('.of-scan').tap(); await sheet.locator('.terms').waitFor(); await sheet.getByRole('button', { name: 'Change a copy' }).tap(); await sheet.locator('.asks').nth(2).waitFor();
  const tight = await small('.rising'); want('a scan can be changed with a thumb, and nothing is wider than the phone', !tight.length && !await wide(), tight.join(', ')); await picture(page, 'phone-builder');
  const before = await rows.count(), field = sheet.locator('.asks').first().getByRole('textbox').last(); await field.fill('35'); await field.press('Enter'); want('and the list follows', await comes(page, async () => await rows.count() < before && await rows.count() > 0), `${before} names, then ${await rows.count()}`);
  await sheet.getByRole('button', { name: 'Done' }).tap(); want('the sheet closes on it', await comes(page, async () => await sheet.count() === 0) && (await page.locator('.of-scan b').textContent()) === 'Strong rise 2');

  await rows.first().tap(); await page.locator('.title .ring').waitFor(); await page.locator('.pausing').tap(); await page.waitForTimeout(300); const name = await page.locator('.title .name').textContent(), last = numberIn(await page.locator('.title .tally .num').first().textContent());
  await page.locator('.title .ring').tap(); await sheet.locator('.set-alert').waitFor(); const narrow = await small('.rising'); want('the bell over the chart opens the alerts, each a thumb high', !narrow.length && !await wide(), narrow.join(', '));
  for (const by of [0.0004, -0.0004]) { await sheet.getByLabel('Price to be told at').fill((Math.round(last * (1 + by) * 10) / 10).toFixed(2)); await sheet.getByRole('button', { name: 'Tell me', exact: true }).tap(); await page.waitForTimeout(150); }
  want('an alert is set from there', await comes(page, async () => await sheet.locator('.alert').count() === 2 && await page.locator('.title .ring[data-set]').count() === 1), (await sheet.locator('.alert').allTextContents()).join(', ')); await picture(page, 'phone-alerts');
  const list = await small('.alert-board ul'); want('what is done to an alert is a thumb high too', !list.length && !await wide(), list.join(', '));
  await page.locator('.pausing').evaluate((e) => { (e as HTMLElement).click(); }); await page.locator('.calls .rang').first().waitFor({ timeout: 40_000 }); await page.waitForTimeout(500); await picture(page, 'phone-rings-over');
  const put = (await sheet.getByRole('button', { name: 'Tell me', exact: true }).boundingBox())!, over = (await page.locator('.calls').boundingBox())!; want('a card that rings stands clear of the sheet’s button', over.y + over.height <= put.y && over.y >= 0); await sheet.locator('.close').tap(); await page.locator('.calls .rang').first().waitFor({ timeout: 60_000 });
  const card = page.locator('.calls .rang').first(), box = (await card.boundingBox())!; want('and it rings on the phone', (await card.textContent())!.includes(name!) && box.x >= 0 && box.x + box.width <= 390, await card.textContent() ?? ''); await picture(page, 'phone-rings');
  await page.context().close();
}

const parts: Record<string, () => Promise<void>> = { screen, alerts, scene, phone }, only = process.env['ONLY'];
for (const [name, run] of Object.entries(parts)) if (!only || only === name) await run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 3).join(' ') : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
