import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { MINUTE, MINUTES, type Bar } from '../src/bars.ts';
import { tradingDay } from '../src/calendar.ts';
import { makeDay } from '../src/day.ts';
import { COMPANIES, COUNTED, DAY_TICKS, doneIn, FIRST_INDEX, gaugeBar, GhostRecord, HALVES, HOURS, indexBar, INDICES, join, levelOf, MinuteBars, nameOf, openHistory, packDays, packMinutes, RULESET, SESSIONS, unpackMinutes, VIX_AT, type Kept, type Minutes } from '../src/index.ts';
import { Reader, Sizes, Writer } from '../src/record/bits.ts';
import { minutesIn, tickOn } from '../src/world/history.ts';
import { worldOf } from '../src/world/world.ts';

test('numbers come back as they were written, whatever their size', () => {
  fc.assert(fc.property(fc.array(fc.oneof(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -(2 ** 40), max: 2 ** 40 }), fc.integer({ min: -1000, max: 1e6 })), { maxLength: 300 }), (all) => {
    const to = new Writer(), wrote = new Sizes(), read = new Sizes();
    for (const n of all) { to.turn(n, wrote); to.bits(Math.abs(n) % 32, 5); }
    const from = new Reader(to.done());
    for (const n of all) { assert.equal(from.turned(read), n === 0 ? 0 : n); assert.equal(from.bits(5), Math.abs(n) % 32); }
  }), { numRuns: 300 });
  assert.throws(() => new Writer().put(-1, new Sizes()), RangeError);
  assert.throws(() => new Writer().put(0.5, new Sizes()), RangeError);
  assert.throws(() => new Reader(new Uint8Array(2)).bits(17), /too soon/);
});

/** Bars of any shape, some minutes without one. */
const session = fc.record({ gone: fc.uniqueArray(fc.integer({ min: 0, max: MINUTES - 1 }), { maxLength: 40 }), tick: fc.constantFrom(1, 5, 10, 50, 100, 500), bars: fc.array(fc.tuple(fc.integer({ min: 100, max: 9000 }), fc.nat(40), fc.nat(40), fc.nat(40), fc.nat(5_000_000)), { minLength: MINUTES, maxLength: MINUTES }) });
test('any minutes come back as they were written, with the gaps where nobody traded', () => {
  fc.assert(fc.property(fc.array(session, { minLength: 1, maxLength: 4 }), (all) => {
    let date = '2026-12-28';
    const sessions = all.map(({ gone, tick, bars }): Minutes => { date = tradingDay(date, 1); return { date, tick, bars: bars.flatMap(([at, body, over, under, volume], i): Bar[] => (gone.includes(i) ? [] : [{ date, tick: HOURS.opens + i * MINUTE, open: at * tick, close: (at + body) * tick, high: (at + body + over) * tick, low: Math.max(1, at - under) * tick, volume }])) }; });
    assert.deepEqual(unpackMinutes(packMinutes(RULESET, sessions)), { ruleset: RULESET, sessions });
  }), { numRuns: 30 });
});

/** A record of days that were only drawn, which takes no time to make. */
const world = worldOf('a record'), FIRST = world.placeOf('2026-12-01'), DAYS = 40, drawn = Array.from({ length: DAYS }, (_, i) => COMPANIES.map((_, c) => minutesIn(world, FIRST + i, c)));
/** The fifty's bars with those of the indices and the gauge behind them. */
const seriesOf = (all: Bar[]): Bar[] => { const indices = INDICES.map((x) => indexBar(x, (c) => all[c]!)); return [...all, ...indices, gaugeBar(1400, indices[0]!.open, indices[0]!)]; };
const kept = drawn.map((all, i): Kept => { const { date } = world.session(FIRST + i); return { date, hash: (i * 7919).toString(16).padStart(16, '0'), ticks: COMPANIES.map((_, c) => tickOn(world, FIRST + i, c)), bars: seriesOf(all.map((b) => join(b))), evening: { date, flows: { foreign: { bought: 12_345_678_901_234 + i, sold: 5 }, domestic: { bought: 0, sold: 99 * i } }, blocks: i % 3 ? [] : [{ ticker: 'TCS', qty: 1_200_000, px: 300_005 }], delivered: COMPANIES.map(({ id }, c) => ({ ticker: id, share: (c * i) % 101 / 100 })) }, marks: Array.from({ length: HALVES }, (_, h) => ({ up: (i + h) % 51, above: i % 51, apart: (80 + h * 7 + i) / 100, together: (i - h) / 100, spread: (90 + h) / 100, depth: (110 - i) / 100 })) }; });
const before = COMPANIES.map((_, c) => minutesIn(world, FIRST - 1, c).at(-1)!.close), usual = COMPANIES.map((_, c) => Array.from({ length: HALVES }, (_, h) => ({ spread: 10 + h / 10, depth: 1000 * c + h }))), done = COMPANIES.map((_, c) => COUNTED.map((by) => (by * 20 + c) / 10_000)), stood = [...before, ...INDICES.map((x) => levelOf(x, (c) => before[c]!)), 1390], bytes = packDays('a record', RULESET, stood, usual, done, kept);

test('a record gives back its days, its evenings, and the closes that each next day opens from', () => {
  const record = new GhostRecord(bytes);
  assert.deepEqual([record.seed, record.ruleset, record.dates.length], ['a record', RULESET, DAYS]);
  for (const k of kept) { assert.deepEqual(record.evening(k.date), k.evening); assert.deepEqual(record.marks(tradingDay(k.date, 1), 1), [k.marks]); assert.equal(record.hash(k.date), k.hash); k.bars.forEach((b, c) => assert.deepEqual(record.day(k.date, c), b)); }
  assert.deepEqual(record.closes(kept[0]!.date), before);
  assert.deepEqual(record.closes(kept[9]!.date), kept[8]!.bars.slice(0, FIRST_INDEX).map((b) => b.close));
  assert.deepEqual([record.usual, record.done], [usual, done]);
  assert.deepEqual([record.marks(kept[0]!.date, 5), record.marks(kept[9]!.date, 5)], [[], kept.slice(4, 9).map((k) => k.marks)]);
  const after = tradingDay(kept.at(-1)!.date, 1);
  assert.deepEqual(record.closes(after), kept.at(-1)!.bars.slice(0, FIRST_INDEX).map((b) => b.close));
  assert.equal(record.closes(tradingDay(after, 1)), undefined);
  assert.equal(record.closes(tradingDay(kept[0]!.date, -1)), undefined);
});

test('minutes come in files of their own, and history takes what has arrived', () => {
  const record = new GhostRecord(bytes), { date } = kept[35]!, file = (block: number) => packMinutes(RULESET, kept.slice(block * SESSIONS, (block + 1) * SESSIONS).map((k, i) => ({ date: k.date, tick: k.ticks[4]!, bars: drawn[block * SESSIONS + i]![4]! })));
  assert.deepEqual(record.missing(4, date, 30), [nameOf(4, 0), nameOf(4, 1)]);
  assert.deepEqual(record.missing(4, date, 5), [nameOf(4, 1)]);
  assert.deepEqual(record.missing(4, kept[0]!.date, 30), []);
  assert.equal(record.minutes(kept[3]!.date, 4), undefined);
  record.add(nameOf(4, 0), file(0));
  record.add(nameOf(4, 1), file(1));
  assert.deepEqual(record.missing(4, date, 30), []);
  for (const i of [3, 31]) assert.deepEqual(record.minutes(kept[i]!.date, 4), drawn[i]![4]);
  assert.throws(() => record.add(nameOf(4, 2), packMinutes(RULESET - 1, [{ date, tick: 5, bars: drawn[0]![0]! }])), /ruleset/);
  // The gauge asks for the minutes of the first index, and is worked out from them.
  assert.deepEqual(record.missing(VIX_AT, date, 5), [nameOf(FIRST_INDEX, 1)]);
  const index = drawn.slice(SESSIONS).map((d) => Array.from({ length: MINUTES }, (_, i) => indexBar(INDICES[0]!, (c) => d[c]![i]!)));
  record.add(nameOf(FIRST_INDEX, 1), packMinutes(RULESET, index.map((bars, i) => ({ date: kept[SESSIONS + i]!.date, tick: 5, bars }))));
  assert.deepEqual(record.minutes(date, FIRST_INDEX), index[5]);
  assert.deepEqual(record.minutes(date, VIX_AT), index[5]!.map((b) => gaugeBar(kept[34]!.bars[VIX_AT]!.close, kept[34]!.bars[FIRST_INDEX]!.close, b)));
  // The record is of another world here, so what comes from it can be told from what is drawn.
  const history = openHistory('elsewhere', date, record), { id } = COMPANIES[4]!;
  assert.deepEqual(history.minutes(id, 5), drawn.slice(30, 35).flatMap((d) => d[4]!));
  assert.deepEqual(history.days(id, 36).slice(1), kept.slice(0, 35).map((k) => k.bars[4]!));
  assert.deepEqual(history.days(id, 36)[0], openHistory('elsewhere', date).days(id, 36)[0]);
});

test('a day opens from where the one before it closed, and its last bar ends where the exchange says it did', () => {
  const names = ['ITC', 'SBIN'], first = makeDay({ ruleset: RULESET, seed: 'two days', date: '2026-12-30', wire: 'normal' }, { companies: names, checkpoints: false });
  assert.equal(first.view.evening(), undefined);
  first.step(DAY_TICKS);
  const last = names.map((id) => first.view.quote(id).last), closes = COMPANIES.map((c) => (names.includes(c.id) ? last[names.indexOf(c.id)]! : c.level));
  names.forEach((id, i) => { const bars = new MinuteBars('2026-12-30'); for (const t of first.view.trades(id, 0)) bars.add(t.tick, t.px, t.qty); assert.equal(bars.bars.at(-1)!.close, last[i]); });
  const next = (from?: readonly number[]) => { const m = makeDay({ ruleset: RULESET, seed: 'two days', date: '2026-12-31', wire: 'normal', ...(from ? { closes: from } : {}) }, { companies: names, checkpoints: false }); m.step(8000); return m; }, second = next(closes);
  assert.deepEqual(names.map((id) => second.view.quote(id).previousClose), last);
  assert.equal(second.hash(), next(closes).hash());
  assert.notEqual(second.hash(), next().hash());
  assert.equal(second.fork(4000).view.quote('ITC').previousClose, last[0]);
  assert.throws(() => next([1, 2]), /whole prices/);
  assert.throws(() => next(closes.map(() => 1.5)), /whole prices/);
});

test('the evening’s papers are out once the day is, and add up', () => {
  const m = makeDay({ ruleset: RULESET, seed: 'papers', date: '2026-12-30', wire: 'normal' }, { companies: ['HDFCBANK', 'TCS'], checkpoints: false });
  m.step(HOURS.closing.ends - 1);
  assert.equal(m.view.evening(), undefined);
  m.step(DAY_TICKS);
  const { flows, delivered, date } = m.view.evening()!, value = ['HDFCBANK', 'TCS'].reduce((sum, id) => sum + m.view.trades(id, 0).reduce((a, t) => a + t.px * t.qty, 0), 0);
  assert.equal(date, '2026-12-30');
  for (const f of [flows.foreign, flows.domestic]) assert.ok(f.bought >= 0 && f.sold >= 0 && f.bought + f.sold > 0 && f.bought + f.sold < value, JSON.stringify(flows));
  assert.deepEqual(delivered.map((d) => d.ticker), ['HDFCBANK', 'TCS']);
  for (const { share } of delivered) assert.ok(share > 0.3 && share < 0.8, String(share));
});

test('how much of a day’s trade is done by a minute is counted over all of the days', () => {
  const bars = (volumes: readonly [minute: number, volume: number][]): Bar[] => volumes.map(([m, volume]) => ({ date: '2026-12-24', tick: HOURS.opens + m * MINUTE, open: 1, high: 1, low: 1, close: 1, volume })), at = (by: number, done: readonly number[]) => done[COUNTED.indexOf(by)];
  const done = doneIn([bars([[0, 10], [4, 10], [374, 20]]), bars([[59, 40], [60, 20]])]);
  assert.deepEqual([1, 5, 30, 60, 90, 374].map((by) => at(by, done)), [0.1, 0.2, 0.2, 0.6, 0.8, 0.8]);
  assert.deepEqual(doneIn([]), COUNTED.map(() => 0));
});
