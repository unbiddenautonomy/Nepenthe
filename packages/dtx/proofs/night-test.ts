/**
 * The night between two sessions, in a real browser: a visitor who comes back with shares they held, the card that says what happened since,
 * the day's end, and the next session with the same account. Build first.
 * Usage: node proofs/night-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import type { Passbook } from '../src/contract/broker.ts';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };
const text = async (page: Page, at: string) => ((await page.locator(at).first().textContent()) ?? '').trim(), beat = (page: Page, ms = 250) => page.waitForTimeout(ms), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/night-${name}.png` }); };
const until = (page: Page, is: (arg: string) => boolean, arg = '', ms = 30_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('dtx-account') || 'null') as unknown) as Promise<Passbook | null>;
const morning = (page: Page) => until(page, () => !document.querySelector('.veil.setting') && (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');

/** The tests' day is a Thursday, and this account was last open the Tuesday before. */
const BOOK: Passbook = { date: '2026-12-22', done: true, morning: { cash: 1_000_000_00, holds: [] }, now: { cash: 900_000_00, holds: [{ instrument: 'ITC', qty: 250, cost: 100_000_00 }] } };
async function open(name: string, book: unknown, more: BrowserContextOptions = {}): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more })).newPage();
  await beenHere(page);
  await page.addInitScript((book) => { if (book && !localStorage.getItem('dtx-account')) localStorage.setItem('dtx-account', book); }, book ? JSON.stringify(book) : '');
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 15_000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await page.goto(`${url}/index.html`);
  return page;
}

async function laptop(): Promise<void> {
  const page = await open('coming back', BOOK);
  await page.locator('.greeting.back').waitFor();
  want('whoever comes back is told how long they were gone', /ran a session without you/.test(await text(page, '.back h3')), await text(page, '.back h3'));
  want('and what it did to what they hold', await until(page, () => /^ITC™250 shares.*%.*₹[\d,]+$/.test(document.querySelector('.since li:last-child')?.textContent ?? '')) && (await text(page, '.since li')).startsWith('NIFTY 50™'), (await page.locator('.since li').allTextContents()).join(' | '));
  want('with last evening’s papers', /Foreign institutions (bought|sold) ₹[\d,]+ crore more than they/.test(await text(page, '.papers')), await text(page, '.papers'));
  await until(page, () => /^\d\d:\d\d/.test(document.querySelector('.back .running time')?.textContent ?? '')); await picture(page, 'back');
  await page.locator('.back .main').click(); await morning(page);
  want('the shares are in the account', /ITC™.*Delivery.*250/.test(await text(page, '.holdings .row')), await text(page, '.holdings .row'));
  const before = await kept(page);
  want('nothing is written while nothing is traded', before?.date === BOOK.date);
  // Selling some of them is a trade like any other, and is kept at once.
  await page.keyboard.press('/'); await page.keyboard.type('S ITC 50 CNC'); await page.keyboard.press('Enter'); await beat(page, 400); await page.keyboard.press('Enter');
  const sold = await until(page, () => (JSON.parse(localStorage.getItem('dtx-account') ?? '{}') as { date?: string }).date === '2026-12-24', '', 15_000), now = await kept(page);
  want('a sale of some of them is kept at once', sold && now?.now.holds[0]?.qty === 200 && !now.done && now.morning.holds[0]?.qty === 250, JSON.stringify(now?.now));
  await page.reload(); await page.locator('.holdings .row').first().waitFor({ state: 'attached' }); await morning(page);
  want('a day that was broken off begins again from its morning', /250/.test(await text(page, '.holdings .row')) && await page.locator('.greeting').count() === 0, await text(page, '.holdings .row'));
  // The account can be given up, by two presses.
  await page.keyboard.press('/'); await page.keyboard.type('FUNDS'); await page.keyboard.press('Enter'); await page.locator('.afresh button').click(); await beat(page);
  want('one press does not give an account up', /Press again/.test(await text(page, '.afresh button')) && await kept(page) !== null);
  await picture(page, 'funds');
  await page.locator('.afresh button').click(); await until(page, () => !localStorage.getItem('dtx-account')); await beat(page, 500); await morning(page);
  want('and two begin again with ten lakh and nothing held', await until(page, () => /10,00,000\.00/.test(document.querySelector('.strip')?.textContent ?? '')) && !await page.locator('.holdings .row').count(), await text(page, '.strip'));
  await page.context().close();
}

async function onward(): Promise<void> {
  const page = await open('the next session', undefined);
  await page.locator('.frame').first().waitFor(); await morning(page);
  want('a first account has nothing to come back to', await page.locator('.greeting').count() === 0 && await kept(page) === null);
  await page.keyboard.press('/'); await page.keyboard.type('B RELIANCE 40 CNC'); await page.keyboard.press('Enter'); await beat(page, 400); await page.keyboard.press('Enter');
  await until(page, () => !!localStorage.getItem('dtx-account'));
  await page.locator('.pace').click(); await page.locator('[data-end]').click(); await page.locator('[data-end]').click(); await page.locator('.ending').waitFor();
  const said = await text(page, '.ending');
  want('the end says that shares for delivery stay', /Shares for delivery stay yours/.test(said) && /On to Mon 28 Dec/.test(said));
  await picture(page, 'end');
  want('and the account is kept as over', await until(page, () => (JSON.parse(localStorage.getItem('dtx-account') ?? '{}') as { done?: boolean }).done === true), JSON.stringify((await kept(page))?.now));
  const held = (await kept(page))!.now.holds[0]!;
  await page.getByRole('button', { name: 'On to Mon 28 Dec' }).click(); await page.locator('.greeting.back').waitFor({ timeout: 60_000 });
  want('the next session greets them with it', (await text(page, '.back h3')) === 'A new session' && /RELIANCE™40 shares/.test(await text(page, '.since li:last-child')), (await page.locator('.since li').allTextContents()).join(' | '));
  await morning(page); await picture(page, 'next');
  await page.locator('.back .main').click();
  want('on Monday, with the shares and their cost', await until(page, () => /Mon 28 Dec/.test(document.querySelector('.strip')?.textContent ?? '')) && /RELIANCE™/.test(await text(page, '.holdings .row')) && held.qty === 40, await text(page, '.holdings .row'));
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await open('the phone', BOOK, { viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine === 'firefox' ? {} : { isMobile: true }) });
  await page.locator('.greeting.back').waitFor(); await until(page, () => /^\d\d:\d\d/.test(document.querySelector('.back .running time')?.textContent ?? ''));
  const fits = () => page.evaluate(() => { const r = document.querySelector('.back')!.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll<HTMLElement>('.back button')].every((b) => b.getBoundingClientRect().height >= 43.5) && [...document.querySelectorAll('.since li')].every((l) => l.scrollWidth <= l.clientWidth); });
  want('the card fits a phone', await fits());
  await picture(page, 'phone');
  await page.locator('.back .main').tap(); await page.getByRole('tab', { name: 'Positions' }).tap();
  want('and the phone holds the same shares', /ITC™/.test(await page.locator('.positions .list').textContent() ?? '') && /to keep/.test(await page.locator('.positions .list').textContent() ?? ''), await page.locator('.positions .list').textContent() ?? '');
  await page.locator('.positions .worth, .phone .worth').first().tap(); await page.locator('.afresh button').scrollIntoViewIfNeeded(); await beat(page, 400); await picture(page, 'phone-account');
  want('which can be given up from its sheet', await page.locator('.afresh button').evaluate((e) => e.getBoundingClientRect().height >= 44));
  await page.context().close();
}

for (const part of [laptop, onward, phone]) await part().catch((e: unknown) => { want(`${part.name} runs to its end`, false, e instanceof Error ? e.message.split('\n')[0] : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
