import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coming, happened, today, type Words } from '../src/desk/happened.ts';
import { order, trading, windowOn } from './help.ts';

const WORDS: Words = { named: (id) => `${id}™`, count: String, rupees: (n) => n.toFixed(2) };

test('the day is told from the clock and the account, in order, and every name wears its mark', async () => {
  const desk = trading('told'), { feed, broker, controls } = await windowOn(desk), told = () => happened(feed.clock().time, { day: feed.about.day, account: broker.account() }, WORDS);
  assert.deepEqual(told().map((h) => h.text), ['The pre-open auction began.', 'Trading opened.']);
  controls!.speed(0);
  await broker.place(order()); await broker.place(order({ instrument: 'ITC', type: 'limit', price: desk.feed.quote('ITC').bandLow })); controls!.step(10);
  const [bought, waits] = told().slice(-2).map((h) => h.text).sort();
  assert.match(bought!, /^Bought 100 RELIANCE™ at \d+\.\d\d\.$/);
  assert.match(waits!, /^Your order to buy 100 ITC™ at \d+\.\d\d is waiting\.$/);
  await broker.cancel(2); controls!.step(5);
  assert.ok(told().some((h) => h.text === 'Your order to buy 100 ITC™ was cancelled.'), told().map((h) => h.text).join('\n'));
  const all = told(); assert.deepEqual(all.map((h) => h.time), all.map((h) => h.time).sort((a, b) => a - b));
  assert.equal(all.filter((h) => h.mine).length, 2);

  while (feed.clock().time < broker.squareOff + 60) controls!.step(600);
  assert.ok(told().some((h) => /^Intraday trading ended, and the broker sold your 100 RELIANCE™ at /.test(h.text)));
});

test('an alert that rang is told once, in the place of the line or the level that rang it', async () => {
  const { feed, broker } = await windowOn(trading('rang')), day = feed.about.day, account = broker.account(), time = day[0]!.from + 2000, line = (id: number, text: string) => ({ id, time: time + id, source: 'wire' as const, text, instrument: 'ITC' });
  const news = [line(1, '{ITC} opens a plant.'), line(2, '{ITC} wins an order.')], causes = [{ of: 'level' as const, time, id: 'ITC', px: 30_500 }], lines = new Set(['ITC 30500']), rings = [{ key: 'a', time: time + 2, text: '{ITC} wins an order.', id: 'ITC', line: 2 }, { key: 'b', time, text: '{ITC} rose to your alert at ₹305.00.', id: 'ITC' }];
  const told = (more: object) => happened(time + 60, { day: [], account, news, causes, lines, ...more }, WORDS).map((h) => `${h.of}: ${h.text}`);
  const before = told({}); assert.equal(before.length, 3, before.join('\n'));
  assert.deepEqual(told({ rings, awaited: new Set(['ITC 30500']) }), ['alert: ITC™ rose to your alert at ₹305.00.', 'news: ITC™ opens a plant.', 'alert: ITC™ wins an order.']);
});

test('what is coming leaves the list as it comes', async () => {
  const { feed, broker, controls } = await windowOn(trading('coming')), next = () => coming(feed.clock().time, feed.about.day, broker.squareOff).map((h) => h.text);
  assert.deepEqual(next(), ['The broker closes what is left of intraday positions', 'Trading ends, and the closing auction begins', 'The closing auction sets the day’s last prices']);
  controls!.speed(0); controls!.step(25_000);
  assert.deepEqual(next(), []);
  assert.deepEqual(today('2026-02-01', [{ date: '2026-02-01', what: 'budget' }, { date: '2026-02-05', what: 'policy' }]), ['The budget is read today']);
});
