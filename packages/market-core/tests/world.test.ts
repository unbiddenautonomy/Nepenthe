import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, MinuteBars, MINUTES, minuteOf } from '../src/bars.ts';
import { makeDay } from '../src/day.ts';
import { DAY_TICKS, HOURS, openHistory, RULESET } from '../src/index.ts';
import { listFor } from '../src/listing.ts';
import { exp } from '../src/maths.ts';
import { COMPANIES, LEVELS_ON, tickSize, tickSizeDay } from '../src/rulebook.ts';
import { Tides } from '../src/world/tides.ts';
import { World } from '../src/world/world.ts';

const TODAY = '2026-12-24', mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const link = (x: number[], y: number[]) => { const a = mean(x), b = mean(y), of = (p: number[], q: number[], m: number, n: number) => mean(p.map((v, i) => (v - m) * (q[i]! - n))); return of(x, y, a, b) / Math.sqrt(of(x, x, a, a) * of(y, y, b, b)); };

test('every company passes through its known level, on the day the levels are from', () => {
  const world = new World('levels'), place = world.placeOf(LEVELS_ON);
  COMPANIES.forEach((c, i) => assert.ok(Math.abs(world.worth(i, place, 'closes') / c.level - 1) < 1e-9));
});

test('a date is the same however the world came to it, and another seed is another world', () => {
  const near = new World('order'), far = new World('order'), other = new World('other'), place = near.placeOf(TODAY);
  far.session(far.placeOf('2027-12-01'));
  for (const at of [place, 3, place - 400]) assert.deepEqual(near.session(at), far.session(at));
  assert.notEqual(near.worth(0, place, 'opens'), other.worth(0, place, 'opens'));
});

test('the live day follows the world, second by second, and ends where the next one starts from', () => {
  const world = new World('live'), place = world.placeOf(TODAY), { news, storm } = world.session(place), { plan } = listFor(world, TODAY), tides = new Tides(plan);
  for (let tick = 0; tick < DAY_TICKS; tick++) tides.act(tick);
  assert.ok(news.length > 0);
  COMPANIES.forEach((_, i) => {
    const learned = news.reduce((a, n) => a + (n.company === i ? n.truth * storm : 0), 0);
    assert.ok(Math.abs(tides.worth[i]! * exp(learned) / world.worth(i, place, 'closes') - 1) < 1e-9);
  });
});

test('for all fifty companies, history closes where the day’s previous close stands', () => {
  for (const [seed, date] of [['join', TODAY], ['join', '2027-03-01'], ['joined', '2026-02-01']] as const) {
    const history = openHistory(seed, date), { instruments } = makeDay({ ruleset: RULESET, seed, date, wire: 'normal' }, { crowd: null }).view;
    for (const { id, previousClose } of instruments) {
      assert.equal(history.minutes(id, 1).at(-1)!.close, previousClose);
      assert.equal(history.days(id, 1)[0]!.close, previousClose);
    }
  }
});

test('history holds two years of days and thirty sessions of minutes, in order, and every bar is a possible one', () => {
  const history = openHistory('bars', TODAY), days = history.days('RELIANCE', 500), minutes = history.minutes('RELIANCE', 30);
  assert.deepEqual([days.length, minutes.length, days.at(-1)!.date, days[0]!.date < '2025-01-01'], [500, 30 * MINUTES, '2026-12-23', true]);
  for (const bars of [days, minutes]) bars.forEach((b, i) => {
    const last = bars[i - 1];
    assert.ok(b.low <= Math.min(b.open, b.close) && b.high >= Math.max(b.open, b.close) && b.low > 0 && b.volume > 0 && Number.isInteger(b.volume));
    assert.ok(!last || last.date < b.date || (last.date === b.date && last.tick < b.tick));
  });
  // A session keeps its open and its close when it grows too old for its minutes.
  assert.deepEqual(days.slice(-30), Array.from({ length: 30 }, (_, i) => join(minutes.slice(i * MINUTES, (i + 1) * MINUTES))));
  const later = openHistory('bars', '2027-02-10').days('RELIANCE', 60), pair = later.flatMap((b) => days.filter((d) => d.date === b.date).map((d) => [d, b] as const));
  assert.ok(pair.length > 20 && pair.every(([d, b]) => d.open === b.open && d.close === b.close));
  assert.deepEqual(openHistory('bars', TODAY).minutes('TITAN', 0), []);
  for (const bad of [() => history.minutes('RELIANCE', 31), () => history.days('NOBODY', 1), () => history.days('TITAN', -1)]) assert.throws(bad, RangeError);
});

test('prices keep to the tick that the last close of the month before sets', () => {
  const world = new World('ticks'), { listed } = listFor(world, TODAY), sets = world.placeOf(tickSizeDay(TODAY));
  assert.equal(tickSizeDay(TODAY), '2026-11-30');
  listed.forEach((l, i) => assert.equal(l.tick, tickSize('shares', world.worth(i, sets, 'closes'))));
  const { minutes } = openHistory('ticks', TODAY);
  for (const { id, tick } of listed) for (const b of minutes(id, 1)) assert.ok([b.open, b.high, b.low, b.close].every((px) => px % tick === 0));
});

test('the exchange has to be open, not too far off, and to have a yesterday', () => {
  const open = (date: string) => makeDay({ ruleset: RULESET, seed: 'shut', date, wire: 'normal' }, { crowd: null });
  for (const bad of ['2026-12-25', '2026-12-26', '2023-05-05', '2024-01-01', '9999-01-04', 'today']) assert.throws(() => open(bad), RangeError, bad);
  assert.equal(open('2024-01-02').view.date, '2024-01-02');
});

test('trades become minutes, and the auctions count in the first and the last', () => {
  assert.deepEqual([HOURS.preOpen.matches, HOURS.opens, HOURS.opens + 59, HOURS.opens + 60, HOURS.closes - 1, HOURS.closing.matches].map(minuteOf), [0, 0, 0, 1, MINUTES - 1, MINUTES - 1]);
  const made = new MinuteBars(TODAY);
  made.add(HOURS.preOpen.matches, 100, 5); made.add(HOURS.opens + 3, 104, 1); made.add(HOURS.opens + 59, 98, 2); made.add(HOURS.opens + 200, 99, 4);
  assert.deepEqual(made.bars, [{ date: TODAY, tick: HOURS.opens, open: 100, high: 104, low: 98, close: 98, volume: 8 }, { date: TODAY, tick: HOURS.opens + 180, open: 99, high: 99, low: 99, close: 99, volume: 4 }]);
});

test('days move as far as each company does, together with its market and its industry, and rough days follow falls', () => {
  const SEEDS = 12, moves: number[][] = COMPANIES.map(() => []), nights: number[][] = COMPANIES.map(() => []), index: number[] = [], rougher: number[] = [], size: number[][] = [];
  const weights = COMPANIES.reduce((a, c) => a + c.weight, 0);
  for (let n = 0; n < SEEDS; n++) {
    const world = new World(`moves-${n}`), last = world.placeOf(LEVELS_ON), sizes: number[] = [];
    for (let at = 1; at < last; at++) {
      const before = world.session(at - 1), s = world.session(at);
      const day = COMPANIES.map((_, i) => s.closes[i]! - before.closes[i]!), whole = day.reduce((a, m, i) => a + m * COMPANIES[i]!.weight, 0) / weights;
      day.forEach((m, i) => { moves[i]!.push(m); nights[i]!.push(s.opens[i]! - before.closes[i]!); });
      index.push(whole); sizes.push(Math.abs(whole)); rougher.push(world.session(at + 1).storm - s.storm);
    }
    size.push(sizes);
  }
  const spread = (x: number[]) => Math.sqrt(mean(x.map((v) => v * v)));
  const usual = mean(COMPANIES.map((c, i) => spread(moves[i]!) / c.volatility));
  assert.ok(Math.abs(usual - 1) < 0.12, `${usual} of each company's usual day`);
  const night = mean(COMPANIES.map((_, i) => (spread(nights[i]!) / spread(moves[i]!)) ** 2));
  assert.ok(night > 0.15 && night < 0.4, `${night} of the variance is overnight`);
  assert.ok(spread(index) > 0.006 && spread(index) < 0.01, `the index moves ${spread(index)} a day`);
  const inside: number[] = [], across: number[] = [];
  for (let i = 0; i < COMPANIES.length; i++) for (let j = i + 1; j < COMPANIES.length; j++) (COMPANIES[i]!.industry === COMPANIES[j]!.industry ? inside : across).push(link(moves[i]!, moves[j]!));
  assert.ok(mean(inside) - mean(across) > 0.15 && mean(across) > 0.05, `${mean(inside)} inside an industry and ${mean(across)} across`);
  assert.ok(link(index, rougher) < -0.1, `${link(index, rougher)} between a day's move and how much rougher the next is`);
  const lasting = mean(size.map((x) => link(x.slice(0, -5), x.slice(5))));
  assert.ok(lasting > 0.05, `${lasting} between a day's size and that of a week later`);
});
