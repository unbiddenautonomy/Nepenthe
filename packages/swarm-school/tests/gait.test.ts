import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize, firstBrain } from '../core/brain.ts';
import { fallsWhenShoved, feetOf, gaitOf, gauge, pushOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { PLACE, rest, runnerFor, STEP, stateSize } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { HOME, STOPS, STRENGTH, worldOf } from '../core/world.ts';
import { sentenceOf } from '../room/gait.ts';
import { changes, inShort } from '../room/words.ts';
import { houseRacer } from '../zoo/champions.ts';
import { house } from '../zoo/house.ts';
import { champion, dog } from './walking-dog.ts';

const ground = groundOf({ kind: 'flat' }), flat = worldOf(ground), near = (got: number, want: number, what: string, within = 1e-4) => assert.ok(Math.abs(got - want) <= within * Math.max(1, Math.abs(want)), `${what}: got ${got}, wanted ${want}`);
/** A triangle of 3, 4 and 5: 0.2 long, 0.15 high, with its centre 0.05 up. Only the upright side and the long one are muscles. */
const wedge: Body = { v: 1, id: 'wedge', name: 'Wedge', points: [[0, 0], [8, 0], [0, 6]], springs: [[0, 1, 0], [0, 2, 1], [1, 2, 1]] };

test('the numbers match a walk of four ticks that was worked out by hand', () => {
  const frame = frameOf(wedge), state = new Float32Array(stateSize(frame, 1)), { tick } = SPEC.world, walk = gauge(frame, flat, 4 * tick);
  rest(frame, state, 0);
  /** Moves the whole body, sets the head's upward speed and pulls the two muscles, and leaves it so for the ten steps of a tick. */
  const step = (x: number, y: number, up: number, first: number, second: number) => { for (let p = 0; p < 3; p++) { state[4 * p]! += x; state[4 * p + 1]! += y; } state[4 * 2 + 3] = up; state[4 * 3] = first; state[4 * 3 + 1] = second; for (let i = 0; i < tick; i++) walk.add(state); };
  // Each muscle pulls 28.6 times the body's weight of 3 x 12 for each body length, times its own length in body lengths. The upright one, 0.15 long in a
  // body of 0.2, is as stiff as 28.6 x 36 x 0.15 / 0.04 = 3861. Its stroke is 0.0657 x 0.2 x the root of 0.2 / 0.15, or 0.015173. It lengthens by all
  // of it while its spring still has its length at rest, and gives 3861 x 0.015173 x 0.015173 / 2 = 0.44443.
  step(0.01, 0, 0, 1, 0);
  // It goes back, which is given back and not refunded. Every foot leaves the floor, and the head is at 0.48 upward after one tick: 0.48 / 0.02 = 24, or 2 gravities.
  step(0.01, 0.01, 0.48, 0, 0);
  // The long one, 0.25, is as stiff as 6435, and its stroke is 0.011753. It gives just as much, 0.44443, because every muscle can do the same work. The head stops again.
  step(0.01, 0, 0, 0, -1);
  // Down again, with the head as it is.
  step(0.01, -0.01, 0, 0, -1);
  const { distance, froude, cost, jolt, air, dragged, tilt, falls } = walk.read();
  near(distance, 0.04 / 0.2, 'distance');
  // 0.04 in 0.08 seconds is a speed of 0.5, and its hip is at two thirds of its height, 0.1.
  near(froude, 0.25 / (12 * 0.1), 'speed for its size');
  near(cost!, (0.44443 + 0.44443) / (3 * 12 * 0.04), 'energy per distance');
  near(jolt, Math.sqrt((2 * 2 + 2 * 2) / 4), 'jolts');
  near(tilt, 0, 'tilt');
  assert.equal(air, 0.5); assert.equal(dragged, 0); assert.deepEqual(falls.map((f) => [0, 1, 2, 3].map((t) => f.subarray(t * tick, (t + 1) * tick).reduce((a, b) => a + b, 0) / tick)), [[1, 0, 0, 1], [1, 0, 0, 1]]);
  // The hindmost feet are the only two. The left one has the upright muscle, 0.15 high, and the right one the long one, which leans: (3861 x 0.015173 + 6435 x 0.011753 x 0.15 / 0.25) / 36.
  near(pushOf(frame, flat), 2.8878, 'push for its weight');
});

test('a body that stands has every foot down all the time, no speed and no jolt', () => {
  // The dog, the giraffe and the person fold up without a brain, as `drawing.test.ts` shows. The kangaroo and the ostrich sway from heel to toe.
  const steady = house.filter(({ id }) => !['hound', 'giraffe', 'person', 'kangaroo', 'ostrich'].includes(id)); assert.equal(steady.length, 6);
  for (const body of steady) {
    const frame = frameOf(body), { distance, froude, cost, jolt, air, dragged, tilt, falls } = gaitOf(frame, flat, 'network', new Float32Array(brainSize('network', frame)));
    assert.equal(falls.length, body.points.filter(([, y]) => y === 0).length); assert.ok(falls.every((f) => f.length === SPEC.world.episode && f.reduce((a, on) => a + on, 0) > 0.99 * f.length), body.id);
    assert.equal(air, 0); assert.equal(dragged, 0); assert.equal(cost, null); near(distance, 0, body.id, 0.04); near(tilt, 0, body.id, 2); near(froude, 0, body.id, 1e-6);
    // Its muscles settle under its weight in the first second. That is under one gravity over the whole time. Those without bones come to rest then, and those on long legs go on swaying a little.
    near(jolt, 0, body.id, 1);
    const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); runnerFor(frame, ground, 'network', {}, STEP)(new Float32Array(brainSize('network', frame)), state, 0, 0, SPEC.world.episode);
    for (let p = 0; p < frame.points; p++) near(Math.hypot(state[p * PLACE + 2]!, state[p * PLACE + 3]!), 0, `${body.id}, point ${p}`, body.springs.every(([, , muscle]) => muscle) ? 2e-3 : 0.25);
  }
});

test('feet are the points that touch the floor at rest, from hind to fore, and the dog pushes as hard as real dogs do', () => {
  const frame = frameOf(dog), feet = feetOf(frame);
  assert.ok(feet.length === 4 && feet.every((p, i) => frame.y[p] === 0 && (!i || frame.x[p]! >= frame.x[feet[i - 1]!]!)));
  // Alexander measured 3.2 times its weight for a dog that jumps.
  near(pushOf(frame, flat), 3.85, 'push', 0.01);
});

test('the sentence comes from the numbers', () => {
  const gait = gaitOf(frameOf(dog), flat, 'network', champion);
  assert.equal(sentenceOf(gait), 'It walks: a foot is on the ground all the time.');
  for (const [air, says] of [[0.14, 'It runs, with every foot off the ground 14% of the time.'], [0.3, 'It hops, with every foot off the ground 30% of the time.'], [0.6, 'It bounds, with every foot off the ground 60% of the time.']] as const) assert.equal(sentenceOf({ ...gait, air }), says);
  assert.equal(sentenceOf({ ...gait, steps: 3050, ended: 'fall' }), 'It walks: a foot is on the ground all the time. It fell after 6.1 seconds.'); assert.equal(sentenceOf({ ...gait, steps: 1050, ended: 'fall' }), 'It sets out, and falls after 2.1 seconds.');
  assert.match(sentenceOf({ ...gait, dragged: 0.4 }), /^It drags itself along, with its body on the floor 40%/);
  assert.equal(sentenceOf({ ...gait, distance: 0.05 }), 'It has not learned to move yet.'); assert.equal(sentenceOf({ ...gait, distance: -2 }), 'It moves backwards.');
});

test('a creature is shoved through twenty walks, and one that never learned to stay up falls more often', () => {
  const walks = Array.from({ length: 20 }, (_, i) => i);
  for (const body of house.slice(0, 3)) {
    const frame = frameOf(body), { brain } = houseRacer(body), count = (of: number[], numbers = brain) => fallsWhenShoved(frame, flat, 'network', numbers, of), falls = count(walks), wild = firstBrain('network', frame, 1, 1);
    assert.ok(falls < count(walks, wild), `${body.id} falls in ${falls} of 20`); assert.equal(count(walks.slice(0, 10)) + count(walks.slice(10)), falls);
  }
});

test('a change has a name of its own on the graphs', () => {
  const was = worldOf(ground), names = (now: Parameters<typeof changes>[1]) => changes(was, now).join(', ');
  assert.equal(names(worldOf(groundOf({ kind: 'ice' }), { ...HOME, energy: STOPS.energy[3], weight: 48, air: STOPS.air[2], grip: 0.3 })), 'Ice, Energy 0.4, Weight 4×, Light air, Grip 30%'); assert.equal(names(worldOf(ground, HOME, Float32Array.of(1, STRENGTH.weak, 0, 0))), '2 slack, 1 weak'); assert.equal(names(worldOf(ground)), '');
  assert.equal(inShort(worldOf(ground), 'walk'), 'As every creature is met');
  assert.equal(inShort(worldOf(ground, { ...HOME, energy: STOPS.energy[3], weight: 24, fragility: 0, air: STOPS.air[1], joints: 0 }), 'walk'), 'Changed: energy 0.4 a second, 2× as heavy, unbreakable, thin air, joints that do not rub');
});
test('a run that a fall ended says so', () => {
  const endOf = (limits: object) => gaitOf(frameOf(dog), worldOf(ground, { ...HOME, weight: 48, ...limits }), 'network', champion).ended;
  // A brain that learned to walk at home, in a body that is four times as heavy.
  assert.equal(endOf({ fragility: 0 }), null); assert.equal(endOf({}), 'fall');
});
