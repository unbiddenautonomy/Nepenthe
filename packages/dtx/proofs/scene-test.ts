/**
 * Plays scenes in a real browser. First the same orders on the same ticks in the page's own thread and here, which must come to the same
 * score and medal in every engine. Then as a visitor would: the card before, the goal while it runs, the card at the end, and the way
 * back to free play, on a laptop and on a phone. Build first.
 * Usage: node proofs/scene-test.ts [chromium|firefox|webkit] [folder for pictures]
 */
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';
import { tickAt } from '@nepenthe/market-core';
import { BOTS, play } from '../scripts/scenes.ts';
import type { Opened } from '../src/open.ts';
import { SCENES } from '../src/market/scenes.ts';
import { beenHere } from './been.ts';
import { serve } from './serve.ts';

const [engine = 'chromium', pictures] = process.argv.slice(2), path = process.env[`${engine.toUpperCase()}_PATH`], { url, close } = serve();
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {});
let missed = 0;
const want = (name: string, ok: boolean, text = '') => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}${text && `: ${text}`}`); if (!ok) missed++; };

async function open(name: string, more: BrowserContextOptions = {}, at = '/index.html'): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...more })).newPage();
  await beenHere(page);
  page.setDefaultTimeout(engine === 'webkit' ? 25_000 : 10_000);
  page.on('pageerror', (e) => { want(`${name} runs without an error`, false, e.message); });
  await page.goto(`${url}${at}`);
  return page;
}
const text = async (page: Page, at: string) => ((await page.locator(at).first().textContent()) ?? '').trim(), beat = (page: Page, ms = 250) => page.waitForTimeout(ms), picture = async (page: Page, name: string) => { if (pictures) await page.screenshot({ path: `${pictures}/${name}.png` }); };
const until = (page: Page, is: (arg: string) => boolean, arg = '', ms = 20_000) => page.waitForFunction(is, arg, { timeout: ms }).then(() => true, () => false);
const seconds = (t: string) => { const [h = 0, m = 0, s = 0] = t.split(':').map(Number); return h * 3600 + m * 60 + s; }, clock = async (page: Page) => seconds(await text(page, '.clock time'));

/** The best simple trader of each scene plays its first day here, and the page is given the same orders. */
async function same(): Promise<void> {
  const page = await open('the thread', {}, '/proofs/scene.html'), plays: Record<string, string> = { 'trade-the-number': 'reads both', 'true-or-false': 'weighs the source, then trades the word', 'the-opening-drive': 'follows the strongest' };
  await page.waitForFunction(() => 'openSimulated' in globalThis);
  for (const s of SCENES) {
    const here = play(s, s.takes[0]!, BOTS[s.id]![plays[s.id]!]!), { fills, funds } = here.broker.account();
    const there = await page.evaluate(async ({ id, asked, from, to }) => {
      const { play, controls, broker, close } = await (globalThis as unknown as { openSimulated: (o: { scene: string; take: number }) => Promise<Opened> }).openSimulated({ scene: id, take: 0 });
      const comes = (state: string) => new Promise<void>((done) => { if (play!.standing().state === state) done(); else { const stop = play!.onStanding((n) => { if (n.state === state) { stop(); done(); } }); } });
      controls!.speed(0);
      await comes('ready');
      play!.begin();
      let tick = from;
      for (const { tick: at, question: q } of asked) { if (at > tick) controls!.step(at - tick); tick = at; if (q.kind === 'place') void broker.place(q.order); }
      controls!.step(to - tick);
      await comes('over');
      // Once its answer is here, everything before it has been told.
      await broker.margin([]);
      const { fills, funds } = broker.account(), { measured: _, ...end } = play!.standing();
      close();
      return { end, fills, funds };
    }, { id: s.id, asked: structuredClone(here.asked), from: tickAt(s.from), to: tickAt(s.to) });
    want(`${s.title} comes out the same here and in the page`, JSON.stringify([there.end, there.fills, there.funds]) === JSON.stringify([here.session.standing(), fills, funds]) && there.end.medal === 3, `₹${Math.round(there.end.score / 100)} from ${fills.length} trades, medal ${there.end.medal}`);
  }
  await page.context().close();
}

async function laptop(): Promise<void> {
  const page = await open('the desk'), names = () => page.locator('.watch [data-row]').evaluateAll((all) => all.map((e) => e.getAttribute('data-row'))), focus = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  await page.locator('.frame').first().waitFor();
  await until(page, () => (document.querySelector('.clock time')?.textContent ?? '') >= '10:00:00');
  await page.keyboard.press('8');
  want('Play lists the scenes', await page.locator('.scene').count() === SCENES.length && (await page.locator('.scene h3').allTextContents()).join() === SCENES.map((s) => s.title).join());
  await picture(page, 'scenes');
  const left = await clock(page);
  await page.locator('[data-scene=true-or-false] .go').click(); await page.locator('.brief').waitFor();
  const story = await text(page, '.brief');
  want('a card says what it is about, what to do and what each medal asks for', /Three stories/.test(story) && /Go with the stories/.test(story) && ['Bronze', 'Silver', 'Gold'].every((name, i) => story.includes(`${name}₹${SCENES.find((s) => s.id === 'true-or-false')!.takes[0]!.medals[i]!.toLocaleString('en-IN')}`)) && /loss of ₹25,000/.test(story));
  want('the strip says that this is a scene', await text(page, '.mode') === 'Scene');
  want('the card has the keyboard', (await focus()).startsWith('Start'), await focus());
  await picture(page, 'brief');
  await page.keyboard.press('b'); await beat(page, 100);
  want('and the desk behind it has no keys', (await focus()).startsWith('Start'));
  await page.keyboard.press('Escape'); await page.locator('.brief').waitFor({ state: 'detached' });
  want('Escape goes back to free play', await until(page, () => document.querySelector('.mode')?.textContent === 'Free'));
  await beat(page, 600);
  const now = await clock(page);
  want('which waited where it was, and goes on', now >= left && now < left + 900, `${left} then ${now}`);

  await page.keyboard.press('/'); await page.keyboard.type('SCENE'); await page.keyboard.press('Enter');
  await page.locator('[data-scene=true-or-false] .go').click(); await page.locator('.brief').waitFor();
  // Pressed at once, so it has to begin by itself when the morning has been played.
  await page.keyboard.press('Enter'); await page.locator('.brief').waitFor({ state: 'detached' });
  want('Enter starts it, as soon as it is set', (await text(page, '.clock time')).startsWith('10:00:'), await text(page, '.clock time'));
  want('the watchlist is on the scene’s names, and the chart on the first of them', (await names()).join() === 'TRENT,TATASTEEL,SUNPHARMA' && (await text(page, '.frame[data-kind=GP] .about')).startsWith('TRENT'), (await names()).join());
  want('the timeline has the scene’s minutes and no more', (await page.locator('.lanes .half').allTextContents()).filter(Boolean).join() === '10:00,10:05,10:10,10:15,10:20,10:25');
  want('it runs no faster than the scene does', Number((await text(page, '.pace b')).replace('×', '')) <= 5, await text(page, '.pace b'));
  await page.locator('.pace').click();
  want('and may only be slowed', (await page.locator('.panel [role=menuitemradio]').allTextContents()).every((t) => !/20×|60×|120×/.test(t)));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  for (let i = 0; i < 130 && !(await page.locator('.flash').count()); i++) await page.keyboard.press('.');
  const line = await text(page, '.flash');
  want('a headline stands over the desk, with who says so', line.startsWith('Talk10:02:0') && line.includes('Big talk in TRENT™.'), line);
  want('and is called out below as well', (await text(page, '.callout [role=status]')).startsWith('Big talk in TRENT™'));
  await picture(page, 'headline');
  await page.locator('.flash .tool').click();
  want('it can be put away', await page.locator('.flash').count() === 0);
  await page.keyboard.press('Space'); await page.keyboard.press('b'); await page.keyboard.press('Enter');
  want('orders go in while it is on', await until(page, () => /TRENT™\s*\+100/.test(document.querySelector('.blotter')?.textContent ?? '')));
  await until(page, () => document.querySelector('.meter .change')?.textContent !== '₹0');
  await page.locator('.meter').click(); await page.locator('.goalpanel').waitFor();
  want('the meter tells the goal again', (await text(page, '.goalpanel')).includes('Go with the stories') && /^2[34]:\d\d$/.test(await text(page, '.meter .left')), await text(page, '.meter .left'));
  await page.locator('.goalpanel .plain').click(); await page.locator('.ending').waitFor();
  const end = await text(page, '.ending');
  want('the end says what it came to, and gives nothing away before the questions', /You finished early/.test(end) && /after every charge/.test(end) && !/never real/.test(end) && /Orders filled1/.test(end) && /Played once/.test(end), end.slice(0, 90));
  await picture(page, 'end');
  await page.getByRole('button', { name: 'See the desk' }).click();
  await page.locator('.ticket .send').click();
  want('nothing can be sent after the end', await until(page, () => /session has ended/.test(document.querySelector('.ticket')?.textContent ?? '')));
  await page.locator('.meter').click();
  await page.getByRole('button', { name: 'Play another day' }).click(); await page.locator('.brief').waitFor();
  await until(page, () => document.querySelector('.watch [data-row]')?.getAttribute('data-row') === 'TECHM');
  want('another go is another day', (await names()).join() === 'TECHM,BHARTIARTL,M&M', (await names()).join());
  await page.getByRole('button', { name: 'Back to the market' }).click();
  await until(page, () => document.querySelector('.mode')?.textContent === 'Free');
  await page.keyboard.press('8');
  want('free play has its own names again, and the list keeps the best', (await text(page, '[data-scene=true-or-false]')).includes('Best'));
  await page.keyboard.press('1');
  want('with every name on its watchlist', (await names()).length > 20 && !(await text(page, '.watch')).includes('This scene'));
  await page.reload(); await page.locator('.frame').first().waitFor(); await page.keyboard.press('8');
  want('and keeps it for the next visit', (await text(page, '[data-scene=true-or-false]')).includes('Best'));
  await page.context().close();
}

async function phone(): Promise<void> {
  const page = await open('the phone', { viewport: { width: 390, height: 780 }, hasTouch: true, ...(engine === 'firefox' ? {} : { isMobile: true }) });
  const small = (of: string) => page.locator(of).evaluateAll((all) => all.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map((e) => e.textContent)), wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.locator('.phone').waitFor();
  await page.getByRole('tab', { name: 'Play' }).click();
  want('the phone lists the scenes', await page.locator('.scene').count() === SCENES.length && !(await small('.scene button')).length && await wide() <= 0);
  await page.locator('[data-scene=the-opening-drive] .go').click(); await page.locator('.brief').waitFor();
  want('the card fits it, with Start in reach', await page.locator('.brief .main').evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.width > innerWidth * 0.8; }) && !(await small('.brief button')).length && await wide() <= 0);
  await page.locator('.brief .main').click(); await page.locator('.brief').waitFor({ state: 'detached' });
  want('it begins at the list of names, where the drive is to be found', (await page.locator('.name-row .name').allTextContents()).join() === 'ICICIBANK™,SBIN™,MARUTI™,LT™,ITC™', (await page.locator('.name-row .name').allTextContents()).join());
  want('the goal stands under the time', await page.locator('.meter').evaluate((e) => e.getBoundingClientRect().height >= 44) && /^2[12]:\d\d$/.test(await text(page, '.meter .left')), await text(page, '.meter .left'));
  await picture(page, 'phone-scene');
  await page.locator('.meter').click(); await page.locator('.goalpanel').waitFor();
  want('and tells itself in full', !(await small('.goalpanel button')).length && await page.locator('.goalpanel').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  await page.locator('.goalpanel .plain').click(); await page.locator('.ending').waitFor(); await beat(page, 400);
  want('the end fits it too', !(await small('.ending button')).length && await wide() <= 0 && await page.locator('.ending .main').textContent() === 'Open the X-ray');
  await picture(page, 'phone-end');
  await page.getByRole('button', { name: 'Back to the market' }).click();
  want('and leads back to free play', await until(page, () => document.querySelectorAll('.meter').length === 0 && !!document.querySelector('.phone .name')));
  await page.context().close();
}

// Each on a page of its own, one after another, because a scene runs a market beside the one that waits.
for (const part of [same, laptop, phone]) await part().catch((e: unknown) => { want(`${part.name} plays to its end`, false, e instanceof Error ? e.message.split('\n')[0] : String(e)); });
await browser.close();
close();
if (missed) { console.log(`${missed} missed`); process.exit(1); }
