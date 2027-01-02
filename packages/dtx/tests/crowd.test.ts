import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Crowd, CrowdMark, Instrument } from '../src/contract/feed.ts';
import { MARKET_SIGNS, mostOf, movedAt, pullsOn, readMarket, type Gauge } from '../src/desk/crowd.ts';
import { rankOf, type Sign, type Vitals } from '../src/desk/vitals.ts';

const AT = Date.UTC(2026, 11, 24, 9, 15) / 1000, mark = (more: Partial<CrowdMark> = {}): CrowdMark => ({ up: 25, above: 25, apart: 1, together: 0.25, spread: 1, depth: 1, ...more });
const crowd = (more: Partial<Crowd> = {}, last: Partial<CrowdMark & { down: number }> = {}): Crowd => ({ many: 50, times: [AT, AT + 60], minutes: [{ ...mark(), down: 25 }, { ...mark(), down: 50 - (last.up ?? 25), ...last }], books: { spread: 1, depth: 1 }, leans: { buying: 0.3, selling: 0.3 }, before: [], ...more });
const gauge = (more: Partial<Gauge> = {}): Gauge => ({ name: 'INDIA VIX', index: 'NIFTY 50', now: 1400, closes: Array.from({ length: 300 }, (_, i) => 1000 + i), indexCloses: Array.from({ length: 30 }, (_, i) => 2_500_000 * (i % 2 ? 1.01 : 1)), ...more });
const sign = (v: Vitals | undefined, name: (typeof MARKET_SIGNS)[number]): Sign => v!.signs[MARKET_SIGNS.indexOf(name)]!;

test('each sign says what the crowd did, in words that fit its numbers', () => {
  const v = readMarket(crowd({ leans: { buying: 0.52, selling: 0.2 }, books: { spread: 1.5, depth: 0.9 } }, { up: 34, down: 14, above: 31, apart: 1.26, together: 0.61 }), gauge());
  assert.equal(v!.by, 9 * 3600 + 17 * 60);
  assert.deepEqual(v!.signs.map((s) => s.name), [...MARKET_SIGNS]);
  assert.deepEqual(v!.signs.map((s) => s.brief), ['34 of 50 up', '1.3% apart', 'Moving as one', 'High, 14.00', 'Thin', 'Buying']);
  assert.deepEqual(v!.signs.map((s) => s.way), [1, 0, 0, 0, 0, 1]);
  assert.match(sign(v, 'Breadth').why, /^2 stand where they closed\. 31 of 50 /);
  assert.equal(sign(v, 'Flow').says, '52% leans to buying, 20% to selling');
  assert.deepEqual([sign(readMarket(crowd({ leans: { buying: 0.1, selling: 0.4 } }, { up: 12, down: 38 }), undefined), 'Breadth').way, sign(readMarket(crowd({ leans: { buying: 0.1, selling: 0.4 } }), undefined), 'Flow').brief], [-1, 'Selling']);
  assert.equal(readMarket({ ...crowd(), times: [], minutes: [] }, gauge()), undefined);
});

test('a reading is ranked against the same minute of earlier days, and only when there are enough', () => {
  const before = Array.from({ length: 40 }, (_, i) => mark({ up: i, apart: 0.5 + i / 20, together: i / 100, spread: 1, depth: 0.6 + i / 50 })), v = readMarket(crowd({ before }, { up: 30, apart: 2.22, together: 0.05 }), gauge());
  assert.deepEqual([sign(v, 'Breadth').rank, sign(v, 'Dispersion').rank, sign(v, 'Togetherness').rank, sign(v, 'Liquidity').rank], [30.5 / 40, 35 / 40, 5.5 / 40, 20.5 / 40]);
  assert.equal(rankOf(sign(v, 'Dispersion'), v!.by), 'Further apart than on 88% of the last 40 days at 09:17.');
  assert.match(sign(v, 'Dispersion').says, /wider than usual$/);
  const few = readMarket(crowd({ before: before.slice(0, 29) }), gauge());
  assert.equal(sign(few, 'Dispersion').rank, undefined);
  assert.match(rankOf(sign(few, 'Dispersion'), few!.by), /^Not ranked\. Only 29/);
});

test('the gauge is held against its own year and against what the index really did', () => {
  const v = readMarket(crowd(), gauge()), s = sign(v, 'Volatility');
  assert.deepEqual([s.rank, s.cases, s.says], [1, 250, '14.00, high for its year']);
  assert.equal(rankOf(s, v!.by), 'Higher than on every one of the last 250 days.');
  assert.ok(Math.abs(movedAt(gauge().indexCloses)! - Math.log(1.01) * Math.sqrt(252) * 100) < 1e-9);
  assert.equal(movedAt([1, 2, 3]), undefined);
  assert.equal(sign(readMarket(crowd(), undefined), 'Volatility').brief, '…');
});

test('what each member did to an index adds up to what the index did, and the smaller ones are told together', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `N${i}`), index = { id: 'X', previousClose: 2_000_000, members: ids.map((id) => ({ id, part: 0.05 })) } as unknown as Instrument, last = (id: string) => 1000 + (Number(id.slice(1)) - 8) * 2;
  const all = pullsOn(index, last, () => 1000), { lifts, drags, rest } = mostOf(all, 5), sum = (a: number, p: { points: number }) => a + p.points;
  assert.ok(Math.abs(all.reduce(sum, 0) - 20_000 * 0.05 * ids.reduce((a, id) => a + last(id) / 1000 - 1, 0)) < 1e-9);
  assert.deepEqual([lifts.map((p) => p.id), drags.map((p) => p.id), rest.many], [['N19', 'N18', 'N17', 'N16', 'N15'], ['N4', 'N3', 'N2', 'N1', 'N0'], 10]);
  assert.ok(Math.abs(lifts.reduce(sum, 0) + drags.reduce(sum, 0) + rest.points - all.reduce(sum, 0)) < 1e-9);
  // When everything rose, nothing is called a drag.
  const up = mostOf(pullsOn(index, () => 1010, () => 1000), 5);
  assert.deepEqual([up.lifts.length, up.drags.length, up.rest.many], [5, 0, 15]);
  assert.equal(mostOf(all.slice(0, 7), 5).rest.many, 0);
});
