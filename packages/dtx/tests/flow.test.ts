import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Instrument, Level, Print } from '../src/contract/feed.ts';
import { inOrder, keepList, listAt, listName, MOVING, namesOn, pressedHead, sectorsOf, type ListAt } from '../src/desk/lists.ts';
import { caseOf, PressureGauge } from '../src/desk/pressure.ts';
import { byPrice, largest, standsOut } from '../src/desk/tape.ts';

const side = (from: number, way: 1 | -1, ...qty: number[]): Level[] => qty.map((q, i) => ({ px: from - way * i, qty: q, orders: 1 }));
const print = (time: number, px: number, qty: number, side: Print['side']): Print => ({ time, px, qty, side });
const near = (a: number, b: number, why?: string) => { assert.ok(Math.abs(a - b) < 1e-9, `${why ?? ''} ${a} is not ${b}`); };

test('waiting counts the near levels for more, over the time each book stood', () => {
  const g = new PressureGauge();
  g.hear(100, side(99, 1, 300, 200), side(101, -1, 100, 200), []);
  near(g.read().waiting[0], (400 - 200) / 600);
  // An even book for nine of the next ten seconds leaves a tenth of the lean.
  g.hear(101, side(99, 1, 100, 200), side(101, -1, 100, 200), []); g.hear(110, side(99, 1, 100, 200), side(101, -1, 100, 200), []);
  near(g.read().waiting[0], 0); near(g.read().waiting[1], (200 / 600) / 11);
});

test('shares that traded are not taken for shares pulled, and a level that comes into view is not taken for one added', () => {
  const g = new PressureGauge(), asks = side(101, -1, 500, 500);
  g.hear(10, side(99, 1, 500, 500), asks, []);
  g.hear(11, side(99, 1, 300, 500), asks, [print(11, 99, 200, 'sell')]);
  assert.equal(g.read().changing[0], 0, 'a trade ate the bid, and nobody pulled'); assert.equal(g.read().done[0], -1);
  // The best bid is eaten whole, and a third level is seen for the first time.
  g.hear(12, side(98, 1, 500, 900), asks, [print(12, 99, 300, 'sell')]);
  assert.equal(g.read().changing[0], 0);
  g.hear(13, side(98, 1, 100, 900), asks, []);
  assert.equal(g.read().changing[0], -1, 'four hundred shares left without a trade');
  g.hear(14, side(98, 1, 100, 900), side(101, -1, 100, 500), []);
  assert.equal(g.read().changing[0], 0, 'and as many left the other side');
});

test('each reading forgets what is older than its time, and an auction leans neither way', () => {
  const g = new PressureGauge(), bids = side(99, 1, 100), asks = side(101, -1, 100);
  assert.equal(caseOf(g.read()), 'Waiting for trades to read.');
  g.hear(0, bids, asks, [print(0, 100, 9999, 'cross')]); assert.equal(g.read().enough, false);
  g.hear(1, bids, asks, [print(1, 101, 100, 'buy')]); g.hear(30, bids, asks, [print(30, 99, 300, 'sell')]);
  assert.deepEqual(g.read().done, [-1, -0.5]);
  g.hear(62, bids, asks, []); assert.deepEqual(g.read().done, [0, -1]);
  g.hear(500, bids, asks, []); assert.equal(g.read().enough, false);
});

test('the three readings are put in words, and a disagreement is named', () => {
  const say = (waiting: number, changing: number, done: number) => caseOf({ waiting: [waiting, 0], changing: [changing, 0], done: [done, 0], enough: true });
  assert.match(say(0.5, 0.4, 0.3), /^All three lean up/); assert.match(say(-0.5, -0.4, -0.3), /^All three lean down/);
  assert.match(say(0.6, 0, -0.5), /absorbed, or a bluff/); assert.match(say(-0.6, 0, 0.5), /keep paying through/);
  assert.match(say(0.5, 0, 0.02), /^Orders lean up, and trades are even/); assert.match(say(0, 0, -0.4), /^Trades lean down/); assert.match(say(0, 0.05, 0), /^Even on all three/);
});

test('the tape in short adds up to the tape', () => {
  const prints = [print(1, 100, 10, 'buy'), print(2, 101, 5, 'sell'), print(3, 100, 7, 'sell'), print(3, 102, 50, 'cross'), print(4, 100, 10, 'buy')];
  assert.deepEqual(byPrice(prints, 2), [{ px: 102, bought: 0, sold: 0, crossed: 50 }, { px: 101, bought: 0, sold: 5, crossed: 0 }, { px: 100, bought: 10, sold: 7, crossed: 0 }]);
  assert.deepEqual(largest(prints, 2).map((p) => [p.time, p.qty]), [[3, 50], [4, 10]]);
  assert.equal(standsOut(prints), Infinity); assert.equal(standsOut(Array.from({ length: 21 }, (_, i) => print(i, 100, i, 'buy'))), 50);
});

const share = (id: string, industry: string, weight: number): Instrument => ({ id, name: id, kind: 'share', industry, weight, tick: 5, lot: 1, previousClose: 100 }) as unknown as Instrument;
const all = [share('A', 'Banks', 5), share('B', 'Metals', 9), share('C', 'Banks', 7), { ...share('N', '', 0), kind: 'index' } as Instrument];
const among = { instruments: all, held: new Set(['A']), mine: [{ name: 'Mine', ids: ['C', 'GONE', 'N'] }], move: (id: string) => ({ A: 1, B: -3, C: 2 })[id] ?? 0 };

test('every kind of list holds its names, and one that is gone shows none', () => {
  const on = (kept: string | undefined) => namesOn(listAt(kept), among).join('');
  assert.deepEqual([on(undefined), on('Moving'), on('Held'), on('Indices'), on('#Banks'), on('+Mine'), on('+Gone'), on('nonsense')], ['BCA', 'BCA', 'A', 'N', 'CA', 'CN', '', 'BCA']);
  assert.deepEqual([namesOn(listAt('!Busy'), { ...among, fits: ['C', 'A'] }), namesOn(listAt('!Busy'), among)], [['C', 'A'], []], 'a list that follows a scan has the names that fit it, in its order');
  for (const l of [{ of: 'ready', name: 'Held' }, { of: 'mine', name: 'Held' }, { of: 'sector', name: 'Held' }, { of: 'scan', name: 'Held' }, { of: 'scan', name: '+Held' }] as ListAt[]) assert.deepEqual(listAt(keepList(l)), l);
  assert.deepEqual(sectorsOf(all), [{ name: 'Banks', many: 2 }, { name: 'Metals', many: 1 }]); assert.ok(MOVING < 50);
  assert.deepEqual(['  My   list ', '+#x', '<b>', '   ', 'दिन', 'y'.repeat(99)].map(listName), ['My list', 'x', 'b', undefined, 'दिन', 'y'.repeat(40)]);
});

test('a header turns round, lets go, and leaves names without a number at the end', () => {
  const value = (id: string, column: string) => (column === 'name' ? id : { A: 2, B: undefined, C: 5 }[id]), names = ['A', 'B', 'C'];
  assert.deepEqual([undefined, 'last', '-last', '-name'].map((s) => inOrder(names, s, value).join('')), ['ABC', 'ACB', 'CAB', 'CBA']);
  let sort: string | undefined; const press = (c: string) => (sort = pressedHead(sort, c));
  assert.deepEqual([press('change'), press('change'), press('change'), press('name'), press('name'), press('last')], ['-change', 'change', undefined, 'name', '-name', '-last']);
});
