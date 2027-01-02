import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Before, Quote } from '../src/contract/feed.ts';
import { Bell, readAlerts, wayTo, type Alert } from '../src/desk/alerts.ts';
import type { Stand } from '../src/desk/market.ts';
import { canCross, CHOOSABLE, FACTS, factOf, FACT_KEYS, faces, fits, foundBy, freeName, holds, keepScan, NEW, readCondition, readScans, restudied, rivals, said, scanAt, SCANS, turned, against, FIRST, written, type Condition, type Of, type Reading, type Scan, type Value } from '../src/desk/screen.ts';

const words = { rupees: (n: number) => n.toFixed(2), count: (n: number) => String(n) };
const stand: Stand = { id: 'X', last: 11_000, change: 10, volume: 200, value: 2_100_000, lines: 2, busy: 2, day: { high: 11_200, low: 10_200 } };
const quote = { open: 10_500, volume: 200, value: 2_100_000 } as Quote, before: Before = { id: 'X', closes: [], month: { high: 10_800, low: 9_000 }, year: { high: 12_000, low: 8_000 }, usual: [], results: '2026-12-28' };
const of: Of = { stand, quote, previousClose: 10_000, before, market: 1, date: '2026-12-24' };
const rsi: Reading = { study: 'RSI', line: 0, every: '1d' }, fast: Reading = { study: 'EMA', line: 0, every: '15m', with: [20] }, slow: Reading = { study: 'EMA', line: 0, every: '15m', with: [50] };
/** Readings as rows of numbers, the newest last. */
const from = (rows: Record<string, number[]>): Value => (r, back, every) => rows['study' in r ? `${r.study} ${r.with?.join() ?? ''}`.trim() : r.fact === 'price' && every ? `price ${every}` : r.fact]?.at(-1 - back);

test('facts are counted from the quote, the past and the market', () => {
  const at = (k: keyof typeof FACTS) => Number(factOf(k).of(of)?.toFixed(4));
  assert.deepEqual([at('price'), at('change'), at('gap'), at('since'), at('average'), at('ahead'), at('busy'), at('place'), at('year'), at('lines'), at('results')], [110, 10, 5, 4.7619, 4.7619, 9, 2, 80, 75, 2, 4]);
  assert.equal(at('top'), Number((11_000 / 10_800 * 100 - 100).toFixed(4)));
  // Before the first trade there is no gap, no average and no range, and nobody makes one up.
  const early: Of = { ...of, quote: { ...quote, open: 0, volume: 0, value: 0 }, stand: { id: 'X', last: 10_000, change: 0, volume: 0, value: 0, lines: 0 }, before: undefined, market: undefined };
  assert.deepEqual(FACT_KEYS.filter((k) => factOf(k).of(early) === undefined), ['gap', 'since', 'average', 'ahead', 'week', 'month', 'busy', 'place', 'top', 'foot', 'year', 'results']);
  assert.equal(factOf('results').of({ ...of, date: '2026-12-29' }), undefined);
});

test('a condition holds, does not hold, or cannot be said', () => {
  const c = (is: Condition['is'], right: Condition['right'] = 30): Condition => ({ left: rsi, is, right });
  assert.equal(holds(c('below'), from({ RSI: [40, 29] })), true);
  assert.equal(holds(c('above'), from({ RSI: [40, 29] })), false);
  assert.equal(holds(c('above'), from({ RSI: [NaN] })), undefined);
  assert.equal(holds(c('above'), from({})), undefined);
  assert.equal(holds(c('above'), from({ RSI: [30] })), false);
  // A crossing is new for three bars, and a touch from the same side is none.
  assert.equal(NEW, 3);
  for (const [row, so] of [[[29, 31], true], [[29, 31, 32, 33], true], [[29, 31, 32, 33, 34], false], [[31, 30, 31], true], [[31, 32], false], [[33], undefined], [[NaN, 31], undefined], [[NaN, 31, 32], false]] as const) assert.equal(holds(c('crossed above'), from({ RSI: [...row] })), so, row.join());
  assert.equal(holds({ left: fast, is: 'crossed below', right: slow }, from({ 'EMA 20': [11, 9], 'EMA 50': [10, 10] })), true);
  // The price crosses a study by the closes of that study's own bars.
  assert.equal(holds({ left: { fact: 'price' }, is: 'crossed above', right: slow }, from({ price: [1], 'price 15m': [9, 11], 'EMA 50': [10, 10] })), true);
});

test('only what has a past on the same bars can cross', () => {
  assert.equal(canCross({ left: rsi, right: 30 }), true);
  assert.equal(canCross({ left: fast, right: slow }), true);
  assert.equal(canCross({ left: fast, right: { ...slow, every: '1d' } }), false);
  assert.equal(canCross({ left: { fact: 'change' }, right: 2 }), false);
  assert.equal(canCross({ left: { fact: 'price' }, right: slow }), true);
  assert.equal(canCross({ left: fast, right: { fact: 'price' } }), true);
  assert.equal(faces(rsi, fast), false);
  assert.equal(faces({ fact: 'price' }, fast), true);
  assert.equal(faces({ study: 'ADX', line: 1, every: '1d' }, { study: 'ADX', line: 2, every: '1d' }), true);
});

test('a scan keeps names whose every condition holds, the furthest along first, and counts those it cannot read', () => {
  const scan: Scan = { name: 'Mine', all: [{ left: { fact: 'change' }, is: 'above', right: 1 }, { left: rsi, is: 'below', right: 50 }] };
  const rows: Record<string, Record<string, number[]>> = { A: { change: [2], RSI: [40] }, B: { change: [3], RSI: [40] }, C: { change: [0], RSI: [] }, D: { change: [5], RSI: [] }, E: { change: [5], RSI: [60] } };
  assert.deepEqual(foundBy(scan, Object.keys(rows), (id) => from(rows[id]!)), { ids: ['B', 'A'], unread: 1 });
  assert.equal(fits({ name: 'Empty', all: [] }, () => 1), undefined);
  assert.deepEqual(foundBy({ name: 'Least', all: [{ left: rsi, is: 'below', right: 45 }] }, ['P', 'Q'], (id) => from({ RSI: [id === 'P' ? 40 : 20] })).ids, ['Q', 'P']);
});

test('conditions read as sentences', () => {
  assert.equal(said({ left: { fact: 'change' }, is: 'above', right: -0.5 }, words), 'Change today above −0.50%');
  assert.equal(said({ left: rsi, is: 'below', right: 30 }, words), 'Daily RSI 14 below 30');
  assert.equal(said({ left: fast, is: 'crossed above', right: slow }, words), '15-minute EMA 20 crossed above EMA 50');
  assert.equal(said({ left: { fact: 'price' }, is: 'above', right: { ...slow, every: '1d' } }, words), 'Price above daily EMA 50');
  assert.equal(said({ left: { study: 'ADX', line: 1, every: '1d' }, is: 'below', right: { study: 'ADX', line: 2, every: '1d' } }, words), 'Daily ADX 14, +DI below ADX 14, −DI');
  assert.equal(said({ left: { study: 'BB', line: 1, every: '1h' }, is: 'below', right: { fact: 'price' } }, words), 'Hourly Bands 20 2, upper below its price');
  assert.equal(written('level', 1450, words), '₹1450.00');
  assert.equal(written('days', 1, words), '1 day');
});

test('the scans that come with the desk are whole, and each of their conditions survives being kept', () => {
  assert.equal(new Set(SCANS.map((s) => s.name)).size, SCANS.length);
  for (const s of SCANS) { assert.ok(s.about.length > 20 && s.all.length > 0); for (const c of s.all) assert.deepEqual(readCondition(JSON.parse(JSON.stringify(c))), c, s.name); assert.deepEqual(scanAt(keepScan({ of: 'ready', name: s.name })), { of: 'ready', name: s.name }); }
  assert.ok(CHOOSABLE.length > 40 && !CHOOSABLE.some((c) => c.name.includes('agging')));
  assert.equal(freeName('Breaking out', [{ name: 'Breaking out 2', all: [] }]), 'Breaking out 3');
});

test('what comes back from a device is read piece by piece', () => {
  const good = { left: { study: 'RSI', line: 0, every: '1d', with: [7] }, is: 'below', right: 30 };
  const kept = readScans([{ name: ' <b>Mine</b> ', all: [good, { ...good, is: 'near' }, { ...good, right: Infinity }, { left: { study: 'NOPE', line: 0, every: '1d' }, is: 'above', right: 1 }, { left: { fact: 'change' }, is: 'crossed above', right: 1 }, { left: { study: 'RSI', line: 4, every: '1d' }, is: 'above', right: 1 }, { left: { fact: 'change' }, is: 'above', right: { fact: 'price' } }] }, { name: '' }, 7]);
  assert.deepEqual(kept, [{ name: 'bMineb', all: [good] }]);
  assert.deepEqual(readScans([{ name: 'A', all: [{ ...good, left: { ...good.left, with: [1e9] } }] }])[0]!.all[0]!.left, { study: 'RSI', line: 0, every: '1d', with: [400] });
  assert.deepEqual(readScans('no'), []);
  assert.deepEqual(readAlerts([{ key: 'a-1', on: { of: 'price', id: 'X', px: 100, way: 'up' }, again: true, rang: 5 }, { key: 'a-1', on: { of: 'news' } }, { key: 'b', on: { of: 'price', id: 'X', px: 1.5, way: 'up' } }, { key: 'c', on: { of: 'scan', scan: '<x>' } }, { key: 'd', on: { of: 'reading', id: 'X', when: good }, rests: true }]),
    [{ key: 'a-1', on: { of: 'price', id: 'X', px: 100, way: 'up' }, again: true, rang: 5 }, { key: 'd', on: { of: 'reading', id: 'X', when: good }, rests: true }]);
});

const price = (again?: true): Alert => ({ key: 'p', on: { of: 'price', id: 'X', px: 10_000, way: 'up' }, ...(again ? { again } : {}) }), prints = (...px: number[]) => px.map((p, i) => ({ time: 101 + i, px: p }));
test('a price alert rings at the trade that reaches it, and never for what was so before', () => {
  assert.deepEqual([wayTo(10, 9), wayTo(8, 9), wayTo(9, 9)], ['up', 'down', undefined]);
  const bell = new Bell();
  bell.stands('X', 9_900);
  bell.set([price()], 100, 0);
  assert.deepEqual(bell.trades('X', [{ time: 99, px: 10_500 }, { time: 100, px: 10_500 }], words), []);
  assert.deepEqual(bell.trades('Y', prints(10_500), words), []);
  assert.deepEqual(bell.trades('X', prints(9_950, 10_020, 9_000, 10_050), words), [{ key: 'p', time: 102, id: 'X', text: '{X} rose to your alert at ₹100.00.' }]);
  const beyond = new Bell();
  beyond.set([price()], 100, 0);
  beyond.stands('X', 10_100);
  assert.deepEqual(beyond.trades('X', prints(10_200), words), []);
});
test('one that rings every time waits until the price has truly gone back', () => {
  const bell = new Bell();
  bell.set([price(true)], 100, 0);
  bell.stands('X', 9_900);
  assert.deepEqual(bell.trades('X', prints(10_000, 9_990, 10_000, 9_980, 10_010), words).map((r) => r.time), [101, 105]);
});
test('a reading rings when it becomes true, and not while it stays so', () => {
  const bell = new Bell(), alert: Alert = { key: 'r', on: { of: 'reading', id: 'X', when: { left: rsi, is: 'below', right: 30 } }, again: true };
  let now = 0;
  const at = (n: number | undefined, here = true) => bell.look((now += 400), () => () => n, () => here, () => [], words).map((r) => r.text);
  bell.set([alert], 0, 0);
  assert.deepEqual([at(undefined, false), at(29), at(28), at(31), at(28.94), at(28)], [[], [], [], [], ['{X}: daily RSI 14 below 30, now 28.9.'], []]);
  // What nobody can say yet is not so, and a gap that is there at the open rings.
  const open = new Bell();
  open.set([alert], 0, 0);
  assert.deepEqual([undefined, 20].map((n, i) => open.look(i, () => () => n, () => true, () => [], words).length), [0, 1]);
});
test('a scan tells of names that join it, once for each, and the wire of lines that come after', () => {
  const bell = new Bell();
  bell.set([{ key: 's', on: { of: 'scan', scan: 'Breaking out' }, again: true }, { key: 'n', on: { of: 'news', id: 'X', only: 'filing' }, again: true }, { key: 'm', on: { of: 'news' } }, { key: 'o', on: { of: 'news', only: 'filing' }, again: true }], 0, 3);
  const at = (now: number, ids: string[] | undefined) => bell.look(now, () => () => undefined, () => ids !== undefined, () => ids ?? [], words).map((r) => r.text);
  assert.deepEqual([at(1, undefined), at(2, ['A']), at(3, ['A', 'B']), at(4, ['A']), at(5, ['A', 'B']), at(6, ['C', 'D', 'E', 'F', 'A']), at(3000, ['B'])], [[], [], ['{B} joined Breaking out.'], [], [], ['{C}, {D} and 2 more joined Breaking out.'], ['{B} joined Breaking out.']]);
  const line = (id: number, source: 'filing' | 'wire', instrument?: string) => ({ id, time: id, source, text: `line ${id}`, ...(instrument ? { instrument } : {}) });
  const wire = [line(3, 'filing', 'X'), line(4, 'wire', 'X'), line(5, 'filing', 'X'), line(6, 'wire'), line(7, 'wire')];
  assert.deepEqual(bell.news(wire).map((r) => [r.key, r.text]), [['n', 'line 5'], ['m', 'line 4'], ['o', 'line 5']]);
  assert.deepEqual(bell.news(wire), []);
});

test('a condition stays whole while it is being changed', () => {
  const daily = (study: string, line = 0): Reading => ({ study, line, every: '1d' }), whole = (c: Condition) => assert.deepEqual(readCondition(JSON.parse(JSON.stringify(c))), c);
  assert.deepEqual(turned(FIRST, { fact: 'gap' }), { left: { fact: 'gap' }, is: 'above', right: 1 });
  assert.deepEqual(turned(FIRST, rsi), { left: rsi, is: 'above', right: 70 });
  assert.deepEqual(turned({ left: rsi, is: 'crossed above', right: 30 }, { fact: 'busy' }), { left: { fact: 'busy' }, is: 'above', right: 1.5 });
  assert.deepEqual(turned({ left: fast, is: 'above', right: slow }, { fact: 'price' }), { left: { fact: 'price' }, is: 'above', right: slow });
  assert.deepEqual(against({ left: fast, is: 'crossed below', right: slow }, daily('SMA')), { left: fast, is: 'crossed below', right: { study: 'SMA', line: 0, every: '15m' } });
  assert.deepEqual(restudied({ left: fast, is: 'crossed above', right: slow }, 'left', { ...fast, every: '5m' } as never).right, { ...slow, every: '5m' });
  // Whatever is picked, in whatever order, can be kept and read back.
  for (const { study, line } of CHOOSABLE) { const left = daily(study.key, line), c = turned(FIRST, left); whole(c); for (const r of rivals(left)) whole(against({ ...c, is: 'crossed above' }, r)); }
  for (const k of FACT_KEYS) { const c = turned({ left: rsi, is: 'crossed below', right: 30 }, { fact: k }); whole(c); for (const r of rivals({ fact: k })) whole(against(c, r)); }
  assert.equal(rivals({ fact: 'change' }).length, 0);
});
