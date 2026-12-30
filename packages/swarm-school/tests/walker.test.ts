import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf } from '../core/body.ts';
import { brainSize, weightsIn } from '../core/brain.ts';
import { floorHeight, FLOORS, groundOf, trackOf } from '../core/ground.ts';
import { brainOf } from '../core/learners.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, stateSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { HOME, worldOf, type Limits } from '../core/world.ts';
import { RISE, Walker } from '../core/walker.ts';
import { CpuEngine } from '../twin/engine.ts';
import { house } from '../zoo/house.ts';
import { champion, dog } from './walking-dog.ts';

const { episode } = SPEC.world, frame = frameOf(dog), flat = groundOf({ kind: 'flat' }), still = new Float32Array(champion.length);
const walker = (ground = flat, limits: Limits = HOME, brain = champion) => { const w = new Walker(frame, 'network', 1); w.live(worldOf(ground, limits)); w.learn(brain); return w; };

test('a track is the floor again and again, and each stretch begins as high as the one before it ended', () => {
  for (const kind of FLOORS) {
    const floor = groundOf({ kind, ...(kind === 'tilt' ? { degrees: -6 } : {}) }), { ground, long, climb } = trackOf(floor);
    for (let x = -0.39; x < long - 0.41; x += 0.01) assert.equal(floorHeight(ground, x), floorHeight(floor, x), `${kind} at ${x}`);
    for (let x = -0.9; x < 2.1; x += 0.01) assert.ok(Math.abs(floorHeight(ground, x + long) - floorHeight(ground, x) - climb) < 1e-5, `${kind} at ${x}`);
    assert.equal(climb !== 0, kind === 'tilt' || kind === 'steps');
  }
});

test('the walker walks as a creature does in its test, to the bit, and then goes on', () => {
  const w = walker(), state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0);
  // For four seconds, which is before it leaves the first stretch of the floor behind.
  runnerFor(frame, flat, 'network')(champion, state, 0, 0, episode / 2); w.step(episode / 2); assert.equal(w.gone, 0); assert.deepEqual(w.state, state);
  let last = w.lengths; assert.ok(last > 2, `${last} body lengths`); w.due = 2 * last;
  for (let at = w.at; at < 10 * episode; at += SPEC.world.tick) { w.step(SPEC.world.tick); assert.ok(Math.abs(w.lengths - last) < 0.2, `a leap at step ${w.at}`); last = w.lengths; }
  assert.ok(w.gone > 0 && w.x < 3.5); assert.ok(last > 40, `${last} body lengths`); assert.ok(w.falls.every((f) => f.includes(0) && f.includes(1)));
});

test('a new brain takes over in mid-stride, and a new floor begins under the feet', () => {
  const w = walker(); w.step(777 * 10); const before = w.state.slice(), { lengths, at } = w;
  w.learn(still); assert.deepEqual(w.state, before); assert.equal(w.at, at);
  w.live(worldOf(groundOf({ kind: 'steps' }), HOME)); assert.ok(Math.abs(w.lengths - lengths) < 1e-4); assert.ok(Math.abs(w.x - frame.startX) < 1e-5);
  for (let p = 0; p < frame.points; p++) assert.ok(Math.abs(w.state[4 * p + 1]! - before[4 * p + 1]!) < 1e-6);
  w.learn(champion); w.due = 7; w.step(10 * episode); assert.ok(w.lengths > lengths + 20 && w.climbed > 0.1, `${w.lengths - lengths} body lengths up the steps`);
});

test('one that fell lies there for a moment, and one that got lost is set on its feet, each where it is', () => {
  const fallen = walker(), over = marksAt(frame) + MARK.over; fallen.step(500); const { lengths } = fallen;
  fallen.live(worldOf(flat, { ...HOME, weight: 12 })); fallen.state[over] = 1; fallen.step(RISE.after); assert.equal(fallen.rose, 0); fallen.step(10); assert.equal(fallen.rose, 1); assert.equal(fallen.state[over], 0); assert.ok(Math.abs(fallen.lengths - lengths) < 1.5);
  // The tent stands without a brain. A dog folds up.
  const tent = frameOf(house.find(({ id }) => id === 'tent')!), idle = (ground = flat) => { const w = new Walker(tent, 'network', 1); w.live(worldOf(ground, HOME)); w.learn(new Float32Array(brainSize('network', tent))); return w; };
  const lost = idle(); lost.step(2 * episode); assert.equal(lost.rose, 0, 'a brain that never moved is not lost');
  lost.due = 8; lost.step(episode); assert.equal(lost.rose, 1);
  // One that has spent its first store is slower than in its test, and is let be.
  const tired = walker(flat, { ...HOME, energy: 1.5 }); tired.step(episode); tired.due = tired.lengths; tired.step(5 * episode); assert.ok(tired.lengths > tired.due && tired.rose <= 1, `${tired.lengths} body lengths, set on its feet ${tired.rose} times`);
  // Not into the pit again, and not onto the ice.
  for (const kind of ['gap', 'ice'] as const) { const stuck = idle(groundOf({ kind })); stuck.due = 8; for (let p = 0; p < tent.points; p++) stuck.state[4 * p]! += 0.65; stuck.step(episode + 10); assert.equal(stuck.rose, 1); for (const p of tent.feet) assert.ok(floorHeight(stuck.track.ground, stuck.state[4 * p]!) === 0 && !(kind === 'ice' && stuck.state[4 * p]! < SPEC.floor.iceTo && stuck.state[4 * p]! > SPEC.floor.iceFrom)); }
});

test('the walker goes on as any creature of a swarm, from the middle of its test', async () => {
  const swarm = new CpuEngine(), creature = 5, size = stride(frame), limits = { ...HOME, weight: 12 }, mine = () => swarm.state.slice(creature * size, (creature + 1) * size);
  await swarm.setup({ body: dog, ground: flat, limits, brain: 'network', method: 'es', n: 8, seed: 3 }); swarm.setMiddle(champion); swarm.perturb(9); swarm.reset(); swarm.step(400);
  const brain = brainOf('es', champion, weightsIn('network', frame), 3, 9, creature); assert.deepEqual(brain, swarm.brains.slice(creature * champion.length, (creature + 1) * champion.length));
  const w = walker(flat, limits); w.step(1300); w.become(mine(), swarm.at, 10, 0); w.learn(brain); w.step(200); swarm.step(200);
  assert.deepEqual(w.state, mine()); assert.equal(w.gone, 10);
});

test('a picture between two ticks lies between them, also where a stretch of the floor is left behind', () => {
  const walker = new Walker(frame, 'network', 1), place = () => walker.gone + walker.x, middle = (state: Float32Array) => { let sum = 0; for (let p = 0; p < frame.points; p++) sum += frame.mass[p]! * state[PLACE * p]!; return walker.gone + sum / frame.points; };
  walker.live(worldOf(flat)); assert.deepEqual(walker.between(0.5), walker.state); walker.learn(champion); let moved = 0, stretches = 0;
  for (let i = 0; i < 3000; i++) {
    const before = place(), { gone } = walker; walker.step(SPEC.world.tick); const now = place();
    assert.ok(Math.abs(middle(walker.between(0)) - before) < 1e-4 && Math.abs(middle(walker.between(1)) - now) < 1e-4 && Math.abs(middle(walker.between(0.5)) - (before + now) / 2) < 1e-4, `step ${walker.at}`);
    moved = Math.max(moved, Math.abs(now - before)); stretches += Number(walker.gone !== gone);
  }
  assert.ok(moved > 0 && stretches > 0);
});
