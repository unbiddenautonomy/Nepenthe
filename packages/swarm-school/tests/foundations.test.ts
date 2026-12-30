import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beatOf, brainSize, firstBrain, metronome, packBrain, sensesOf, unpackBrain, weightsIn } from '../core/brain.ts';
import { frameOf, problemsWith, type Body, type Problem } from '../core/body.ts';
import { FLOORS, floorHeight, groundOf, type Floor } from '../core/ground.ts';
import { DIALS, HOME, STOPS, STRENGTH } from '../core/world.ts';
import { LINK_VERSION, readLink, REFUSALS, writeLink, type Refusal } from '../core/link.ts';
import { cosineOfTurn, f32, logOfPart, leftAfter, smallTangent, tanh } from '../core/maths.ts';
import { noise, noiseAt, pairKey, pcg, stream } from '../core/rng.ts';
import { METRONOME, SPEC } from '../core/spec.ts';
import { checkAll, checkFile } from '../scripts/check-rules.ts';
import { randomBody } from '../scripts/random-body.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);

const PCG_WANTED = [129708002, 2831084092, 2055130248, 1223963391, 2419168863, 3861530882];
/** Seed, generation, pair, place, then the key and the noise. */
const NOISE_WANTED = [
  [0, 0, 0, 0, 2145236065, 1.011891315],
  [7, 3, 2, 1, 382861113, -1.738548132],
  [4294967295, 100, 2047, 1289, 2779199051, 1.500246202],
  [12345, 1, 1, 0, 2169997610, 0.229620119],
] as const;
test('the hash and the noise match the same sums done in C with the PCG library\'s own code', () => {
  assert.deepEqual([0, 1, 2, 42, 0x9e3779b9, 0xffffffff].map(pcg), PCG_WANTED);
  for (const [seed, generation, pair, j, key, value] of NOISE_WANTED) {
    assert.equal(pcg((pairKey(seed, generation, pair) + j) >>> 0), key);
    near(noise(seed, generation, pair, j), value, 2e-6, `noise ${[seed, generation, pair, j].join()}`);
  }
});

test('a million Gaussians have the right mean, spread and shape', () => {
  let sum = 0, squares = 0, fourth = 0, beyond2 = 0, most = 0, last = 0, along = 0;
  const N = 1_000_000;
  for (let i = 0; i < N; i++) {
    // The way a run asks for them: a thousand numbers for each of a thousand pairs.
    const n = noiseAt(pairKey(7, 1 + (i % 10), Math.floor(i / 1000)), i % 1000);
    sum += n; squares += n * n; fourth += n ** 4; if (Math.abs(n) > 2) beyond2++; most = Math.max(most, Math.abs(n)); along += n * last; last = n;
  }
  near(sum / N, 0, 0.005, 'mean'); near(squares / N, 1, 0.01, 'variance'); near(fourth / N, 3, 0.05, 'fourth moment');
  near(beyond2 / N, 0.0455, 0.001, 'share beyond two'); near(along / N, 0, 0.005, 'neighbours');
  assert.ok(most > 4 && most < 5.78, `largest ${most}`);
});

test('the swarm\'s own maths agrees with the reference functions', () => {
  for (let i = -8000; i <= 8000; i++) near(tanh(f32(i / 700)), Math.tanh(f32(i / 700)), 1e-5, `tanh ${i / 700}`);
  let before = -1;
  for (let i = -8000; i <= 8000; i++) { const t = tanh(f32(i / 700)); assert.ok(t > before - 1e-6 && Math.abs(t) < 1); before = t; }
  for (let i = 0; i <= 20000; i++) near(cosineOfTurn(f32(i / 20000)), Math.cos((2 * Math.PI * i) / 20000), 5e-7, `cosine of ${i} / 20000`);
  for (let i = 0; i < 24; i++) for (const n of [1 << i, (1 << i) | 1, (1 << (i + 1)) - 1, Math.floor((1 << i) * 1.4142), Math.floor((1 << i) * 1.4143)]) near(logOfPart(n), Math.log(n / 2 ** 24), 1.2e-6, `log of ${n}`);
  for (let i = 0; i < 5000; i++) { const n = 1 + (pcg(i) >>> 9) * 2; near(logOfPart(n) / Math.log(n / 2 ** 24), 1, 3e-7, `log of ${n}`); }
  for (let i = 0; i < 1000; i++) near(leftAfter(i / 1000), Math.exp(-i / 1000), 1e-14, `what is left after ${i / 1000}`);
  for (let d = -10; d <= 10; d++) near(smallTangent((d * Math.PI) / 180), Math.tan((d * Math.PI) / 180), 1e-8, `tan ${d}`);
});

test('the metronome beats once a stride, more slowly for a longer leg, and is silent for the brain without one', () => {
  // By hand: a hip 0.2 high under a gravity of 5 falls by half its height in 0.2 seconds, and 0.3 of a stride takes as long. A tick is 0.02 seconds.
  assert.equal(beatOf({ hip: 0.2 }, { ...HOME, weight: 5 }), 34); assert.equal(beatOf({ hip: 0.2 }, { ...HOME, weight: 5, beat: 2 }), 16); assert.ok(beatOf({ hip: 0.1 }) < beatOf({ hip: 0.2 })); assert.equal(beatOf({ hip: 9 }), SPEC.brain.longest);
  const beat = 34, table = metronome('network', beat), { loud } = SPEC.brain;
  for (let tick = 0; tick < beat; tick++) {
    const turn = (2 * Math.PI * tick) / beat;
    [Math.sin(turn), Math.cos(turn)].forEach((want, k) => near(table[tick * METRONOME + k]!, loud * want, 2e-6, `tick ${tick} input ${k}`));
  }
  assert.ok(metronome('no-metronome', beat).every((n) => n === 0));
});

const square: Body = { v: 1, id: 'square', name: 'Square', points: [[0, 0], [4, 0], [0, 4], [4, 4]], springs: [[0, 1, 0], [0, 2, 1], [1, 3, 1], [2, 3, 0], [0, 3, 0], [1, 2, 0]] };
test('a body is measured, and each thing wrong with one is named', () => {
  const frame = frameOf(square);
  assert.deepEqual([frame.points, frame.springs, frame.muscles, frame.inputs], [4, 6, 2, 20]);
  near(frame.length, 0.1, 1e-7, 'length'); near(frame.rest[4]!, Math.SQRT2 / 10, 1e-7, 'diagonal');
  assert.deepEqual([...frame.muscle], [-1, 0, 1, -1, -1, -1]);
  assert.equal(Math.min(...frame.y), 0); near(frame.startX, 0, 1e-8, 'centre');
  assert.deepEqual([weightsIn('network', frame), weightsIn('one-layer', frame), weightsIn('no-metronome', frame)], [16 * 20 + 16 + 32 + 2, 42, 370]);
  // Four senses a point and one a foot, and two numbers for the scale of each.
  assert.equal(sensesOf(frame), 18); assert.equal(brainSize('network', frame), 370 + 36);
  // By hand, for 12 points with 2 feet and 13 pairs of muscles: 16 rows of 52 numbers and a bias each, then 13 rows of 16 and a bias each.
  assert.equal(weightsIn('network', { inputs: 52, voices: 13 }), 16 * 53 + 13 * 17);
  const wrong = (change: Partial<Body>, problem: Problem) => assert.ok(problemsWith({ ...square, ...change }).includes(problem), problem);
  const row = (n: number) => Array.from({ length: n }, (_, i) => [i % 16, 5 * Math.floor(i / 16)] as [number, number]);
  wrong({ points: square.points.slice(0, 2), springs: [[0, 1, 1]] }, 'points'); wrong({ points: row(25) }, 'points');
  wrong({ points: [[0, 0], [4, 0], [0, 4], [16, 4]] }, 'off-grid'); wrong({ points: [[0, 0], [4, 0], [0, 4], [1.5, 4]] }, 'off-grid');
  wrong({ points: [[0, 0], [4, 0], [0, 4], [0, 0]] }, 'shared-cell');
  wrong({ points: row(16), springs: Array.from({ length: 65 }, (_, i) => [i % 16, (i + 1 + Math.floor(i / 16)) % 16, 1] as const) }, 'springs');
  wrong({ springs: [...square.springs, [2, 2, 0]] }, 'loose-spring'); wrong({ springs: [...square.springs, [2, 4, 0]] }, 'loose-spring');
  wrong({ springs: [...square.springs, [1, 0, 1]] }, 'twin-spring'); wrong({ springs: square.springs.map(([a, b]) => [a, b, 0] as const) }, 'no-muscle');
  wrong({ points: row(12), springs: Array.from({ length: 11 }, (_, i) => [0, i + 1, 1] as const) }, 'crowded');
  wrong({ springs: [[0, 1, 1], [2, 3, 1]] }, 'in-pieces'); wrong({ points: [[0, 0], [3, 0], [0, 3], [3, 3]] }, 'small');
  assert.deepEqual(problemsWith(square), []);
});

test('every floor has a flat start, flat ends, and normals that point up and out', () => {
  for (const kind of FLOORS) for (const degrees of kind === 'tilt' ? [-10, -5, 0, 5, 10] : [0]) {
    const g = groundOf({ kind, degrees });
    for (let x = -1.5; x <= 0.4; x += 0.01) assert.equal(floorHeight(g, x), 0, `${kind} at ${x}`);
    assert.equal(floorHeight(g, 11.8), floorHeight(g, 50));
    g.normalX.forEach((nx, i) => { near(Math.hypot(nx, g.normalY[i]!), 1, 1e-6, 'normal'); assert.ok(g.normalY[i]! > 0); });
  }
  near(floorHeight(groundOf({ kind: 'tilt', degrees: 5 }), 1.4), Math.tan((5 * Math.PI) / 180), 1e-6, 'five degrees over one unit');
  const steps = groundOf({ kind: 'steps' });
  near(floorHeight(steps, 0.5), 0.02, 1e-7, 'first step'); near(floorHeight(steps, 0.8), 0.04, 1e-7, 'second step');
  near(floorHeight(groundOf({ kind: 'gap' }), 0.64), -0.5, 1e-6, 'the pit'); assert.equal(floorHeight(groundOf({ kind: 'gap' }), 0.68), 0);
  assert.throws(() => groundOf({ kind: 'tilt', degrees: 11 }));
});

test('a thousand random bodies, each with an 8-bit brain, survive a link and back', () => {
  const floors: Floor[] = [...FLOORS.filter((kind) => kind !== 'tilt').map((kind) => ({ kind })), ...[-10, -1, 0, 7, 10].map((degrees) => ({ kind: 'tilt', degrees }) as const)];
  let longest = 0;
  for (let i = 0; i < 1000; i++) {
    const body = randomBody(i), frame = frameOf(body), kind = i % 2 ? 'network' : 'one-layer', size = brainSize(kind, frame), brain = Float32Array.from({ length: size }, (_, j) => (j < size - sensesOf(frame) ? noise(i, 1, 1, j) : 0.01 + Math.abs(noise(i, 1, 1, j))));
    const shared = { floor: floors[i % floors.length]!, points: body.points, springs: body.springs, brain: i % 5 ? { kind, ...packBrain(brain, frame) } as const : null }, link = writeLink(shared), read = readLink(link);
    assert.ok(read.ok, read.ok ? '' : read.says);
    assert.deepEqual(read.shared, { ...shared, limits: HOME, pull: null, sees: false }); assert.equal(Buffer.from(link.slice(3), 'base64url')[0], LINK_VERSION);
    longest = Math.max(longest, link.length);
    if (read.shared.brain) { const back = unpackBrain(read.shared.brain), weights = weightsIn(kind, frame); brain.forEach((n, j) => near(back[j]!, n, j < weights ? read.shared.brain!.scale * 0.5001 : 0, 'a brain number')); }
  }
  assert.ok(longest > 1200 && longest < 6500, `the longest link has ${longest} characters`);
  assert.deepEqual([...packBrain(new Float32Array(4), { inputs: METRONOME }).bytes], [0, 0, 0, 0]);
});

test('a link carries every world that the bars can make, and each muscle as it is', () => {
  let at = 0;
  // Every stop of each bar, together with many of the others.
  const pick = <T,>(stops: readonly T[], by: number): T => stops[Math.floor(at / by) % stops.length]!;
  for (; at < 6 * 5 * 2 * 5 * 3 * 4 * 2; at += 11) {
    const body = randomBody(at), limits = { ...HOME, ...(at % 5 ? Object.fromEntries(Object.entries(DIALS).map(([dial, stops], i) => [dial, stops[(at + i * i) % stops.length]!])) : {}), weight: pick(STOPS.weight, 1), energy: pick(STOPS.energy, 6), fragility: pick(STOPS.fragility, 30), air: pick(STOPS.air, 60), joints: pick(STOPS.joints, 300), grip: pick(STOPS.grip, 900), shoves: pick([false, true], 3600) }, { muscles } = frameOf(body), pull = at % 3 ? Float32Array.from({ length: muscles }, (_, m) => [STRENGTH.whole, STRENGTH.weak, STRENGTH.slack][(m + at) % 3]!) : null;
    const shared = { floor: { kind: 'ice' }, points: body.points, springs: body.springs, brain: null, limits, pull, ...(at % 2 ? { mass: body.points.map((_, p) => 1 + ((at + 50 * p) % 255)) } : {}) } as const, read = readLink(writeLink(shared));
    assert.ok(read.ok, read.ok ? '' : read.says); assert.deepEqual(read.shared, { ...shared, pull: pull?.some((n) => n !== 1) ? pull : null, sees: false });
  }
  assert.throws(() => writeLink({ floor: { kind: 'flat' }, points: square.points, springs: square.springs, brain: null, limits: { ...HOME, weight: 5 } }));
});

test('each kind of broken link is refused by name', () => {
  const brain = packBrain(firstBrain('network', frameOf(square), 3), frameOf(square)), good = { floor: { kind: 'flat' }, points: square.points, springs: square.springs, brain: { kind: 'network', ...brain } } as const;
  const bytes = [...Buffer.from(writeLink(good).slice(3), 'base64url')], bare = [...Buffer.from(writeLink({ ...good, brain: null }).slice(3), 'base64url')];
  const text = (b: readonly number[]) => `#s=${Buffer.from(b).toString('base64url')}`, put = (from: readonly number[], at: number, n: number) => from.map((old, i) => (i === at ? n : old));
  // In a square: 1 version, 3 bytes of the world, 1 floor, 1 count, 4 points from byte 6, 1 count at byte 10, 6 springs of two bytes each from byte 11, 2 bytes of muscles at 23, the brain at 25, its scale from 26.
  const broken: [string, Refusal][] = [
    ['#s=', 'empty'], ['#s=AQ!!', 'letters'], [text(put(bytes, 0, 9)), 'version'], [text(bytes.slice(0, 40)), 'short'], [text(bytes.slice(0, 9)), 'short'], [text([LINK_VERSION]), 'short'], ...[1, 2, 3, 4].map((cut): [string, Refusal] => [writeLink(good).slice(0, -cut), 'short']), [text(put(bytes, 4, 4)), 'floor'], [text(put(bytes, 4, 43)), 'floor'],
    [text(put(bytes, bytes.length - 1, 0xbf)), 'scale'], [text([...bytes, 0]), 'long'], [text([...bare, 7]), 'long'], [text(put(bytes, 25, 3)), 'brain'], [text(bytes.map((n, i) => (i === 28 ? 0xc0 : i === 29 ? 0x7f : n))), 'scale'], [text(put(bytes, 36, 128)), 'value'],
    [text(put(bytes, 24, 0b10000)), 'spare-bits'], [text(put(bytes, 5, 2)), 'points'], [text(put(bytes, 5, 200)), 'points'], [text(put(bytes, 10, 65)), 'springs'],
    [text(put(bare, 9, bare[6]!)), 'shared-cell'], [text(put(bare, 11, 4)), 'loose-spring'], [text(put(put(bare, 13, 1), 14, 0)), 'twin-spring'], [text(put(put(bare, 23, 0), 24, 0)), 'no-muscle'],
    // The rooms of before had other muscles and another gravity, and no brain of theirs would walk here.
    ...[1, 3, 5, 6].map((old): [string, Refusal] => [text(put(bytes, 0, old)), 'version']), [text(put([...Buffer.from(writeLink({ ...good, mass: [3, 1, 4, 1] }).slice(3), 'base64url')], 27, 0)), 'weightless'],
  ];
  for (const [link, why] of broken) { const read = readLink(link); assert.ok(!read.ok, why); assert.equal(read.why, why); assert.equal(read.says, REFUSALS[why]); }
  // The three bytes of the world: energy at 0.4 is stop 3, the weight of 48 is stop 5, a fall is 1, thin air is stop 2, joints are at stop 1 and grip at stop 3, no shoves, in 2 dimensions.
  const limited = [...Buffer.from(writeLink({ ...good, limits: { ...HOME, energy: STOPS.energy[3], fragility: 1, weight: 48, shoves: false, air: STOPS.air[2], joints: STOPS.joints[1], grip: STOPS.grip[3] } }).slice(3), 'base64url')];
  assert.deepEqual(limited.slice(0, 5), [LINK_VERSION, 0b01101011, 0b01101010, 0b10, 0]); assert.equal(limited.length, bytes.length);
  for (const [at, n, why] of [[0, 2, 'version'], [1, 0b01101101, 'world'], [1, 0b01110011, 'world'], [1, 0b11101011, 'world'], [2, 0b01101101, 'world'], [3, 0b110, 'world'], [3, 0b11, 'dimensions'], [24, 0b10000, 'spare-bits']] as const) broken.push([text(put(limited, at, n)), why]);
  for (const [link, why] of broken.slice(-8)) { const read = readLink(link); assert.ok(!read.ok && read.why === why, `${why}, and not ${read.ok ? 'read' : read.why}`); }
  assert.ok(new Set(broken.map(([, why]) => why)).size >= 12);
  // Six bytes of dials behind the brain's kind: one of them turned too far, one that is not there, and a link that ends among them.
  const turned = [...Buffer.from(writeLink({ ...good, brain: null, limits: { ...HOME, pace: 2.5, step: 0 } }).slice(3), 'base64url')]; assert.deepEqual(turned.slice(bare.length - 1), [32, 0x33, 0x33, 0x33, 0x23, 0x22, 0]);
  for (const [cut, why] of [[put(turned, bare.length, 0x36), 'dial'], [put(turned, bare.length + 5, 0x10), 'dial'], [turned.slice(0, -1), 'short'], [[...turned, 0], 'long']] as const) { const read = readLink(text(cut)); assert.ok(!read.ok && read.why === why, `${why}, and not ${read.ok ? 'read' : read.why}`); }
  // Whatever arrives, the reader answers.
  const next = stream(5);
  for (const from of [bytes, limited, turned]) for (let i = 0; i < 20000; i++) readLink(text(from.slice(0, Math.floor(next() * 60)).map((n) => (next() < 0.1 ? Math.floor(next() * 256) : n))));
});

test('the build rules hold, and catch each break', () => {
  assert.deepEqual(checkAll(), []);
  const caught = (name: string, text: string, words: RegExp) => assert.match(checkFile(name, text).join('\n'), words);
  caught('core/a.ts', 'export const a = Math.random();', /not seeded/); caught('core/a.ts', 'export const a = Math.tanh(1);', /Math\.tanh/);
  caught('twin/a.ts', 'export const a = performance.now();', /performance/); caught('core/a.ts', 'export const a = Date.now();', /Date/);
  caught('core/a.ts', "import { x } from '../twin/x.ts';", /may only import/); caught('twin/a.ts', "import { x } from '../gpu/x.ts';", /may only import/);
});
