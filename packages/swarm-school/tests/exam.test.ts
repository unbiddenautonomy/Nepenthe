import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf } from '../core/body.ts';
import { beatOf, brainSize, unpackBrain } from '../core/brain.ts';
import type { Setup } from '../core/engine.ts';
import { begin, EXAM, examWorld, gradeOf, lengthsAt, passes, type Exam } from '../core/exam.ts';
import { groundOf } from '../core/ground.ts';
import { readLink } from '../core/link.ts';
import { train } from '../core/run.ts';
import { MARK, marksAt, PLACE, rest, stateSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { HOME, worldOf } from '../core/world.ts';
import { compiled } from '../scripts/lanes.ts';
import { CpuEngine } from '../twin/engine.ts';
import { examiner } from '../twin/examiner.ts';
import { champions } from '../zoo/champions.ts';
import { house } from '../zoo/house.ts';

const flat = groundOf({ kind: 'flat' }), lanes = compiled().module, brainOf = (name: string) => { const read = readLink(champions[name]!.link); assert.ok(read.ok && read.shared.brain); return unpackBrain(read.shared.brain); };

test('a good walker is up on 61 of its 64 starts and keeps up the pace on the middle one', () => {
  const least = Math.ceil(EXAM.upright * EXAM.starts); assert.equal(least, 61);
  for (const [upright, pace, good] of [[least, EXAM.pace, true], [least - 1, 2, false], [EXAM.starts, EXAM.pace - 0.001, false]] as const) assert.equal(passes({ upright, pace }), good);
  // By hand, for the dog: a Froude number of 0.2 is the root of 0.2 x 12 x the height of its hip, for 20 seconds.
  const dog = frameOf(house[0]!), far = (Math.sqrt(0.2 * SPEC.world.gravity * dog.hip) * 20) / dog.length; assert.ok(Math.abs(lengthsAt(dog, undefined, 1) - far) < 1e-3 * far, `${far}`); assert.ok(Math.abs(gradeOf(dog, { upright: 64, lengths: lengthsAt(dog) }).pace - EXAM.pace) < 1e-9);
});
test('every start is another one, near the start line, and the same for whoever asks', () => {
  const frame = frameOf(house[0]!), long = stride(frame), state = new Float32Array(stateSize(frame, EXAM.starts)), ahead = marksAt(frame) + MARK.phase, ticks = Array.from({ length: EXAM.starts }, (_, i) => { begin(frame, state, i); return state[i * long + ahead]!; }), beat = beatOf(frame), again = new Float32Array(long);
  assert.ok(ticks.every((t) => Number.isInteger(t) && t >= 0 && t < beat)); assert.ok(new Set(ticks).size > beat / 2, 'they begin all over the beat');
  assert.equal(new Set(ticks.map((_, i) => state.slice(i * long, (i + 1) * long).join())).size, EXAM.starts);
  begin(frame, again, 0, 7); assert.deepEqual(again, state.slice(7 * long, 8 * long));
  const still = new Float32Array(long); rest(frame, still, 0); for (let p = 0; p < frame.points; p++) assert.deepEqual(state.slice(PLACE * p, PLACE * p + 2), still.slice(PLACE * p, PLACE * p + 2));
});
test('the champions of the zoo came to what is stored with them, with the fast lanes and without', () => {
  for (const { id, points } of house) {
    const world = worldOf(flat), brain = brainOf(id), frame = frameOf(house.find((b) => b.id === id)!), fast = examiner(frame, 'network', lanes)(brain, world), { exam } = champions[id]!;
    assert.equal(points.length, frame.points); assert.equal(fast.upright, exam.upright, id); assert.ok(Math.abs(fast.lengths - exam.lengths) < 1e-3); assert.ok(passes(fast), `${id} is no good walker`);
    if (id === 'tent') assert.deepEqual(examiner(frame, 'network')(brain, world), fast);
  }
});
test('a creature that only stands does not pass, and nobody is shoved in an exam', () => {
  const frame = frameOf(house[0]!), idle = new Float32Array(brainSize('network', frame)), hold = examiner(frame, 'network', lanes), world = worldOf(flat, { ...HOME, shoves: true }), still = hold(idle, world);
  assert.ok(!passes(still) && Math.abs(still.lengths) < 2, `it went ${still.lengths}`); assert.equal(examWorld(world).limits.shoves, false); assert.deepEqual(hold(idle, worldOf(flat)), still);
});
test('a run stops at the first generation that leaves a good walker, if it is asked to', async () => {
  const body = house.find((b) => b.id === 'tent')!, setup: Setup = { body, ground: flat, limits: HOME, brain: 'network', method: 'ars', n: 128, seed: 1 }, engine = () => new CpuEngine({ lanes, brief: true }), examine = examiner(frameOf(body), 'network', lanes);
  const whole = await train(engine(), setup, { generations: 20, examine }), some = await train(engine(), setup, { generations: 20, examine, untilPassed: true }), first = whole.generations.findIndex((g) => passes(g.exam as Exam));
  assert.ok(first > 0); assert.equal(whole.reached, first + 1); assert.equal(whole.generations.length, 20); assert.equal(some.reached, whole.reached); assert.deepEqual(some.generations, whole.generations.slice(0, first + 1));
});
