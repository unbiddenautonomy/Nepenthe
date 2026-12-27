import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize } from '../core/brain.ts';
import { fallsWhenShoved, feetOf, gaitOf, gauge, pushOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, STEP, stateSize } from '../core/sim.ts';
import { FREE, STRENGTH, worldOf } from '../core/world.ts';
import { sentenceOf } from '../room/gait.ts';
import { changes, inShort, settingOf } from '../room/words.ts';
import { houseRacer } from '../zoo/champions.ts';
import { hasBones, house, likeAnAnimal } from '../zoo/house.ts';
import { champion, dog } from './bounder.ts';

const ground = groundOf({ kind: 'flat' }), flat = worldOf(ground), near = (got: number, want: number, what: string, within = 1e-4) => assert.ok(Math.abs(got - want) <= within * Math.max(1, Math.abs(want)), `${what}: got ${got}, wanted ${want}`);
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
    assert.equal(air, 0); assert.equal(dragged, 0); assert.equal(cost, null); near(distance, 0, body.id, 2e-3); near(tilt, 0, body.id, 0.3); near(froude, 0, body.id, 1e-6);
    // Its springs settle under its weight in the first second, and the camel's hump the most. That is under one gravity over the whole time, and then it stands still.
    near(jolt, 0, body.id, 1);
    const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); runnerFor(frame, ground, 'network', {}, STEP)(new Float32Array(brainSize('network', frame)), state, 0, 0, 1000);
    for (let p = 0; p < frame.points; p++) near(Math.hypot(state[p * PLACE + 2]!, state[p * PLACE + 3]!), 0, `${body.id}, point ${p}`, 2e-3);
  }
});

test('feet are the points that touch the floor at rest, from hind to fore, and the dog pushes with 34 times its weight', () => {
  const frame = frameOf(dog), feet = feetOf(frame);
  assert.ok(feet.length === 4 && feet.every((p, i) => frame.y[p] === 0 && (!i || frame.x[p]! > frame.x[feet[i - 1]!]!)));
  near(pushOf(frame, flat), 34.1, 'push', 0.01);
});

test('the sentence comes from the numbers', () => {
  const gait = gaitOf(frameOf(dog), flat, 'network', champion);
  assert.equal(sentenceOf(gait), `It bounds, with every foot off the ground ${Math.round(100 * gait.air)}% of the time, because energy, falls and weight cost it nothing.`);
  assert.equal(sentenceOf({ ...gait, air: 0.14 }), 'It keeps a foot on the ground 86% of the time.');
  assert.match(sentenceOf({ ...gait, dragged: 0.4 }), /^It drags itself along, with its body on the floor 40%/);
  assert.equal(sentenceOf({ ...gait, distance: 0.05 }), 'It has not learned to move yet.'); assert.equal(sentenceOf({ ...gait, distance: -2 }), 'It moves backwards.');
});

test('the sentence names only what costs nothing, and says what ended the run', () => {
  const gait = { distance: 5, air: 0.6, dragged: 0, steps: 1000, ended: null }, animal = { ...FREE, energy: 1, fragility: 1, weight: 48 } as const;
  assert.equal(sentenceOf(gait, { ...animal, weight: FREE.weight }), 'It bounds, with every foot off the ground 60% of the time, because weight costs it nothing.');
  assert.equal(sentenceOf(gait, { ...animal, fragility: 0 }), 'It bounds, with every foot off the ground 60% of the time, because falls cost it nothing.');
  assert.equal(sentenceOf(gait, animal), 'It bounds, with every foot off the ground 60% of the time.');
  assert.equal(sentenceOf({ ...gait, air: 0.1, steps: 525, ended: 'fall' }, animal), 'It keeps a foot on the ground 90% of the time. It fell after 2.1 seconds.');
});

test('a creature is shoved through twenty walks, and one that never learned to stay up falls more often', () => {
  const walks = Array.from({ length: 20 }, (_, i) => i);
  for (const body of house.filter((b) => hasBones(b.id))) {
    const count = (kind: 'free' | 'animal', of = walks) => fallsWhenShoved(frameOf(body), worldOf(ground, likeAnAnimal(body.id)), 'network', houseRacer(body, kind).brain, of), falls = count('animal');
    assert.ok(falls < count('free'), `${body.id} falls in ${falls} of 20`); assert.equal(count('animal', walks.slice(0, 10)) + count('animal', walks.slice(10)), falls);
  }
});

test('a change has a name of its own on the graphs', () => {
  const was = worldOf(ground), names = (now: Parameters<typeof changes>[1]) => changes(was, now).join(', ');
  assert.equal(names(worldOf(groundOf({ kind: 'ice' }), { ...FREE, energy: 1, weight: 48, air: 1, grip: 0.3 })), 'Ice, Energy 1, Weight 10×, No air, Grip 30%'); assert.equal(names(worldOf(ground, FREE, Float32Array.of(1, STRENGTH.weak, 0, 0))), '2 slack, 1 weak'); assert.equal(names(worldOf(ground)), '');
  assert.equal(settingOf('hound', worldOf(ground)), 'free'); assert.equal(settingOf('hound', worldOf(ground, likeAnAnimal('hound'))), 'animal'); assert.equal(settingOf('hound', worldOf(ground, { ...likeAnAnimal('hound'), weight: 7 })), null);
  assert.equal(inShort('hound', worldOf(ground, likeAnAnimal('hound'))), `Like an animal: energy 1.5 a second, ${likeAnAnimal('hound').weight / FREE.weight}× as heavy, a fall ends its run, thin air, joints that rub`);
});
test('what ended a run is told apart: a body on the floor, or a hard landing', () => {
  const frame = frameOf(dog), brain = champion;
  const under = (limits: object) => worldOf(ground, { ...FREE, weight: 48, ...limits });
  const endOf = (limits: object) => gaitOf(frame, under(limits), 'network', brain).ended;
  // A brain that learned to bound without weight, in a body that is ten times as heavy.
  assert.equal(endOf({}), null); assert.equal(endOf({ fragility: 1 }), 'fall');
  // A heavy creature that is dropped from above its own height lands on its feet, and that is too hard.
  const state = new Float32Array(stateSize(frame, 1)), next = new Float32Array(state.length), feel = gauge(frame, under({ fragility: 2 }), 10), fast = -2 * Math.sqrt(48 * Math.max(...frame.y));
  rest(frame, state, 0); for (let p = 0; p < frame.points; p++) state[p * PLACE + 3] = fast;
  feel.add(state); next.set(state); for (let p = 0; p < frame.points; p++) next[p * PLACE + 3] = 0; next[marksAt(frame) + MARK.over] = 1;
  feel.add(next); assert.equal(feel.read().ended, 'landing');
});
