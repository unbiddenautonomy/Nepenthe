/**
 * What comes after a session, in a real browser: the questions, the X-ray and the scorecard, for a scene and for a day of free play, on a
 * laptop and on a phone. Nothing of the truth may be on the page before the end. Build first.
 * Usage: node proofs/debrief-test.ts [chromium|firefox|webkit] [folder for pictures]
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
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 12_000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await page.goto(`${url}/index.html`);
  return page;
}
const text = async (page: Page, at: string) => ((await page.locator(at).first().textContent()) ?? '').trim(), beat = (page: Page, ms = 250) => page.waitForTimeout(ms), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
const until = (page: Page, is: (arg: string) => boolean, arg = '', ms = 20_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
/** Rupees out of a figure on the page. */
const money = (t: string) => Number(t.replace(/[^\d−-]/g, '').replace('−', '-'));
/** Steps the market on, second by second. */
const step = async (page: Page, seconds: number) => { for (let i = 0; i < seconds; i++) await page.keyboard.press('.'); await beat(page, 150); };
const fills = (page: Page, n: number) => until(page, (n) => document.querySelectorAll('.lanes .dot').length >= Number(n), String(n));
async function send(page: Page, side: 'b' | 's', at: number): Promise<void> { await page.keyboard.press(side); await beat(page, 150); await page.keyboard.press('Enter'); await beat(page, 150); await step(page, 8); want(`an order to ${side === 'b' ? 'buy' : 'sell'} is filled`, await fills(page, at)); }
const start = async (page: Page, scene: string) => { await page.locator(`[data-scene=${scene}] .go`).click(); await page.locator('.brief').waitFor(); await page.locator('.brief .main').click(); await page.locator('.brief').waitFor({ state: 'detached' }); };

async function scene(): Promise<void> {
  const page = await open('the scene');
  await page.locator('.frame').first().waitFor();
  await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
  await page.keyboard.press('8');
  await start(page, 'true-or-false');
  await page.keyboard.press('Space');
  await send(page, 'b', 1); await step(page, 130); await send(page, 's', 2); await step(page, 20);
  await page.locator('.meter').click(); await page.locator('.goalpanel .plain').click(); await page.locator('.ending').waitFor();
  const score = money(await text(page, '.ending .score .change'));
  await page.locator('.ending .main').click(); await page.locator('.asking ol').waitFor();
  want('three questions come first', await page.locator('.asking li').count() === 3 && await page.locator('.xray').count() === 0);
  want('nobody is sure of a guess they have not made', await page.locator('.asking .surely:disabled').count() === 3);
  want('the first answer has the keyboard', await page.evaluate(() => document.activeElement?.hasAttribute('data-first') ?? false));
  const asks = page.locator('.asking li');
  await asks.nth(0).locator('.options button').nth(0).click(); await asks.nth(0).locator('.surely').click(); await asks.nth(1).locator('.options button').nth(1).click();
  want('one can say that they are sure', await asks.nth(0).locator('.surely').getAttribute('aria-checked') === 'true' && await asks.nth(1).locator('.surely').getAttribute('aria-checked') === 'false');
  await picture(page, 'asking');
  await page.locator('.asking .main').click(); await page.locator('.debrief .xray').waitFor();
  want('then it tells what was really going on', /The stake in TRENT™ was never real/.test(await text(page, '.xray .truth')));
  const answers = await page.locator('.answers li').allTextContents();
  want('and what became of each guess', answers.length === 3 && answers.slice(0, 2).every((t) => /You were right|You said/.test(t)) && answers[2]!.includes('You made no guess'), answers[0]!.slice(0, 80));
  want('price and worth are both drawn, with a mark for each trade and each headline', (await page.locator('.plane path.of-price').getAttribute('d'))!.length > 300 && (await page.locator('.plane path.of-worth').getAttribute('d'))!.length > 300 && await page.locator('.plane .fill-mark').count() === 2 && await page.locator('.plane .so').count() === 1);
  await picture(page, 'xray');
  await page.locator('.plane').scrollIntoViewIfNeeded();
  const box = (await page.locator('.plane').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  want('the pointer reads both at any moment', /Price[\d,.]+Worth[\d,.]+The price is/.test(await text(page, '.tip')), await text(page, '.tip'));
  want('and its box stays on the chart', await page.locator('.tip').evaluate((e) => { const a = e.getBoundingClientRect(), b = e.closest('.plane')!.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; }));
  await page.locator('.plane').focus(); const before = await page.locator('.plane').getAttribute('aria-valuetext'); await page.keyboard.press('PageDown');
  want('the keyboard does too', await page.locator('.plane').getAttribute('aria-valuetext') !== before);
  const flows = await page.locator('.flows:not(.pulled) .num').allTextContents();
  want('what all kinds of trader bought and sold comes to nothing', flows.length >= 8 && flows.map(money).reduce((a, b) => a + b, 0) === 0, flows.join(' '));
  await page.locator('.truths li button').first().click();
  want('a headline turns the chart to its moment', /Made up/.test(await text(page, '.truths li')) && await page.locator('.truths [aria-current=true]').count() === 1 && await page.locator('.tip').count() === 1);
  want('each trade says who took it', (await page.locator('.takers li').allTextContents()).every((t) => /(Bought|Sold) 100 TRENT™ (from|to) (market makers|everyday traders|early traders|value traders|trend followers|day traders|institutions|trading desks|pairs traders)/.test(t)) && await page.locator('.takers li').count() === 2);

  await page.locator('.debrief').getByRole('radio', { name: 'Scorecard' }).click(); await page.locator('.debrief .scorecard').waitFor();
  const tile = (id: string) => page.locator(`.debrief [data-tile=${id}]`).textContent().then((t) => t ?? '');
  want('the scorecard has thirteen numbers in four groups', await page.locator('.debrief .scorecard section:not(.known) .tile').count() === 13 && (await page.locator('.debrief .scorecard h4').allTextContents()).slice(0, 4).join() === 'Result,Edge,Risk,Behaviour');
  want('its result is the scene’s', money(await text(page, '.debrief [data-tile=net] .value')) === score, `${await text(page, '.debrief [data-tile=net] .value')} and ${score}`);
  want('every rate says how few cases it has', (await Promise.all(['rate', 'each', 'sizes', 'stops'].map(tile))).every((t) => /1 trade, too few to judge by/.test(t)));
  want('it tells what only this market can', await page.locator('.debrief .known .tile').count() === 4 && /Your own orders moved the price/.test(await tile('cost')) && /When sure, right [01] of 1 times/.test(await tile('calls')), (await tile('calls')).slice(0, 80));
  await picture(page, 'score');
  await page.keyboard.press('Escape'); await page.locator('.debrief').waitFor({ state: 'detached' });
  await page.locator('.meter').click();
  want('it opens again where it was left, and asks nothing twice', await page.locator('.debrief .scorecard').waitFor().then(() => true, () => false));
  const calls = () => page.evaluate(() => { const { calls } = JSON.parse(localStorage.getItem('dtx')!); return [calls.sure[1], calls.guess[1]].join(); });
  want('the guesses are counted once', await calls() === '1,1', await calls());
  await page.getByRole('button', { name: 'Back to the market' }).click();
  want('and kept in free play', await until(page, () => document.querySelector('.mode')?.textContent === 'Free') && await calls() === '1,1');
  await page.context().close();
}

async function freely(): Promise<void> {
  const page = await open('free play'), command = async (code: string) => { await page.keyboard.press('/'); await page.keyboard.type(code); await page.keyboard.press('Enter'); };
  await page.locator('.frame').first().waitFor();
  await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
  await page.keyboard.press('Space');
  await command('SCORE'); await page.locator('.scorecard').waitFor();
  want('the scorecard is there before the first trade', /None yet/.test(await text(page, '[data-tile=rate]')) && /open once it has ended/.test(await text(page, '.known')));
  await send(page, 'b', 1); await step(page, 60);
  want('and keeps up with the trading', await until(page, () => /1 trade/.test(document.querySelector('[data-tile=net] .cases')?.textContent ?? '')), await text(page, '[data-tile=net]'));
  await command('XRAY'); await page.locator('.not-yet').waitFor();
  want('the X-ray waits for the end', /opens when the session ends/.test(await text(page, '.not-yet')) && await page.locator('.xray').count() === 0);
  await page.locator('.not-yet .main').click(); await beat(page, 200);
  want('one press does not end the day', await page.locator('.ending').count() === 0 && /Press again/.test(await text(page, '.not-yet .main')));
  await page.locator('.not-yet .main').click(); await page.locator('.ending').waitFor();
  want('a second one does', /The day is over/.test(await text(page, '.ending')) && /What you still held was counted/.test(await text(page, '.ending')));
  await page.locator('.ending .main').click(); await page.locator('.asking ol').waitFor(); await page.locator('.asking .main').click();
  want('its X-ray opens as a scene’s does', await until(page, () => /ended ([\d.]+% (above|below)|at) its worth/.test(document.querySelector('.debrief .reading')?.textContent ?? ''), '', 40_000), await text(page, '.debrief .reading'));
  await picture(page, 'free-xray');
  await page.locator('.debrief .hands').scrollIntoViewIfNeeded(); await picture(page, 'free-hands');
  want('and lists the large orders in the name', await page.locator('.debrief .hands li').count() > 0 && /(Bought|Sold) [\d,]+, |Had not begun to (buy|sell)/.test(await text(page, '.debrief .hands')), (await text(page, '.debrief .hands')).slice(0, 160));
  want('it tells the weather, and what moved the share’s worth', /^The weather\. The market was in a/.test(await text(page, '.spell')) && await page.locator('.debrief .pulled li').count() > 4 && /% overnight, and/.test(await text(page, '.debrief .pulled .quiet')), await text(page, '.spell'));
  await page.keyboard.press('Escape'); await page.locator('.debrief').waitFor({ state: 'detached' });
  want('its pane has it too', await until(page, () => document.querySelectorAll('.body[data-kind=XRAY] .xray').length === 1, '', 4000));
  await page.keyboard.press('Space');
  want('a day that is over stays over', (await text(page, '.pace')).startsWith('Over'));
  await page.locator('.callout .back').click(); await page.locator('.debrief .main').click();
  want('the next session opens on its own morning', await until(page, () => /Mon 28 Dec/.test(document.querySelector('.clock')?.textContent ?? '') && !document.querySelector('.veil.setting') && /^10:0/.test(document.querySelector('.clock time')?.textContent ?? ''), '', 60_000), await text(page, '.clock'));
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await open('the phone', { viewport: { width: 390, height: 844 }, hasTouch: true, ...(engine === 'firefox' ? {} : { isMobile: true }) });
  const small = (of: string) => page.locator(of).evaluateAll((all) => all.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map((e) => e.textContent)), wide = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.stagecard,.stagecard>.scroll')].map((e) => e.scrollWidth - e.clientWidth)));
  await page.locator('.phone').waitFor(); await page.getByRole('tab', { name: 'Play' }).click();
  want('Play says where the X-ray is, without a scroll', await page.locator('.way-in').evaluate((e) => e.getBoundingClientRect().bottom <= document.querySelector('.foot')!.getBoundingClientRect().top) && /opens when your day ends/.test(await text(page, '.way-in')) && !(await small('.way-in button')).length && await wide() <= 0);
  await picture(page, 'phone-play');
  await start(page, 'true-or-false');
  await page.locator('button.trade').click(); await page.locator('.slide button').press('Enter'); await beat(page, 3500);
  await page.locator('.meter').click(); await page.locator('.goalpanel .plain').click(); await page.locator('.ending').waitFor();
  await page.locator('.ending .main').click(); await page.locator('.asking ol').waitFor(); await beat(page, 400);
  want('the questions fit a phone', !(await small('.asking button')).length && await wide() <= 0, (await small('.asking button')).join());
  await picture(page, 'phone-asking');
  await page.locator('.asking .main').click(); await page.locator('.debrief .xray').waitFor(); await beat(page, 400);
  want('so does the X-ray', !(await small('.debrief button')).length && await wide() <= 0, `${(await small('.debrief button')).join()} ${await wide()}`);
  want('what the chart stands on is read out below it', /Price[\d,.]+Worth[\d,.]+/.test(await text(page, '.readout')) && await page.locator('.tip').count() === 0);
  await picture(page, 'phone-xray');
  await page.locator('.hands').evaluate((e) => { e.scrollIntoView(); }); await beat(page, 200); await picture(page, 'phone-hands');
  want('the large orders fit a phone too', await page.locator('.hands li').count() > 0 && await wide() <= 0);
  await page.locator('.debrief').getByRole('radio', { name: 'Scorecard' }).click(); await page.locator('.scorecard').waitFor();
  want('four numbers come first', await page.locator('.scorecard .tile').count() === 4);
  await picture(page, 'phone-score');
  await page.locator('.every').click();
  want('and the rest on a press', await page.locator('.scorecard section:not(.known) .tile').count() === 13 && await wide() <= 0);
  await page.locator('.shut').click(); await page.locator('.debrief').waitFor({ state: 'detached' });
  await page.getByRole('tab', { name: 'Play' }).click(); await page.locator('.way-in .ready').click();
  want('and Play leads back to it', await page.locator('.debrief').waitFor().then(() => true, () => false));
  await page.locator('.shut').click(); await page.locator('.debrief').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Back to the market' }).click(); await until(page, () => document.querySelectorAll('.meter').length === 0);
  await page.locator('.nifty').click(); await page.locator('.rising.day').waitFor();
  await page.locator('.day [data-end]').scrollIntoViewIfNeeded(); await page.locator('.day [data-end]').click(); await page.locator('.day [data-end]').click();
  want('a day of free play ends from its sheet', await page.locator('.ending').waitFor().then(() => true, () => false) && /The day is over/.test(await text(page, '.ending')));
  await page.locator('.ending').getByRole('button', { name: 'On to Mon 28 Dec' }).click(); await page.locator('.ending').waitFor({ state: 'detached' });
  await page.locator('.greeting.back .main').click({ timeout: 60_000 });
  await page.getByRole('tab', { name: 'Play' }).click(); await start(page, 'true-or-false'); await page.getByRole('tab', { name: 'Play' }).click();
  await page.locator('.way-in [data-end]').click(); await beat(page, 200);
  want('a scene is not finished by one press on Play', await page.locator('.ending').count() === 0 && /Press again/.test(await text(page, '.way-in [data-end]')));
  await page.locator('.way-in [data-end]').click();
  want('and is by the second', await page.locator('.ending').waitFor().then(() => true, () => false));
  await page.context().close();
}

for (const part of [scene, freely, phone]) await part().catch((e: unknown) => { want(`${part.name} plays to its end`, false, e instanceof Error ? e.message.split('\n')[0] : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
