import assert from 'node:assert/strict';
import { test } from 'node:test';
import { start } from '../core/layout.ts';
import { gap, RADIUS, shapesOn, wallGap } from '../core/shapes.ts';
import { SPEC } from '../core/spec.ts';
import { move, moveOf, step } from '../core/step.ts';
import { AT, blank, fingerprintOf, put, restore, snapshot, type World } from '../core/world.ts';
import { goldenEpisodes, recorded } from '../scripts/golden.ts';
import { wildMoves } from '../scripts/random-moves.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);
const DEGREE = Math.PI / 180;
function table(fingerX: number, fingerY: number): World { const w = blank(); w[AT.finger] = w[AT.target] = fingerX; w[AT.finger + 1] = w[AT.target + 1] = fingerY; return w; }
const aim = (w: World, x: number, y: number) => { w[AT.target] = x; w[AT.target + 1] = y; };
const run = (w: World, steps: number) => { for (let i = 0; i < steps; i++) step(w); };

test('rest: with the fingertip held still nothing moves in 300 moves', () => {
  for (let n = 0; n < 20; n++) {
    const w = start('D', n), before = snapshot(w);
    for (let m = 0; m < 300; m++) move(w, w[AT.target]!, w[AT.target + 1]!);
    before[AT.step] = 3000; assert.deepEqual(w, before); assert.equal(moveOf(w), 300);
  }
});

test('stop: a thali pushed for a second and let go comes to rest within 0.01', () => {
  const w = table(0.2, 0.5); put(w, 'thali', 0.32, 0.5);
  aim(w, 0.9, 0.5); run(w, 100);
  const let_go = w[AT.thali + 1]!; assert.ok(let_go > 0.5, `it moved to ${let_go}`);
  aim(w, 0.1, 0.5); run(w, 300);
  near(w[AT.thali + 1]!, let_go, 0.01, 'where it stopped'); near(w[AT.thali + 5]!, 0, 1e-9, 'its speed');
});

test('straight push: a thali pushed through its middle goes that way, in each of 24 directions', () => {
  for (let d = 0; d < 24; d++) {
    const a = d * 15 * DEGREE, x = Math.cos(a), y = Math.sin(a), back = RADIUS.thali + RADIUS.finger + 0.01, w = table(0.5 - 0.15 * x - back * x, 0.5 - 0.15 * y - back * y);
    put(w, 'thali', 0.5 - 0.15 * x, 0.5 - 0.15 * y);
    for (let m = 0; m < 12; m++) move(w, w[AT.finger]! + 0.12 * x, w[AT.finger + 1]! + 0.12 * y);
    const mx = w[AT.thali + 1]! - 0.5 + 0.15 * x, my = w[AT.thali + 2]! - 0.5 + 0.15 * y;
    assert.ok(Math.hypot(mx, my) > 0.15, `${d * 15} degrees: it moved ${Math.hypot(mx, my)}`);
    near(Math.atan2(mx * y - my * x, mx * x + my * y) / DEGREE, 0, 3, `${d * 15} degrees`);
  }
});

test('turn: a spoon pushed near one end turns, and pushed at its middle it slides', () => {
  const pushAt = (along: number) => {
    const w = table(0.5 + along, 0.3); put(w, 'spoon', 0.5, 0.36);
    for (let m = 0; m < 10; m++) move(w, w[AT.finger]!, w[AT.finger + 1]! + 0.08);
    return { turned: Math.atan2(w[AT.spoon + 4]!, w[AT.spoon + 3]!) / DEGREE, went: w[AT.spoon + 2]! - 0.36 };
  };
  assert.ok(pushAt(0.06).turned > 30); assert.ok(pushAt(-0.06).turned < -30);
  const middle = pushAt(0); near(middle.turned, 0, 5, 'the turn'); assert.ok(middle.went > 0.05, `it went ${middle.went}`);
});

/** The fingertip arrives at a tumbler at a set speed, and keeps on. */
function meet(speed: number): World {
  const w = table(0.3, 0.5); put(w, 'tumbler', 0.5, 0.5);
  for (let i = 0; i < 300 && w[AT.push] === 0; i++) { aim(w, w[AT.finger]! + 0.2 * speed + 0.0, 0.5); w[AT.fingerSpeed] = speed; step(w); }
  assert.ok(w[AT.push]! > 0, 'they met');
  for (let m = 0; m < 5; m++) move(w, w[AT.finger]! + 0.2 * speed, 0.5);
  return w;
}
test('tumbler: it tips when it is hit at full speed, and slides upright when it is touched gently', () => {
  assert.equal(meet(SPEC.finger.speed)[AT.tipped], 1);
  const gentle = meet(SPEC.finger.speed / 6); assert.equal(gentle[AT.tipped], 0); assert.ok(gentle[AT.tumbler + 1]! > 0.51, 'it slid');
});

test('no sinking: whatever the fingertip does, nothing overlaps by 0.005, leaves the table or stops being a number', () => {
  let deepest = 0, tipped = 0;
  for (let e = 0; e < 400; e++) {
    const w = start('D', e), next = wildMoves(e);
    for (let m = 0; m < 300; m++) {
      const [x, y] = next(w, m); aim(w, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
      for (let i = 0; i < 10; i++) {
        step(w);
        const shapes = shapesOn(w);
        for (let a = 0; a < 4; a++) { deepest = Math.max(deepest, -wallGap(shapes[a]![1])); for (let b = a + 1; b < 4; b++) deepest = Math.max(deepest, -gap(shapes[a]![1], shapes[b]![1])); }
      }
      assert.ok(w.every(Number.isFinite));
    }
    near(Math.hypot(w[AT.spoon + 3]!, w[AT.spoon + 4]!), 1, 1e-12, 'the spoon\'s direction'); tipped += w[AT.tipped]!;
  }
  assert.ok(deepest <= 0.005, `an overlap of ${deepest}`); assert.ok(tipped > 100, 'some tumblers tip');
});

test('repeat: a snapshot plays on as the table did, and the golden episodes end where they were recorded, twice', () => {
  const w = start('D', 3), next = wildMoves(3), moves = Array.from({ length: 200 }, (_, m) => { const to = next(w, m); move(w, ...to); return to; }), again = start('D', 3);
  let kept: World | null = null;
  moves.forEach(([x, y], m) => { if (m === 90) kept = snapshot(again); move(again, x, y); });
  assert.equal(fingerprintOf(again), fingerprintOf(w));
  restore(again, kept!); moves.slice(90).forEach(([x, y]) => move(again, x, y)); assert.equal(fingerprintOf(again), fingerprintOf(w));
  assert.deepEqual(goldenEpisodes(), recorded()); assert.deepEqual(goldenEpisodes(), recorded());
});
