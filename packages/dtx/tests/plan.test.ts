import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import type { Order, OrderRequest } from '../src/contract/broker.ts';
import { cautions, costOf, measured, placeOf, RULES, sizeFor, walk, type Weighed } from '../src/desk/plan.ts';
import { Queues } from '../src/desk/queue.ts';

const words = { count: String, rupees: (n: number) => n.toFixed(2) }, order = (o: Partial<OrderRequest> = {}): OrderRequest => ({ instrument: 'ITC', side: 'buy', product: 'intraday', type: 'market', qty: 100, validity: 'day', ...o });

test('a size never risks more than was asked for, and one lot more would', () => {
  fc.assert(fc.property(fc.integer({ min: 100, max: 10_00_000_00 }), fc.integer({ min: 1, max: 50_000 }), fc.integer({ min: 1, max: 75 }), (risk, apart, lot) => {
    const n = sizeFor(risk, apart, lot);
    assert.ok(n % lot === 0 && n * apart <= risk && (n + lot) * apart > risk);
  }));
  assert.equal(sizeFor(2_000_00, 0), 0);
});

test('a stop and a target stand on their own sides however they are measured, and measuring again leaves them there', () => {
  assert.deepEqual([placeOf({ by: 'percent', n: 50 }, 'stop', 'buy', 100_000, 10), placeOf({ by: 'points', n: 750 }, 'target', 'sell', 100_000, 10), placeOf({ by: 'price', n: 99_900 }, 'stop', 'buy', 100_000, 10)], [99_500, 99_250, 99_900]);
  fc.assert(fc.property(fc.integer({ min: 1000, max: 200_000 }), fc.integer({ min: 1, max: 900 }), fc.constantFrom('buy' as const, 'sell' as const), fc.constantFrom('stop' as const, 'target' as const), (ticks, n, side, leg) => {
    const from = ticks * 5, at = placeOf({ by: 'points', n: n * 5 }, leg, side, from, 5);
    assert.equal(Math.sign(at - from), (side === 'buy' ? 1 : -1) * (leg === 'stop' ? -1 : 1));
    assert.equal(placeOf(measured('points', at, from), leg, side, from, 5), at);
    assert.equal(placeOf(measured('price', at, from), leg, side, from, 5), at);
  }));
});

test('filling at once walks the book from the best price, and stops at a limit', () => {
  const asks = [{ px: 100_10, qty: 50, orders: 1 }, { px: 100_20, qty: 100, orders: 2 }, { px: 100_40, qty: 500, orders: 3 }];
  assert.deepEqual(walk(200, asks, 'buy'), { filled: 200, value: 50 * 100_10 + 100 * 100_20 + 50 * 100_40, short: 0, levels: 3 });
  assert.deepEqual(walk(200, asks, 'buy', 100_20), { filled: 150, value: 50 * 100_10 + 100 * 100_20, short: 50, levels: 2 });
  assert.equal(walk(1000, asks, 'buy').short, 350);
  assert.equal(costOf(walk(50, asks, 'buy'), 'buy', 100_00), 500);
  assert.equal(costOf(walk(50, [{ px: 99_90, qty: 60, orders: 1 }], 'sell'), 'sell', 100_00), 500);
});

test('the cautions say what matters, the weightiest first, and never more than three', () => {
  const say = (w: Partial<Weighed>) => cautions({ order: order(), last: 100_00, held: 0, rules: RULES, risk: 500_00, ...w }, words).map((c) => c.id);
  assert.deepEqual(say({}), []);
  assert.deepEqual(say({ risk: undefined }), ['bare']);
  assert.deepEqual(say({ risk: undefined, kept: { stop: 99_00 } }), []);
  assert.deepEqual(say({ risk: 3_000_00, refusal: { rule: 'margin', says: 'No money.' } }), ['refused', 'risk']);
  assert.deepEqual([say({ risk: 2_100_00 }), say({ risk: 2_300_00 })], [[], ['risk']]);
  // One that closes risks nothing new.
  assert.deepEqual([say({ held: -100, risk: undefined }), say({ held: -300, risk: undefined }), say({ held: -40, risk: undefined }), say({ held: 100 })], [['closes'], ['takes'], ['turns', 'bare'], ['adds']]);
  assert.deepEqual(say({ order: order({ type: 'limit', price: 99_00 }) }), ['far']);
  assert.deepEqual(say({ order: order({ side: 'sell', type: 'limit', price: 100_10 }) }), []);
  assert.deepEqual(say({ walk: { filled: 60, value: 60 * 100_00, short: 40, levels: 20 } }), ['large']);
  assert.deepEqual(say({ walk: { filled: 100, value: 100 * 100_00, short: 0, levels: 9 }, cost: 20_00 }), ['dear']);
  assert.deepEqual(say({ risk: 9_000_00, refusal: { rule: 'band', says: '' }, held: 50, paused: true, walk: { filled: 0, value: 0, short: 100, levels: 0 } }).length, 3);
});

test('the place in a queue only moves forward, by what trades there and what goes', () => {
  const mine = (o: Partial<Order> = {}, price = 100_00): Order => ({ id: 1, time: 0, request: order({ type: 'limit', price }), state: 'open', filled: 0, left: 100, average: 0, ...o }), level = (qty: number, px = 100_00) => [{ px, qty, orders: 3 }], q = new Queues(), sold = (qty: number, side: 'sell' | 'buy' = 'sell', px = 100_00) => [{ time: 0, px, qty, side }];
  q.hear([mine()], level(900), [], []); assert.equal(q.of(1), 800);
  // Others join behind it.
  q.hear([mine()], level(1500), [], []); assert.equal(q.of(1), 800);
  q.hear([mine()], level(1300), [], sold(200)); assert.equal(q.of(1), 600);
  // A trade at another price, or by a buyer, takes nobody in front of it.
  q.hear([mine()], level(1300), [], [...sold(300, 'buy'), ...sold(300, 'sell', 100_10)]); assert.equal(q.of(1), 600);
  // Fewer are left there than were thought to be in front.
  q.hear([mine()], level(350), [], []); assert.equal(q.of(1), 250);
  q.hear([mine({ state: 'part filled', left: 60 })], level(60), [], sold(290)); assert.equal(q.of(1), 0);
  // At another price it begins again, and one that is done has no place.
  q.hear([mine({}, 99_90)], level(700, 99_90), [], []); assert.equal(q.of(1), 600);
  q.hear([mine({ state: 'filled', left: 0 })], [], [], []); assert.equal(q.of(1), undefined);
});
