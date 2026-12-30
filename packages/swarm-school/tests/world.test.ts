import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brainSize, firstBrain } from '../core/brain.ts';
import { frameOf, type Body, type Frame } from '../core/body.ts';
import { allIce, floorHeight, groundOf, type Ground } from '../core/ground.ts';
import { noise } from '../core/rng.ts';
import { rest, runnerFor, score, stateSize, STEP } from '../core/sim.ts';
import { SPEC, specText } from '../core/spec.ts';
import { fingerprint } from '../core/rng.ts';
import { goldenScores, recorded } from '../scripts/golden.ts';
import { randomBody } from '../scripts/random-body.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);
const flat = groundOf({ kind: 'flat' });
const table: Body = { v: 1, id: 'table', name: 'Table', points: [[0, 0], [4, 0], [8, 0], [0, 4], [4, 4], [8, 4]], springs: [[0, 1, 1], [1, 2, 1], [3, 4, 1], [4, 5, 1], [0, 3, 1], [1, 4, 1], [2, 5, 1], [0, 4, 1], [1, 3, 1], [1, 5, 1], [2, 4, 1]] };

/** One creature at rest, and a way to move it on. */
function one(body: Body, ground: Ground = flat, brain?: Float32Array) {
  const frame = frameOf(body), state = new Float32Array(stateSize(frame, 1)), numbers = brain ?? new Float32Array(brainSize('network', frame)), run = runnerFor(frame, ground, 'network');
  rest(frame, state, 0);
  return { frame, state, go: (from: number, steps: number) => run(numbers, state, 0, from, steps) };
}
const centre = (frame: Frame, state: Float32Array, part: number) => frame.mass.reduce((sum, heavy, p) => sum + heavy * state[p * 4 + part]!, 0) / frame.points;
const quickest = (frame: Frame, state: Float32Array) => Math.max(...state.subarray(0, frame.points * 4).filter((_, i) => i % 4 > 1).map(Math.abs));

test('a body with a zero brain stands still for a whole episode, and its muscles give way a little', () => {
  const { frame, state, go } = one(table);
  go(0, SPEC.world.episode);
  frame.x.forEach((x, p) => { near(state[p * 4]!, x, 0.001, `x of point ${p}`); near(state[p * 4 + 1]!, frame.y[p]!, 0.003, `y of point ${p}`); });
  near(score(frame, state, 0), 0, 1e-3, 'score');
});

test('a dropped body falls as gravity says, lands and settles', () => {
  const { frame, state, go } = one(table);
  for (let p = 0; p < frame.points; p++) state[p * 4 + 1]! += 0.5;
  let y = centre(frame, state, 1), v = 0;
  for (let i = 0; i < 50; i++) { v -= 0.002 * 12; y += 0.002 * v; }
  go(0, 50); near(centre(frame, state, 1), y, 1e-5, 'height after 50 steps'); near(centre(frame, state, 3), v, 1e-5, 'speed after 50 steps');
  go(50, 5950);
  assert.ok(quickest(frame, state) < 1e-3, `still moving at ${quickest(frame, state)}`);
  frame.y.forEach((rested, p) => near(state[p * 4 + 1]!, rested, 0.003, `height of point ${p}`));
});

test('springs push both ways alike, so a body in the air cannot steer itself', () => {
  const frame = frameOf(table), brain = Float32Array.from({ length: brainSize('network', frame) }, (_, j) => noise(3, 1, 1, j) * 0.15), { state, go } = one(table, flat, brain);
  for (let p = 0; p < frame.points; p++) state[p * 4 + 1]! += 5;
  const before = centre(frame, state, 0);
  go(0, 400);
  assert.ok(Math.min(...frame.y.map((_, p) => state[p * 4 + 1]!)) > 0.5, 'it is still in the air');
  near(centre(frame, state, 0), before, 1e-5, 'sideways drift');
  assert.ok(state.subarray(0, frame.points * 4).some((n, i) => i % 4 === 2 && Math.abs(n) > 1e-3), 'its points do move');
});

test('a pressed foot holds on a slope, and slides on ice', () => {
  const onSlope = (ground: Ground) => {
    const { frame, state, go } = one(table, ground);
    for (let p = 0; p < frame.points; p++) { state[p * 4]! += 1.5; state[p * 4 + 1]! += 0.4; }
    go(0, 3000); const from = centre(frame, state, 0); go(3000, 1000);
    for (let p = 0; p < frame.points; p++) assert.ok(state[p * 4 + 1]! > floorHeight(ground, state[p * 4]!) - 1e-5, 'a point is under the floor');
    return centre(frame, state, 0) - from;
  };
  near(onSlope(groundOf({ kind: 'tilt', degrees: 10 })), 0, 1e-4, 'creep on ordinary ground');
  const icy = groundOf({ kind: 'tilt', degrees: 10 }); icy.slide.fill(1 - SPEC.floor.iceGrip);
  assert.ok(onSlope(icy) < -0.005, `slid ${onSlope(icy)}`);
  assert.ok(allIce().slide.every((s) => Math.abs(s - 0.9) < 1e-6));
});

test('two runs give identical bits, and so does any slice length', () => {
  for (const seed of [1, 2, 3]) {
    const body = randomBody(seed), brain = firstBrain('network', frameOf(body), seed, 0.5), ended = [SPEC.world.episode, SPEC.world.tick, 100, SPEC.world.episode].map((slice) => {
      const { state, go } = one(body, flat, brain);
      for (let at = 0; at < SPEC.world.episode; at += slice) go(at, slice);
      return fingerprint(state);
    });
    assert.equal(new Set(ended).size, 1);
  }
});

test('no body and no brain can make a number that is not finite', () => {
  for (let seed = 0; seed < 60; seed++) {
    const body = randomBody(seed), frame = frameOf(body), wild = Float32Array.from({ length: brainSize('network', frame) }, (_, j) => noise(seed, 1, 1, j) * 100), { state, go } = one(body, groundOf({ kind: (['flat', 'steps', 'gap'] as const)[seed % 3]! }), wild);
    go(0, SPEC.world.episode);
    assert.ok(state.every(Number.isFinite) && quickest(frame, state) <= STEP.topSpeed, body.id);
  }
});

test('twelve golden creatures end where they were recorded, to the bit', () => {
  const now = goldenScores();
  assert.equal(fingerprint(specText()), recorded().spec, 'the spec changed: record the golden scores again');
  assert.deepEqual(now, recorded());
});
