import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Breadth, breadthOf, HOURS, middle, MINUTE, MINUTES, type Bar } from '../src/index.ts';
import { stream } from '../src/random.ts';

const MANY = 10, before = Array.from({ length: MANY }, () => 100_000);
const flat = (px: number, volume = 100): Bar => ({ date: '2026-12-24', tick: 0, open: px, high: px, low: px, close: px, volume });
/** Each price after a minute. */
const day = (px: (company: number, minute: number) => number, minutes = 60): Breadth => { const all = new Breadth(before); for (let m = 0; m < minutes; m++) all.add(before.map((_, c) => flat(px(c, m)))); return all; };
/** Walks of chance, the same each time. */
const walks = new Map<number, number[]>();
function walk(which: number, m: number): number {
  let all = walks.get(which);
  if (!all) { const luck = stream('breadth', 'walk', String(which)); let at = 0; walks.set(which, all = Array.from({ length: MINUTES }, () => (at += Math.round(60 * luck.normal())))); }
  return all[m]!;
}

test('a crowd is counted against yesterday’s close and against what was paid today', () => {
  const all = day((c, m) => 100_000 + (c < 7 ? 1 : c < 9 ? -1 : 0) * (500 + m * 10)), { up, down, above, apart } = all.all.at(-1)!;
  assert.deepEqual([up, down, above], [7, 2, 7]);
  const moves = [...Array(7).fill(1.09), -1.09, -1.09, 0] as number[], mean = moves.reduce((a, x) => a + x, 0) / MANY;
  assert.ok(Math.abs(apart - Math.sqrt(moves.reduce((a, x) => a + (x - mean) ** 2, 0) / MANY)) < 1e-9);
  // One that rose and came halfway back is up on the day, and below what most people paid for it.
  const back = day((_, m) => 100_000 + (m < 50 ? 1000 : 500));
  assert.deepEqual([back.all.at(-1)!.up, back.all.at(-1)!.above], [MANY, 0]);
});

test('companies that move as one are fully together, and those that go their own ways are not', () => {
  const one = day((_, m) => 100_000 + walk(1, m)).all.at(-1)!.together!, halves = day((c, m) => 100_000 + (c % 2 ? 1 : -1) * walk(1, m)).all.at(-1)!.together!, own = day((c, m) => 100_000 + walk(c * 37 + 11, m)).all.at(-1)!.together!;
  assert.ok(one > 0.999, String(one));
  assert.ok(Math.abs(halves + 1 / (MANY - 1)) < 0.001, `half against half comes to a little under nothing, and it was ${halves}`);
  assert.ok(Math.abs(own) < 0.25, String(own));
});

test('nothing is said of Togetherness before half an hour, nor of a market where nothing moves', () => {
  const all = day((c, m) => 100_000 + walk(c, m)).all;
  assert.deepEqual([all[28]!.together, typeof all[29]!.together], [undefined, 'number']);
  assert.equal(day(() => 100_000).all.at(-1)!.together, undefined);
  // The night before is not a step of the first half hour.
  const gap = day((c, m) => 100_000 + (c % 2 ? 9000 : -9000) + walk(1, m)).all[29]!.together!;
  assert.ok(gap > 0.9, String(gap));
});

test('a day read from bars with gaps is the day as it went, and the middle is the middle', () => {
  const live = new Breadth(before), gone = (c: number, m: number) => (c * 7 + m) % 11 === 0, px = (c: number, m: number) => 100_000 + walk(c, m);
  for (let m = 0; m < MINUTES; m++) live.add(before.map((_, c) => (gone(c, m) ? undefined : flat(px(c, m), 10 + c))));
  const bars = before.map((_, c) => Array.from({ length: MINUTES }, (_x, m) => m).filter((m) => !gone(c, m)).map((m): Bar => ({ ...flat(px(c, m), 10 + c), tick: HOURS.opens + m * MINUTE })));
  assert.deepEqual(breadthOf(before, bars), live.all);
  assert.deepEqual([middle([3, 1, 2]), middle([4, 1, 2, 3])], [2, 2.5]);
});
