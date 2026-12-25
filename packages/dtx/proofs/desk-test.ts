/** Runs the market, its feed and its broker in a real browser's worker. Build first. Usage: node proofs/desk-test.ts [chromium|firefox|webkit] */
import { chromium, firefox, webkit } from 'playwright-core';
import type { Desk } from '../src/contract/connect.ts';
import type { Update } from '../src/contract/feed.ts';
import { serve } from './serve.ts';

const engine = process.argv[2] ?? 'chromium', { url, close } = serve(), path = process.env[`${engine.toUpperCase()}_PATH`];
const browser = await ({ chromium, firefox, webkit }[engine]!).launch(path ? { executablePath: path } : {}), page = await browser.newPage();
let missed = 0;
const want = (name: string, ok: boolean, text: string) => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}: ${text}`); if (!ok) missed++; };
page.on('pageerror', (e) => { want('no errors', false, e.message); });
await page.goto(`${url}/proofs/desk.html`);

const saw = await page.evaluate(async () => {
  const { desk: { feed, broker, controls }, took } = await (globalThis as unknown as { opening: Promise<{ desk: Desk; took: number }> }).opening;
  const heard: Update[] = [], wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), id = 'RELIANCE';
  const timed = async <T>(f: () => Promise<T>) => { const from = performance.now(), value = await f(); return { value, ms: performance.now() - from }; };
  controls!.step(1200);
  feed.subscribe({ ids: [id], quote: true, depth: 20, trades: true, bars: '5m' }, (u) => { heard.push(...u); });
  // Its answer comes when the twenty minutes have been run, so the charts are timed alone.
  await broker.margin([]);
  const chart = await timed(() => feed.candles(id, '5m', 0, Infinity)), days = await timed(() => feed.candles(id, '1d', 0, Infinity));
  const ack = await timed(() => broker.place({ instrument: id, side: 'buy', product: 'intraday', type: 'market', qty: 100, validity: 'day' }));
  const sent = broker.account().orders[0]!.state;
  await wait(2500);
  const order = broker.account().orders[0]!, before = feed.clock().time;
  controls!.speed(120);
  let frames = 0; const stop = feed.onClock(() => { frames++; });
  await wait(2000);
  stop(); controls!.speed(0);
  return {
    took, instruments: feed.about.instruments.length, chart: { bars: chart.value.length, ms: chart.ms }, days: { bars: days.value.length, ms: days.ms }, ack: ack.ms, sent, state: order.state, average: order.average,
    kinds: [...new Set(heard.map((u) => u.kind))].sort(), ran: feed.clock().time - before, frames,
  };
});
want('a day opens in a thread of its own', saw.instruments > 50, `${saw.instruments} instruments in ${saw.took.toFixed(0)} ms`);
want('a pane hears all four kinds', saw.kinds.join() === 'bar,depth,quote,trades', saw.kinds.join(', '));
want('charts reach back', saw.chart.bars > 30 * 75 && saw.days.bars === 501, `${saw.chart.bars} five-minute bars in ${saw.chart.ms.toFixed(0)} ms, ${saw.days.bars} days in ${saw.days.ms.toFixed(0)} ms`);
want('an order is sent, and then trades', saw.sent === 'sent' && saw.state === 'filled', `answered in ${saw.ack.toFixed(1)} ms, filled at ₹${(saw.average / 100).toFixed(2)}`);
want('the clock can be turned up', saw.ran > 100, `${saw.ran} market seconds in 2 real ones at 120 to 1, in ${saw.frames} messages`);
await browser.close();
close();
if (missed) process.exit(1);
