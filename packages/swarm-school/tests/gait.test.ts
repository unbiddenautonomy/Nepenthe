import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize } from '../core/brain.ts';
import { feetOf, gaitOf, gauge, pushOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { rest, stateSize } from '../core/sim.ts';
import { worldOf } from '../core/world.ts';
import { sentenceOf } from '../room/gait.ts';
import { houseRacer } from '../zoo/champions.ts';
import { house } from '../zoo/house.ts';

const flat = worldOf(groundOf({ kind: 'flat' })), near = (got: number, want: number, what: string, within = 1e-4) => assert.ok(Math.abs(got - want) <= within * Math.max(1, Math.abs(want)), `${what}: got ${got}, wanted ${want}`);
/** A triangle of 3, 4 and 5: 0.2 long, 0.15 high, with its centre 0.05 up. Only the upright side and the long one are muscles. */
const wedge: Body = { v: 1, id: 'wedge', name: 'Wedge', points: [[0, 0], [8, 0], [0, 6]], springs: [[0, 1, 0], [0, 2, 1], [1, 2, 1]] };

test('the numbers match a walk of four steps that was worked out by hand', () => {
  const frame = frameOf(wedge), state = new Float32Array(stateSize(frame, 1)), walk = gauge(frame, flat, 4);
  rest(frame, state, 0);
  /** Moves the whole body, sets the head's upward speed and pulls the two muscles. */
  const step = (x: number, y: number, up: number, first: number, second: number) => { for (let p = 0; p < 3; p++) { state[4 * p]! += x; state[4 * p + 1]! += y; } state[4 * 2 + 3] = up; state[4 * 3] = first; state[4 * 3 + 1] = second; walk.add(state); };
  // The upright muscle lengthens by its whole stroke, 0.0225, while its spring still has its length at rest: 30000 x 0.0225 x 0.01125 = 7.59375 given.
  step(0.01, 0, 0, 1, 0);
  // It goes back, which is given back and not refunded. Every foot leaves the floor, and the head is at 0.48 upward: 0.48 / 0.004 = 120, or 25 gravities.
  step(0.01, 0.01, 0.48, 0, 0);
  // The long one, 0.25, shortens by a stroke of 0.0375: 30000 x 0.0375 x 0.01875 = 21.09375. The head stops again.
  step(0.01, 0, 0, 0, -1);
  // Down again, with the head as it is.
  step(0.01, -0.01, 0, 0, -1);
  const { distance, froude, cost, jolt, air, dragged, tilt, falls } = walk.read();
  near(distance, 0.04 / 0.2, 'distance');
  // 0.04 in 0.016 seconds is a speed of 2.5.
  near(froude, 6.25 / (4.8 * 0.05), 'speed for its size');
  near(cost!, (7.59375 + 21.09375) / (3 * 4.8 * 0.04), 'energy per distance');
  near(jolt, Math.sqrt((25 * 25 + 25 * 25) / 4), 'jolts');
  near(tilt, 0, 'tilt');
  assert.equal(air, 0.5); assert.equal(dragged, 0); assert.deepEqual(falls.map((f) => [...f]), [[1, 0, 0, 1], [1, 0, 0, 1]]);
  // The hindmost feet are the only two. The left one has the upright muscle, 0.15 high, and the right one the long one, which is as high: 30000 x 0.15 x 0.3 / 14.4.
  near(pushOf(frame, flat), 93.75, 'push for its weight');
});

test('a body at rest has every foot down all the time, no speed and no jolt', () => {
  for (const body of house) {
    const frame = frameOf(body), { distance, froude, cost, jolt, air, dragged, tilt, falls } = gaitOf(frame, flat, 'network', new Float32Array(brainSize('network', frame)));
    assert.equal(falls.length, body.points.filter(([, y]) => y === 0).length); assert.ok(falls.every((f) => f.length === 1000 && f.every((on) => on === 1)), body.id);
    assert.equal(air, 0); assert.equal(dragged, 0); assert.equal(cost, null); near(distance, 0, body.id, 1e-3); near(tilt, 0, body.id, 0.1); near(froude, 0, body.id, 1e-6);
    // Its springs settle under its weight in the first few steps, which comes to a fraction of a gravity over the whole time.
    near(jolt, 0, body.id, 0.5);
  }
});

test('feet are the points that touch the floor at rest, from hind to fore, and the dog pushes with 34 times its weight', () => {
  const dog = frameOf(house[0]!), feet = feetOf(dog);
  assert.ok(feet.length === 4 && feet.every((p, i) => dog.y[p] === 0 && (!i || dog.x[p]! > dog.x[feet[i - 1]!]!)));
  near(pushOf(dog, flat), 34.1, 'push', 0.01);
});

test('the sentence comes from the numbers', () => {
  const body = house[0]!, { brain } = houseRacer(body), gait = gaitOf(frameOf(body), flat, 'network', brain);
  assert.equal(sentenceOf(gait), `It bounds, with every foot off the ground ${Math.round(100 * gait.air)}% of the time, because energy, falls and weight cost it nothing.`);
  assert.equal(sentenceOf({ ...gait, air: 0.14 }), 'It keeps a foot on the ground 86% of the time.');
  assert.match(sentenceOf({ ...gait, dragged: 0.4 }), /^It drags itself along, with its body on the floor 40%/);
  assert.equal(sentenceOf({ ...gait, distance: 0.05 }), 'It has not learned to move yet.'); assert.equal(sentenceOf({ ...gait, distance: -2 }), 'It moves backwards.');
});
