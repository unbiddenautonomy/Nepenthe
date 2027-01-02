/**
 * Sends orders all five ways in a real browser, on the live market: the ticket, the chart, the ladder, the command line and a
 * position's own row. Build first. Usage: node proofs/trade-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type Locator, type Page } from 'playwright-core';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`], browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

async function open(name: string, dense = false): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 8000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  // One speed, so that the desk stands where the test expects it. The director has a test of its own.
  await beenHere(page, { pace: 5, arranged: { look: { density: dense ? 'compact' : 'comfortable' } } });
  await page.goto(`${url}/index.html`);
  await page.locator('.frame').first().waitFor();
  await page.waitForFunction(() => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00', undefined, { timeout: 30_000 });
  return page;
}
const body = (page: Page, kind: string): Locator => page.locator(`.body[data-kind=${kind}]:visible`), ask = async (page: Page, words: string) => { await page.keyboard.press('/'); await page.keyboard.type(words); await page.keyboard.press('Enter'); };
const number = (text: string | null | undefined): number => Number((text ?? '').replaceAll(/[^\d.−-]/g, '').replace('−', '-')), value = (l: Locator) => l.inputValue(), said = (page: Page) => page.locator('.said').textContent(), beat = (page: Page, ms = 300) => page.waitForTimeout(ms);
const field = (page: Page, label: string): Locator => body(page, 'TICKET').getByLabel(label, { exact: true }), sends = (page: Page): Locator => page.locator('.send'), thinks = (page: Page) => body(page, 'TICKET').locator('.thoughts').textContent();
const picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
/** Waits for something to be so, and says whether it came. */
async function comes(page: Page, test: () => Promise<boolean>, ms = 6000): Promise<boolean> { for (const until = Date.now() + ms; Date.now() < until; await page.waitForTimeout(80)) if (await test()) return true; return test(); }
const hand = async (page: Page, from: Locator, dy: number) => { const b = (await from.boundingBox())!, x = b.x + 8, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(x, y + dy * i / 6); await page.mouse.up(); };

async function ticket(): Promise<void> {
  const page = await open('the ticket');
  await body(page, 'GP').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('b'); await beat(page);
  want('B opens the ticket, ready to send', (await sends(page).textContent())!.startsWith('Buy 100 at market') && await sends(page).evaluate((e) => e === document.activeElement));
  await page.keyboard.press('s'); await beat(page); const sold = await sends(page).textContent(); await page.keyboard.press('b'); await beat(page);
  want('B and S turn it round while it is open', sold!.startsWith('Sell 100') && (await sends(page).textContent())!.startsWith('Buy 100'));
  want('it says when nothing limits the loss', (await thinks(page))!.includes('No stop is set'));
  await page.getByRole('button', { name: 'By risk' }).click();
  want('a size from the rupees to risk puts a stop there too', await comes(page, async () => (await thinks(page))!.includes('would lose')) && number(await value(field(page, 'Stop'))) > 0, `${await thinks(page)}`);
  const risk = number(/₹([\d,.]+)/.exec((await thinks(page))!)?.[1]); want('and it is no more than the rule', risk > 1000 && risk <= 2000, `₹${risk}`);
  await page.getByRole('button', { name: 'More, target' }).click(); await beat(page);
  // The market moves on while this is read, so the three are held against where the price was: a third of the way from the stop to the target.
  const last = number(await body(page, 'TICKET').locator('.pair.legs small').nth(1).textContent()), away = number(await body(page, 'TICKET').locator('.pair.legs small').first().textContent());
  want('a target begins twice as far as the stop', last > 0 && away < 0 && Math.abs(away + (last - away) / 3) < 0.15, `${away}%, ${last}%`);
  await page.getByRole('radio', { name: 'In percent' }).click(); await beat(page); await field(page, 'Stop').fill('0.8'); await beat(page);
  want('the stop may be a percent', Math.abs(number(await body(page, 'TICKET').locator('.pair.legs small').first().textContent()) / number(await body(page, 'GP').locator('.legend .num').first().textContent().then(() => page.locator('.frame[data-kind=GP] .about .num').first().textContent())) - 0.992) < 0.002);
  want('and a size that breaks the rule is told of', (await thinks(page))!.includes('your rule is'), `${await thinks(page)}`);
  await field(page, 'Shares').fill('120'); await field(page, 'Shares').press('Enter'); await page.keyboard.press('Enter');
  want('Enter sends it, and a second one at once does not', await comes(page, async () => (await body(page, 'POS').textContent())!.includes('+120')) && !(await body(page, 'POS').textContent())!.includes('+240'));
  await ask(page, 'ORD');
  want('its stop and its target wait in the market', await comes(page, async () => await body(page, 'ORD').locator('.row').count() === 3) && (await body(page, 'ORD').textContent())!.includes('Target'), (await body(page, 'ORD').locator('.chip').allTextContents()).join(', '));
  await body(page, 'ORD').locator('.row button[aria-expanded]').click(); const how = await body(page, 'ORD').locator('.fills').textContent();
  want('an order unfolds its fills, and says how well it traded', /:\d\d \d+ at 1,/.test(how!) && how!.includes('Against the middle of the market'), how!.slice(0, 120));
  await body(page, 'ORD').locator('.chip').first().hover(); await beat(page);
  want('the pointer on an order lights it in every pane', await page.locator('.chip.lit').count() === 2, `${await page.locator('.chip.lit').count()} chips`);
  await ask(page, 'B ITC 5000000');
  // The broker is asked once the hand has rested, and answers when it can.
  for (let i = 0; i < 16 && !/margin|free/i.test((await thinks(page)) ?? ''); i++) await beat(page);
  want('an order too large is refused before it is sent, by its rule', /Margin|margin|free/.test((await thinks(page))!), `${await thinks(page)}`);
  await page.getByRole('button', { name: /shown/ }).click(); await field(page, 'Most to lose on a trade').fill('5,000'); await field(page, 'Most to lose on a trade').press('Tab'); await page.getByRole('radio', { name: 'Now' }).click(); await beat(page);
  want('the rule is the visitor’s to set, and undo covers it', await page.getByRole('button', { name: 'By risk' }).getAttribute('title').then((t) => t!.includes('5,000')) && (await page.getByRole('button', { name: /At once or not/ }).count()) === 1);
  await body(page, 'WL').click({ position: { x: 60, y: 2 } }); await page.keyboard.press('Control+z'); await beat(page);
  want('so it does', (await page.getByRole('button', { name: 'By risk' }).getAttribute('title'))!.includes('2,000'));
  await picture(page, 'ticket');
  await page.context().close();
}

async function ladder(): Promise<void> {
  const page = await open('the ladder'); await ask(page, 'LAD'); await beat(page, 500);
  const lad = body(page, 'LAD'), rows = lad.locator('.row'), at = (px: string) => rows.filter({ hasText: px }), price = (n: number) => rows.nth(n).locator('.price').textContent();
  want('the ladder stands beside the ticket and hides nothing', await lad.isVisible() && await body(page, 'TICKET').isVisible());
  const lastAt = await rows.evaluateAll((all) => all.findIndex((r) => r.hasAttribute('data-last'))), steps = await rows.locator('.price').evaluateAll((all) => all.map((e) => Number(e.textContent!.replaceAll(',', ''))));
  want('every price is a row, a tick apart, around the last trade', steps.every((p, i) => !i || Math.abs(steps[i - 1]! - p - 0.1) < 0.001) && lastAt > 3 && lastAt < steps.length - 3, `${steps.length} rows, the last at ${lastAt}`);
  want('it shows what waits and what has traded', await lad.locator('.size.bid').evaluateAll((all) => all.filter((e) => e.textContent).length) > 2 && await lad.locator('.traded').evaluateAll((all) => all.filter((e) => e.textContent).length) > 6);
  await page.keyboard.press('Space');
  // Low enough that the price does not come to it while the order is on its way.
  const deep = Math.min(9, steps.length - lastAt - 4), low = lastAt + deep, px = (await price(low))!; await rows.nth(low).locator('.bid').click(); await beat(page);
  want('a press on the bid side writes a limit there, and sends nothing', (await sends(page).textContent())!.includes(`Buy 100 at ${px}`) && await lad.locator('.chip').count() === 0, `${await sends(page).textContent()}`);
  await page.keyboard.press('Enter'); await page.keyboard.press('.'); await page.keyboard.press('.');
  want('once it is sent it stands in its row', await comes(page, async () => await at(px).locator('.chip').count() === 1));
  want('with about how many shares stand before it', await comes(page, async () => /About [\d,]+ shares stand before your bid/.test((await lad.locator('footer').textContent())!)), (await lad.locator('footer p').textContent())!);
  const high = (await rows.first().boundingBox())!.height; await hand(page, at(px).locator('.chip b'), 2 * high); const lower = (Number(px.replaceAll(',', '')) - 0.2).toFixed(2); await page.keyboard.press('.'); await page.keyboard.press('.');
  want('a hand moves it to another price', await comes(page, async () => (await lad.locator('.row:has(.chip) .price').textContent())!.replaceAll(',', '') === lower), `${px} to ${await lad.locator('.row:has(.chip) .price').textContent()}`);
  await lad.locator('.list').focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); const cursor = await lad.locator('.row[data-at] .price').textContent(); await page.keyboard.press('s'); await beat(page);
  want('the arrow keys and S do the same', (await sends(page).textContent())!.includes(`Sell 100 at ${cursor}`), `${await sends(page).textContent()}`);
  // The rows at the ends may stand half out of view, and scrolling to one turns it into another.
  await rows.nth(Math.max(2, await rows.evaluateAll((all) => all.findIndex((r) => r.hasAttribute('data-last'))) - 3)).locator('.bid').click({ modifiers: ['Shift'] }); await beat(page);
  want('with Shift it is a stop', (await sends(page).textContent())!.startsWith('Buy 100 past'), `${await sends(page).textContent()}`);
  // The price may have carried it out of view.
  await lad.locator('.list').hover(); for (let i = 0; i < 12 && !await lad.locator('.chip').count(); i++) { await page.mouse.wheel(0, 100); await beat(page, 60); }
  await lad.locator('.row:has(.chip) .chip button').click(); await page.keyboard.press('.'); await page.keyboard.press('.');
  want('its cross takes an order away', await comes(page, async () => await lad.locator('.chip').count() === 0));
  await page.getByRole('button', { name: 'Centre on the last price' }).click();
  await beat(page); const under = await rows.evaluateAll((all) => all.findIndex((r) => r.hasAttribute('data-last'))) + deep, cheap = await price(under); await lad.getByRole('radio', { name: 'Sends' }).click(); await beat(page); await rows.nth(under).locator('.bid').click(); await page.keyboard.press('.'); await page.keyboard.press('.');
  want('a press sends at once when that is asked for', await comes(page, async () => await lad.locator('.chip').count() === 1), `${cheap}: ${await said(page)}`);
  await picture(page, 'ladder');
  await lad.locator('.list').focus(); await page.keyboard.press('Control+z');
  want('and undo turns that off without touching the order', await comes(page, async () => await lad.getByRole('radio', { name: 'Fills the ticket' }).getAttribute('aria-checked') === 'true' && await lad.locator('.chip').count() === 1));
  await page.context().close();
}

async function chart(): Promise<void> {
  const page = await open('the chart'); await page.keyboard.press('Space');
  const plot = body(page, 'GP').locator('.canvas'), b = (await plot.boundingBox())!;
  await page.mouse.move(b.x + 200, b.y + 120); await page.mouse.move(b.x + 220, b.y + 130); await page.locator('.at-this').click(); await beat(page);
  const choices = await page.locator('.listmenu .pick').allTextContents(); want('a plus sign beside the scale offers an order at that price', choices.length === 3 && choices[0]!.startsWith('Buy') && choices[1]!.startsWith('Sell') && choices[2]!.startsWith('Tell me'), choices.join(', '));
  await page.locator('.listmenu .pick').nth(1).click(); await beat(page);
  want('and writes it', /Sell 100 (at|past)/.test((await sends(page).textContent())!), `${await sends(page).textContent()}`);
  // A trade with both of its exits, from the command line, and then moved by hand.
  const now = number(await page.locator('.frame[data-kind=GP] .about .num').first().textContent()), at = (by: number) => (Math.round(now * (1 + by) * 10) / 10).toFixed(2);
  await ask(page, `B RELIANCE 80 EXIT ${at(-0.004)} TGT ${at(0.004)}`); await beat(page, 500);
  want('a whole trade can be typed, and nothing is sent by it', (await sends(page).textContent())!.startsWith('Buy 80 at market') && number(await value(field(page, 'Stop'))) === Number(at(-0.004)) && await page.locator('.level[data-kind=draft]').count() === 2);
  await hand(page, page.locator('.level[data-kind=draft]', { hasText: 'Stop' }).locator('b'), 24); await beat(page);
  const moved = number(await value(field(page, 'Stop'))); want('its stop can be drawn lower on the chart', moved < Number(at(-0.004)), `${at(-0.004)} to ${moved}`);
  await sends(page).focus(); await page.keyboard.press('Enter'); await beat(page); for (let i = 0; i < 3; i++) await body(page, 'POS').press('.');
  want('once it has traded, what is held and both exits are lines', await comes(page, async () => await page.locator('.level[data-kind=working]').count() === 2 && await page.locator('.level[data-kind=held]').count() === 1));
  await beat(page, 400); await hand(page, page.locator('.level[data-kind=working]', { hasText: 'Target' }).locator('b'), -20); await beat(page); for (let i = 0; i < 3; i++) await body(page, 'POS').press('.');
  await ask(page, 'FUNDS'); await ask(page, 'POS'); const target = body(page, 'POS').getByLabel(/^Target for/);
  want('a target that is dragged is the position’s own', await comes(page, async () => number(await value(target)) > Number(at(0.004))), `${at(0.004)} to ${await value(target)}`);
  await picture(page, 'chart');
  await page.context().close();
}

async function positions(): Promise<void> {
  const page = await open('positions', true), pos = body(page, 'POS'), row = (name: string) => pos.locator('.row', { hasText: name });
  await ask(page, 'B RELIANCE 100'); await beat(page); await page.keyboard.press('Enter'); await ask(page, 'S INFY 60'); await beat(page); await page.keyboard.press('Enter');
  want('two trades stand in the table', await comes(page, async () => await row('RELIANCE').count() === 1 && await row('INFY').count() === 1));
  const cut = await pos.locator('.row').first().evaluate((r) => [...r.children].some((c) => c.scrollWidth > c.clientWidth + 1)); want('every column fits', !cut && await pos.getByRole('button', { name: 'Reverse' }).first().isVisible());
  const now = number(await row('RELIANCE').locator('span:nth-child(5)').textContent()), stop = pos.getByLabel('Stop for RELIANCE™'), low = (Math.round(now * 9.95) / 10).toFixed(2);
  await stop.fill(low); await stop.press('Enter');
  want('a stop is typed in the row itself', await comes(page, async () => (await said(page))!.startsWith('The stop stands')) && await comes(page, async () => number(await value(stop)) === Number(low)), `${await said(page)}`);
  await stop.fill(String(now * 1.01 | 0)); await stop.press('Enter'); await beat(page);
  want('one on the wrong side is refused in words', (await said(page))!.includes('below') && number(await value(stop)) === Number(low), `${await said(page)}`);
  await row('RELIANCE').getByRole('button', { name: 'Deliver' }).click();
  want('shares can be kept past today', await comes(page, async () => (await pos.locator('.row', { hasText: '+100' }).count()) === 1 && (await said(page))!.includes('for delivery')), `${await said(page)}`);
  await row('INFY').getByRole('button', { name: 'Reverse' }).click(); await beat(page);
  want('Reverse writes twice as much the other way', (await sends(page).textContent())!.startsWith('Buy 120') && /leaves you long 60/.test((await thinks(page))!), `${await thinks(page)}`);
  await row('INFY').getByRole('button', { name: 'Exit', exact: true }).click(); want('Exit closes one', await comes(page, async () => (await row('INFY').textContent())!.includes('Closed')));
  await page.locator('.exit').click(); const asks = await page.locator('.exit').textContent(); await page.locator('.exit').click();
  want('Exit all asks once, and then closes the rest', asks === 'Exit 1?' && await comes(page, async () => await page.locator('.exit').count() === 0), asks!);
  await ask(page, 'CHG'); const note = body(page, 'CHG'); await note.locator('.sums').waitFor(); const sums = await note.locator('.sums div').evaluateAll((all) => all.map((d) => Number(d.querySelector('dd')!.textContent!.replaceAll(/[^\d.]/g, ''))));
  want('the contract note lists every trade, and adds up', await note.locator('.noted .row').count() === 4 && Math.abs(sums.slice(2, 8).reduce((a, b) => a + b, 0) - sums[8]!) < 0.005 && Math.abs(Math.abs(sums[1]! - sums[0]! - sums[8]!) - sums[9]!) < 0.005, sums.join(', '));
  await picture(page, 'positions');
  await page.context().close();
}

/** Every field, typed in at a person's pace while prices move. A field that is filled at one stroke hides what happens between two keys. */
async function typing(): Promise<void> {
  const page = await open('typing'), bad: string[] = [];
  const type = async (name: string, at: Locator, text: string, shows: string, end = 'Tab') => { await at.click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text, { delay: 130 }); const during = await value(at); await page.keyboard.press(end); if (during !== text || !await comes(page, async () => await value(at) === shows, 3000)) bad.push(`${name}: ${text} was ${during}, then ${await value(at)}`); };
  const last = number(await page.locator('.frame[data-kind=GP] .about .num').first().textContent()), near = (by: number) => (Math.round(last * by * 2) / 2 + 0.1).toFixed(1), shown = (n: string) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
  await type('shares', field(page, 'Shares'), '1250', '1,250');
  await body(page, 'TICKET').getByRole('radio', { name: 'Limit' }).click(); for (const [label, by] of [['Price', 0.99], ['Stop', 0.98], ['Target', 1.02]] as const) await type(label, field(page, label), near(by), shown(near(by)));
  want('the order is the one that was typed', (await sends(page).textContent())!.startsWith(`Buy 1,250 at ${shown(near(0.99))}`), `${await sends(page).textContent()}`);
  await page.keyboard.press('/'); await page.keyboard.type('B RELIANCE 100'); await page.keyboard.press('Enter'); await beat(page); await page.keyboard.press('Enter');
  const stop = page.getByLabel('Stop for RELIANCE™').first(); await ask(page, 'POS'); await page.keyboard.press('z'); await stop.waitFor(); await type('a position’s stop', stop, near(0.98), shown(near(0.98)), 'Enter');
  await page.keyboard.press('z'); await ask(page, 'LAD'); await beat(page); await type('the ladder’s shares', body(page, 'LAD').getByRole('textbox', { name: 'Shares' }), '350', '350');
  want('what is typed key by key stays as it is typed, whatever the market does', !bad.length, bad.join(' | '));
  await page.context().close();
}

const only = process.env['ONLY'];
await Promise.all(Object.entries({ ticket, ladder, chart, positions, typing }).filter(([name]) => !only || only === name).map(([name, run]) => run().catch((e: unknown) => { want(`${name} runs to its end`, false, e instanceof Error ? e.message.split('\n').slice(0, 14).join(' ') : String(e)); })));
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
