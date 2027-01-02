import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { join, MINUTES } from '../src/bars.ts';
import { makeDay } from '../src/day.ts';
import { COMPANIES, DAY_TICKS, gauge, HOURS, IndexDay, INDICES, levelOf, openHistory, RULESET, SERIES, VIX, VIX_AT, FIRST_INDEX } from '../src/index.ts';
import { CALM } from '../src/indices.ts';

const date = '2026-12-24', market = makeDay({ ruleset: RULESET, seed: 'indices', date, wire: 'normal' }, { checkpoints: false }), closes = market.view.instruments.map((i) => i.previousClose);
const trades = (c: number, since: number) => market.view.trades(COMPANIES[c]!.id, since);
/** One that follows the day in steps of its own, and one that is told of it when it is over. */
const followed = new IndexDay(date, closes, 1390), told = new IndexDay(date, closes, 1390);
for (const step of [700, 200, 1, 59, 3600, 7]) { market.step(step); followed.run(market.view.tick, trades); }
market.step(DAY_TICKS);
followed.run(DAY_TICKS, trades);
told.run(DAY_TICKS, trades);

test('the series are the fifty, the nine indices and the gauge, each by a name of its own', () => {
  assert.equal(SERIES.length, COMPANIES.length + INDICES.length + 1);
  assert.equal(new Set(SERIES.map((s) => s.id)).size, SERIES.length);
  assert.equal(SERIES[FIRST_INDEX]!.id, 'NIFTY');
  assert.equal(SERIES[VIX_AT], VIX);
});

test('an index has a bar for every minute, the same however the day was run, and ends where its members do', () => {
  for (const i of [...INDICES.keys(), INDICES.length]) {
    assert.deepEqual(followed.bars(i), told.bars(i));
    assert.equal(told.bars(i).length, MINUTES);
    for (const b of told.bars(i)) assert.ok(b.low <= Math.min(b.open, b.close) && b.high >= Math.max(b.open, b.close) && b.low > 0);
    assert.equal(told.bars(i).at(-1)!.close, told.last(i));
  }
  INDICES.forEach((x, i) => { assert.equal(told.last(i), levelOf(x, (c) => market.view.quote(COMPANIES[c]!.id).last)); assert.equal(told.before[i], levelOf(x, (c) => closes[c]!)); });
  assert.equal(join(told.bars(0)).volume, COMPANIES.reduce((sum, { id }) => sum + market.view.trades(id, 0).reduce((a, t) => a + t.qty, 0), 0));
});

test('the gauge rises on a fall, much more than it gives back on a rise, and comes back to calm', () => {
  assert.ok(CALM > 1200 && CALM < 1600, String(CALM));
  const day = (moved: number) => gauge(CALM, moved, 1) / CALM;
  assert.ok(day(-0.02) > 1.1 && day(-0.04) > 1.35 && day(-0.04) < 1.9, `${day(-0.02)} ${day(-0.04)}`);
  assert.ok(day(0.008) < 1 && day(0.008) > 0.9 && day(-0.008) - 1 > 0.02, `${day(0.008)} ${day(-0.008)}`);
  // After a shock it takes weeks to settle, and ends where it always does when usual days follow each other.
  let now = 3000;
  for (let i = 0; i < 400; i++) now = gauge(now, i % 2 ? 0.0085 : -0.0085, 1);
  assert.ok(Math.abs(now / CALM - 1) < 0.06, String(now));
  fc.assert(fc.property(fc.integer({ min: 300, max: 20_000 }), fc.double({ min: -0.2, max: 0.2, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (was, moved, gone) => { const is = gauge(was, moved, gone); return Number.isInteger(is) && is > 0 && is < 100_000; }));
});

test('indices and the gauge have a past, which ends where today’s previous close stands', () => {
  const history = openHistory('indices', date);
  for (const [i, { id }] of [...INDICES, VIX].entries()) {
    const days = history.days(id, 40), minutes = history.minutes(id, 2);
    assert.equal(days.length, 40);
    assert.equal(minutes.length, 2 * MINUTES);
    for (const b of [...days, ...minutes]) assert.ok(b.low <= Math.min(b.open, b.close) && b.high >= Math.max(b.open, b.close) && b.low > 0, `${id} ${JSON.stringify(b)}`);
    assert.equal(minutes.at(-1)!.close, days.at(-1)!.close, id);
    if (i < INDICES.length) assert.ok(Math.abs(days.at(-1)!.close - told.before[i]!) <= 5, id);
  }
  assert.equal(days250(history.days('INDIAVIX', 250)), true);
  assert.throws(() => history.days('NIFTYBEES', 1), RangeError);
  assert.equal(HOURS.opens, history.days('NIFTY', 1)[0]!.tick);
});
/** A year of the gauge stays where the real one lives, mostly between 9 and 30. */
const days250 = (all: { close: number }[]): boolean => all.filter((b) => b.close > 900 && b.close < 3200).length > 240;
