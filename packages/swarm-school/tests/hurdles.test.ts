import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize, packBrain, sensesOf, unpackBrain } from '../core/brain.ts';
import { stepsIn, type Setup } from '../core/engine.ts';
import { Followed, heightsOf, passes } from '../core/exam.ts';
import { gaitOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { courseKey, eyesShut, HURDLES, isDue, layOut, nextLevel, type Level } from '../core/hurdles.ts';
import { readLink, writeLink } from '../core/link.ts';
import { Race, RACE_STEPS } from '../core/race.ts';
import { noise } from '../core/rng.ts';
import { train } from '../core/run.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, stateSize, STEP, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { Walker } from '../core/walker.ts';
import { HOME, worldOf } from '../core/world.ts';
import { compiled } from '../scripts/lanes.ts';
import { CpuEngine } from '../twin/engine.ts';
import { crosser } from '../twin/examiner.ts';
import { house } from '../zoo/house.ts';
import { champion } from './walking-dog.ts';

const { module: lanes } = compiled(), flat = groundOf({ kind: 'flat' }), { cell, cells, start } = SPEC.floor, dog = house[0]!, tent = house.find((b) => b.id === 'tent')!, frame = frameOf(dog, [], true), limits = HOME, tall = (f: { y: ArrayLike<number> }) => Math.max(...Array.from(f.y));
const same = (a: Float32Array, b: Float32Array) => { const p = new Uint32Array(a.buffer, a.byteOffset, a.length), q = new Uint32Array(b.buffer, b.byteOffset, b.length); return p.length === q.length && p.every((n, i) => n === q[i]); };
const stirred = (body: Body, seed: number) => { const f = frameOf(body, [], true), size = brainSize('network', f), senses = sensesOf(f); return Float32Array.from({ length: size }, (_, j) => { const n = noise(seed, 1, 1, j); return j < size - 2 * senses ? 0.5 * n : j < size - senses ? 0.1 * n : 1 + Math.abs(n); }); };
const level: Level = { up: 0.2, under: 0.8 }, begun = worldOf(flat, HOME, null, HURDLES.begins);
/** The dog that walks, with eyes that it was born without. It takes no notice of what they tell. */
const walks = (() => {
  const { hidden } = SPEC.brain, own = frameOf(dog).inputs, senses = sensesOf(frameOf(dog)), deep = hidden * own, scale = champion.length - 2 * senses, none = new Array<number>(HURDLES.senses).fill(0), wide: number[] = [];
  for (let r = 0; r < hidden; r++) wide.push(...champion.subarray(r * own, (r + 1) * own), ...none);
  return Float32Array.from([...wide, ...champion.subarray(deep, scale), ...champion.subarray(scale, scale + senses), ...none, ...champion.subarray(scale + senses), ...none.map(() => 1)]);
})();

test('a course is the same for everybody, another one in every generation, and has no end', () => {
  const one = layOut(frame, courseKey(1, 61), level), all = Array.from({ length: 300 }, (_, g) => layOut(frame, courseKey(1, g + 61), level).hurdles!.things), kinds = all.flat().map((t) => t.kind);
  assert.deepEqual(layOut(frame, courseKey(1, 61), level), one); assert.equal(new Set(all.map((things) => JSON.stringify(things))).size, 300);
  const bars = kinds.filter((k) => k === 'bar').length / kinds.length; assert.ok(Math.abs(bars - 0.5) < 0.05, `${bars} of all things are bars`);
  // Each thing stands two and a half to four body lengths behind the last one, to the nearest cell.
  for (const things of all) things.forEach(({ front }, i) => { const from = i ? things[i - 1]!.back : frame.startX, far = (front - from) / frame.length, loose = (1.01 * cell) / frame.length; assert.ok(far > HURDLES.nearest - loose && far < HURDLES.nearest + HURDLES.within + loose, `${far} body lengths apart`); });
  // Further on, the same things stand where they stood, and more of them have come.
  const gone = 128, later = layOut(frame, courseKey(1, 61), level, null, gone).hurdles!.things; for (const { kind, front } of one.hurdles!.things) assert.ok(later.some((t) => t.kind === kind && Math.abs(t.front + gone * cell - front) < 1e-5)); assert.ok(later.length > one.hurdles!.things.length);
  assert.ok(layOut(frame, 5, level, 'bar').hurdles!.things.every((t) => t.kind === 'bar'));
});

test('a hurdle is a raised floor with a ramp on each side, and a bar the same upside down', () => {
  const { height, hurdles } = layOut(frame, courseKey(1, 61), level), { things, over, overY, loose } = hurdles!, at = (x: number) => Math.round((x - start) / cell);
  for (const { kind, front, back } of things) {
    const [a, b] = [at(front), at(back)], row = kind === 'hurdle' ? height : over, high = Math.fround((kind === 'hurdle' ? level.up : level.under) * tall(frame));
    assert.equal(b - a, kind === 'hurdle' ? HURDLES.top : Math.max(HURDLES.least, Math.round((HURDLES.wide * frame.length) / cell)));
    for (let c = a; c <= b; c++) assert.equal(row[c], high); assert.notEqual(row[a - 1], high); assert.notEqual(row[b + 1], high);
    for (let c = a - 1; c <= b; c++) assert.equal(loose[c], 1); assert.ok(overY[a]! > 0);
  }
  assert.ok(height.every((h, c) => h === 0 || loose[c] === 1)); assert.equal(over.length, cells);
});

test('nothing gets through a bar from below, and touching a hurdle or a bar is no fall', () => {
  const ground = layOut(frame, 3, { up: 0.05, under: 0.6 }, 'bar'), { front, back } = ground.hurdles!.things[0]!, state = new Float32Array(stateSize(frame, 1)), still = new Float32Array(brainSize('network', frame)), over = marksAt(frame) + MARK.over; rest(frame, state, 0);
  // It stands under a bar that is lower than its back, and is pressed down under it.
  for (let p = 0; p < frame.points; p++) state[p * PLACE] = state[p * PLACE]! + (front + back) / 2 - frame.startX;
  runnerFor(frame, ground, 'network', {}, { ...STEP, limits })(still, state, 0, 0, 100); const under = 0.6 * tall(frame); let pressed = 0;
  for (let p = 0; p < frame.points; p++) { const x = state[p * PLACE]!, y = state[p * PLACE + 1]!; if (x > front && x < back) { assert.ok(y <= under + 1e-5, `point ${p} is ${y} high under a bar at ${under}`); pressed++; } } assert.ok(pressed);
  // On its back on the flat a creature has fallen. With all of it under one bar it has not.
  const lying = (on: typeof flat, x: number) => { rest(frame, state, 0); state[over] = 0; for (let p = 0; p < frame.points; p++) { state[p * PLACE] = x; state[p * PLACE + 1] = 0.001 * p; } runnerFor(frame, on, 'network', {}, { ...STEP, limits })(still, state, 0, 0, SPEC.world.tick); return state[over]! > 0; };
  assert.ok(lying(flat, (front + back) / 2)); assert.ok(!lying(ground, (front + back) / 2));
});

test('it sees the next thing only when it is near, and then how near, how high or how low', () => {
  const ground = layOut(frame, courseKey(1, 61), level), [first] = ground.hurdles!.things, { far, loud, high } = HURDLES.eyes, state = new Float32Array(stateSize(frame, 1)), senses = sensesOf(frame), felt = new Float32Array(2 * senses + 2), brain = new Float32Array(brainSize('network', frame)).fill(1, brainSize('network', frame) - senses);
  const seen = (lengths: number) => { rest(frame, state, 0); felt.fill(0); let middle = 0; for (let p = 0; p < frame.points; p++) middle += (frame.mass[p]! * state[p * PLACE]!) / frame.points; for (let p = 0; p < frame.points; p++) state[p * PLACE] = state[p * PLACE]! + first!.front - lengths * frame.length - middle; runnerFor(frame, ground, 'network', { felt }, { ...STEP, limits })(brain, state, 0, 0, SPEC.world.tick); return [3, 2, 1].map((k) => felt[2 * (senses - k)]! / felt[2 * senses]!); };
  assert.deepEqual(seen(far + 0.1), [0, 0, 0]); const near = seen(1), size = first!.kind === 'bar' ? [0, 2 * (high - level.under)] : [2 * level.up, 0];
  [loud * (1 - 1 / far), ...size.map((n) => loud * n)].forEach((n, i) => assert.ok(Math.abs(near[i]! - n) < 1e-3, `${near} and not ${n}`)); assert.ok(seen(0)[0]! > near[0]!);
});

test('the course grows harder only while the champion gets past it, and never easier than it began', () => {
  const { begins, ladder, lesson: { walks } } = HURDLES;
  assert.deepEqual(nextLevel(level, { hurdle: [16, 12], bar: [16, 5] }), { up: 0.24, under: 0.82 }); assert.deepEqual(nextLevel(level, { hurdle: [16, 8], bar: [0, 0] }), level); assert.deepEqual(nextLevel(begins, { hurdle: [16, 0], bar: [16, 0] }), begins);
  assert.deepEqual(Array.from({ length: 80 }, (_, g) => g).filter(isDue), [walks, walks + ladder.every, walks + 2 * ladder.every, walks + 3 * ladder.every]);
  assert.equal(stepsIn({ sees: true }), HURDLES.lesson.steps);
});

test('the exam adds up how much of each height it gets past, and stops where two in a row are too much', () => {
  const asked: number[] = [], up = heightsOf((kind, height) => { if (kind === 'hurdle') asked.push(height); return Number(kind === 'hurdle' ? height < 0.35 : height > 0.75); });
  assert.ok(Math.abs(up.climbs - 0.3) < 1e-9 && Math.abs(up.ducks - 0.75) < 1e-9, JSON.stringify(up)); assert.equal(asked.length, 5);
  assert.ok(passes({ upright: 0, pace: 0, past: { climbs: HURDLES.good.up, ducks: HURDLES.good.under } })); assert.ok(!passes({ upright: 64, pace: 2, past: { climbs: 1, ducks: 0.9 } }));
  // One gets past both things, one falls at the second, one comes to it too late, and one never comes to anything.
  const things = [{ kind: 'hurdle', front: 1, back: 1.1 }, { kind: 'bar', front: 3, back: 3.2 }] as const, walk = new Followed(things, 1, 4); [4, 2.5, 2.5, 0].forEach((x, i) => { walk.at(i, Math.min(x, 1.9), 100); walk.at(i, x, 1400); });
  assert.deepEqual(walk.count(1500, (i) => i === 1), { hurdle: [3, 3], bar: [2, 1] });
});

test('with its eyes shut a creature walks as if it had none, to the bit', () => {
  const plain = frameOf(dog), full = stirred(dog, 4), shut = eyesShut(full, 'network', frame), { hidden } = SPEC.brain, end = full.length, run = (f: typeof frame, brain: Float32Array, on: typeof flat) => { const state = new Float32Array(stateSize(f, 1)); rest(f, state, 0); runnerFor(f, on, 'network', {}, { ...STEP, limits })(brain, state, 0, 0, 1000); return state; };
  // The three keep the scale that they came on: a middle of 0, and a spread of 1.
  for (const brain of [full, shut]) { brain.fill(0, end - sensesOf(frame) - HURDLES.senses, end - sensesOf(frame)); brain.fill(1, end - HURDLES.senses); }
  // The same brain without the three columns, and without their middles and spreads.
  const small: number[] = [], all = frame.inputs, own = plain.inputs; for (let r = 0; r < hidden; r++) small.push(...full.subarray(r * all, r * all + own)); const deep = hidden * all, senses = sensesOf(frame), scale = full.length - 2 * senses; small.push(...full.subarray(deep, scale), ...full.subarray(scale, scale + senses - HURDLES.senses), ...full.subarray(scale + senses, scale + 2 * senses - HURDLES.senses));
  assert.equal(small.length, brainSize('network', plain)); const ground = Array.from({ length: 50 }, (_, g) => layOut(frame, courseKey(1, g + 61), level)).find(({ hurdles }) => hurdles!.things[0]!.front - frame.startX < (HURDLES.eyes.far - 0.2) * frame.length)!; assert.ok(same(run(frame, shut, ground), run(plain, Float32Array.from(small), ground))); assert.ok(!same(run(frame, full, ground), run(frame, shut, ground)));
  // On the flat there is nothing to see, so there open eyes change nothing either.
  assert.ok(same(run(frame, full, flat), run(frame, shut, flat)));
});

test('the fast lanes take every creature over a course to the very bits of the twin, and so does a whole lesson', async () => {
  let fell = 0;
  for (const [i, body] of house.entries()) for (const on of [level, { up: 0.6, under: 0.5 }]) {
    const setup: Setup = { body, ground: flat, limits: { ...HOME, fragility: i % 2 ? 1 : 0, shoves: i > 2 }, brain: 'network', method: 'ars', n: 20, seed: i + 1, sees: true, level: on }, twin = new CpuEngine(), fast = new CpuEngine({ lanes });
    for (const e of [twin, fast]) { await e.setup(setup); e.setMiddle(stirred(body, i)); e.perturb(70); e.reset(); e.step(700); e.step(300); }
    for (const part of ['brains', 'state', 'felt'] as const) assert.ok(same(twin[part], fast[part]), `${part} of ${body.id}`);
    assert.deepEqual(await fast.tallies(), await twin.tallies()); const f = frameOf(body, [], true); for (let c = 0; c < 20; c++) fell += fast.state[c * stride(f) + marksAt(f) + MARK.over]!;
  }
  assert.ok(fell > 5, `${fell} fell`);
  // Across the generation in which the course begins, and the next one in which it may change.
  const setup: Setup = { body: tent, ground: flat, limits: HOME, brain: 'network', method: 'ars', n: 32, seed: 9, sees: true }, from = { generation: HURDLES.lesson.walks - 1, middle: stirred(tent, 2) }, judge = crosser(frameOf(tent, [], true), 'network', lanes), run = (engine: CpuEngine) => train(engine, setup, { generations: from.generation + 8, from, tries: judge.tries });
  const ours = await run(new CpuEngine({ lanes, brief: true })); assert.deepEqual(ours, await run(new CpuEngine())); assert.deepEqual(ours.generations.map((g) => g.level === undefined), [true, false, false, false, false, false, false, false]);
});

test('a link says whether its creature sees what stands in its way, and in a race nothing does', () => {
  for (const sees of [true, false]) {
    const f = frameOf(dog, [], sees), brain = { kind: 'network', ...packBrain(sees ? walks : new Float32Array(brainSize('network', f)).fill(1), f) } as const, read = readLink(writeLink({ floor: { kind: 'flat' }, points: dog.points, springs: dog.springs, brain, limits, sees }));
    assert.ok(read.ok); assert.equal(read.shared.sees, sees); assert.deepEqual(unpackBrain(read.shared.brain!), unpackBrain(brain));
    const bare = readLink(writeLink({ floor: { kind: 'flat' }, points: dog.points, springs: dog.springs, brain: null, sees })); assert.ok(bare.ok && bare.shared.sees === sees);
  }
  const race = new Race([{ body: dog, kind: 'network', brain: walks, rules: { ...STEP, limits }, sees: true }], flat); race.step(RACE_STEPS); const far = (race.distances()[0]! * cell) / frame.length, gait = gaitOf(frame, worldOf(flat), 'network', walks); assert.ok(far > 5, `${far} body lengths`); assert.ok(Math.abs(gait.distance - far) < 1e-5);
});

test('the one in front walks on over an endless course, and is lifted over whatever it fails at twice', () => {
  const w = new Walker(frame, 'network', 3); w.live(begun); w.learn(walks); let last = 0, stood = 0;
  for (let s = 0; s < 50_000; s += 100) { w.step(100); assert.ok(w.things.length > 1 && w.things.some((t) => t.front > w.x), 'something always lies ahead'); stood = w.lengths > last + 0.5 ? 0 : stood + 100; if (!stood) last = w.lengths; assert.ok(stood < 4500, `it stood in front of one thing for ${stood} steps`); }
  assert.ok(w.lengths > 100, `${w.lengths} body lengths`); assert.ok(w.rose < 60, `set on its feet ${w.rose} times`);
  // One that cannot walk at all still gets on.
  const lame = new Walker(frame, 'network', 3); lame.live(begun); lame.learn(new Float32Array(brainSize('network', frame))); lame.step(20_000); assert.ok(lame.rose > 3);
});
