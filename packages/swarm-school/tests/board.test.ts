import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOARD, GROUPS, SEEDS } from '../board/plan.ts';
import { estimate, interquartileMean, profile, TIMES } from '../board/stats.ts';
import { SPEC } from '../core/spec.ts';

const theirs = JSON.parse(readFileSync(new URL('./fixtures/rliable.json', import.meta.url), 'utf8')) as { scores: number[][]; all: { mean: number; low: number; high: number }; one: { mean: number; low: number; high: number }; marks: number[]; profile: number[] };

test('the statistics match the library that the method\'s authors wrote', () => {
  for (const [rows, them] of [[theirs.scores, theirs.all], [theirs.scores.slice(5), theirs.one]] as const) {
    const ours = estimate(rows, TIMES.headline);
    assert.ok(Math.abs(ours.mean - them.mean) < 1e-12, 'the mean itself has no luck in it');
    // The two ends come from other random draws than theirs, so they agree to within the luck of 50,000 draws.
    const width = them.high - them.low;
    for (const end of ['low', 'high'] as const) assert.ok(Math.abs(ours[end] - them[end]) < 0.015 * width, `${end}: ${ours[end]} and ${them[end]}`);
  }
  profile(theirs.scores, theirs.marks).forEach((share, i) => assert.ok(Math.abs(share - theirs.profile[i]!) < 1e-12));
});

test('a run that never got there counts as a failure and is never dropped', () => {
  const some = [9, 10, 11, 12, 13, 14, 15, 16], never = Infinity;
  assert.equal(interquartileMean([1, 2, 3, 4, 5, 6, 7, 8]), 4.5); assert.equal(interquartileMean([...some, never, never]), 13.5);
  const few = estimate([[...some, never, never]], 2000), many = estimate([[...some.slice(4), never, never, never, never]], 2000);
  assert.ok(Number.isFinite(few.mean) && few.high === never, 'two failures in ten leave the mean, and an interval without an end'); assert.equal(many.mean, never);
  assert.deepEqual(estimate(theirs.scores, 500), estimate(theirs.scores, 500));
});

test('the plan holds twenty fresh seeds for every line, and no line twice', () => {
  assert.equal(new Set(GROUPS.map((g) => g.id)).size, GROUPS.length); assert.equal(SEEDS.length, 20); assert.equal(new Set(SEEDS).size, 20);
  assert.ok(SEEDS.every((s) => s > 1000), 'seeds that no setting was chosen on');
  for (const g of GROUPS) { assert.equal(g.n % 2, 0); assert.ok(g.generations > 0 && (g.floors ? g.brain === 'network' && g.method === 'es' : true)); }
  // The rivals and the other brains spend exactly what the evolution strategy spends.
  assert.equal(new Set(GROUPS.filter((g) => !g.untilHalfWalks).map((g) => g.n * g.generations)).size, 1);
  assert.ok(BOARD.floors.every((f) => f.kind !== 'tilt' || Math.abs(f.degrees) <= SPEC.floor.steepest));
});
