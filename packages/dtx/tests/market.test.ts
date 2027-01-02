import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import type { Before, Instrument, Quote } from '../src/contract/feed.ts';
import { beside, divide, edgeOf, HEADING, linesOn, moversOn, patches, quarterOf, ROUND, roundOf, standOf, usualBy, type Stand } from '../src/desk/market.ts';

const OPENS = Date.UTC(2026, 11, 24, 9, 15) / 1000, at = (minute: number) => OPENS + minute * 60;
const usual: [number, number][] = [[at(1), 100], [at(5), 300], [at(15), 800], [at(374), 9000], [at(390), 10_000]];
const share = (id: string, weight: number, industry = 'Banks'): Instrument => ({ id, name: id, kind: 'share', industry, tick: 5, lot: 1, previousClose: 10_000, weight });
const quote = (last: number, more: Partial<Quote> = {}): Quote => ({ bid: last - 5, ask: last + 5, bidQty: 1, askQty: 1, last, open: 10_000, high: Math.max(10_000, last), low: Math.min(10_000, last), close: 0, volume: 1100, value: 11_000_000, bandLow: 9000, bandHigh: 11_000, ...more });
const before: Before = { id: 'A', closes: Array.from({ length: 30 }, (_, i) => 9000 + i * 10), month: { high: 10_100, low: 9200 }, year: { high: 10_400, low: 8000 }, usual };

test('trade is held against what is usual by this minute, and not before five of them', () => {
  assert.equal(usualBy({ usual }, at(4)), undefined);
  assert.equal(usualBy({ usual }, at(5)), 300);
  assert.equal(usualBy({ usual }, at(10)), 550);
  assert.equal(usualBy({ usual }, at(500)), 10_000);
  assert.equal(usualBy({ usual: [] }, at(10)), undefined);
});

test('a company stands against its own week, month and year', () => {
  const s = standOf(share('A', 5), quote(10_200), before, at(10), 2);
  assert.deepEqual([s.change.toFixed(2), s.week!.toFixed(2), s.month!.toFixed(2), s.busy, s.lines], ['2.00', ((10_200 / 9250 - 1) * 100).toFixed(2), ((10_200 / 9100 - 1) * 100).toFixed(2), 2, 2]);
  assert.deepEqual([s.beyond!.of, s.beyond!.way, s.beyond!.by.toFixed(2)], ['month', 1, '0.99']);
  assert.deepEqual(standOf(share('A', 5), quote(10_500), before, at(10), 0).beyond!.of, 'year');
  assert.equal(standOf(share('A', 5), quote(9100), before, at(10), 0).beyond!.way, -1);
  // Before the first trade, and without any past, it stands where it closed.
  assert.deepEqual(standOf(share('A', 5), undefined, undefined, at(10), 0), { id: 'A', last: 10_000, change: 0, volume: 0, value: 0, lines: 0 });
});

test('each list of movers holds what it says, those with the most of it first', () => {
  const s = (id: string, more: Partial<Stand>): Stand => ({ id, last: 10_000, change: 0, volume: 1, value: 1, lines: 0, ...more }), all = [s('UP', { change: 1, busy: 2, value: 9 }), s('UPPER', { change: 2, busy: 1.1, value: 3 }), s('DOWN', { change: -1, busy: 4, value: 5, beyond: { of: 'month', way: -1, by: 0.5 } }), s('FLAT', { beyond: { of: 'year', way: 1, by: 0.7 } })], ids = (list: Parameters<typeof moversOn>[0]) => moversOn(list, all).map((x) => x.id).join();
  assert.deepEqual([ids('Gainers'), ids('Losers'), ids('Most traded'), ids('Busy'), ids('Breakouts')], ['UPPER,UP', 'DOWN', 'UP,DOWN,UPPER,FLAT', 'DOWN,UP', 'FLAT,DOWN']);
  const day = { high: 10_100, low: 9900 }, near = [s('TOP', { last: 10_095, day }), s('MID', { last: 10_020, day }), s('LOW', { last: 9900, day }), s('STILL', { last: 10_001, day: { high: 10_002, low: 10_000 } })];
  assert.deepEqual(moversOn('At the edge', near).map((x) => `${x.id} ${edgeOf(x)!.way}`), ['LOW -1', 'TOP 1']);
});

test('a map fills its box with no gap and no overlap, each as large as its weight', () => {
  fc.assert(fc.property(fc.array(fc.double({ min: 0.1, max: 30, noNaN: true }), { minLength: 1, maxLength: 60 }), fc.integer({ min: 40, max: 1600 }), fc.integer({ min: 40, max: 900 }), (weights, w, h) => {
    const sorted = weights.toSorted((a, b) => b - a), all = sorted.reduce((a, n) => a + n, 0), boxes = divide(sorted, { x: 0, y: 0, w, h });
    boxes.forEach((b, i) => { assert.ok(Math.abs(b.w * b.h / (w * h) - sorted[i]! / all) < 1e-6); assert.ok(b.x > -1e-6 && b.y > -1e-6 && b.x + b.w < w + 1e-6 && b.y + b.h < h + 1e-6); });
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) < 1e-6 || Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < 1e-6);
  }), { numRuns: 200 });
});

test('industries hold their companies, and the arrow keys go to the one beside', () => {
  const shares = [share('A', 10), share('B', 8), share('C', 6, 'Power'), share('D', 5, 'Power'), share('E', 0.5, 'Oil')], all = patches(shares, 600, 300), tiles = all.flatMap((p) => p.tiles);
  assert.deepEqual(all.map((p) => [p.name, p.headed, p.tiles.map((t) => t.id).join()]), [['Banks', true, 'A,B'], ['Power', true, 'C,D'], ['Oil', false, 'E']]);
  for (const p of all) for (const t of p.tiles) assert.ok(t.x >= p.x - 1e-6 && t.y >= p.y + (p.headed ? HEADING : 0) - 1e-6 && t.x + t.w <= p.x + p.w + 1e-6);
  const a = tiles.find((t) => t.id === 'A')!, next = tiles.find((t) => t.id === beside(tiles, 'A', 'ArrowRight'))!;
  assert.ok(next.x >= a.x + a.w - 1e-6); assert.equal(beside(tiles, next.id, 'ArrowLeft'), 'A'); assert.equal(beside(tiles, 'A', 'ArrowLeft'), undefined); assert.equal(beside(tiles, 'nobody', 'ArrowUp'), 'A');
});

test('a sector that runs ahead of the market leads, and one that falls back to it weakens', () => {
  const days = ROUND.over + 20, flat = Array.from({ length: days }, () => 1000), runs = flat.map((_, i) => 1000 * 1.002 ** i), back = flat.map((_, i) => 1000 * (i < days - 8 ? 1.002 ** i : 1.002 ** (days - 8) * 0.996 ** (i - days + 8)));
  const place = (c: number[], now: number) => roundOf(c, now, flat, 1000)!.at(-1)!;
  assert.equal(quarterOf(place(runs, runs.at(-1)! * 1.002)), 'Leading');
  assert.equal(quarterOf(place(back, back.at(-1)! * 0.996)), 'Weakening');
  assert.equal(quarterOf(place(runs.map((n) => 1e6 / n), 1e6 / runs.at(-1)! / 1.002)), 'Lagging');
  assert.deepEqual(roundOf(flat, 1000, flat, 1000)!.map(({ ahead, gains }) => [ahead, gains].map((n) => Math.abs(n) < 1e-9)), Array.from({ length: ROUND.trail + 1 }, () => [true, true]));
  assert.equal(roundOf(flat.slice(0, 50), 1000, flat, 1000), undefined);
});

test('lines of the wire are counted for the name they are about', () => {
  const line = (id: number, instrument?: string) => ({ id, time: OPENS, source: 'wire' as const, text: '', ...(instrument ? { instrument } : {}) });
  assert.deepEqual([...linesOn([line(1, 'A'), line(2), line(3, 'A'), line(4, 'B')])], [['A', 2], ['B', 1]]);
});
