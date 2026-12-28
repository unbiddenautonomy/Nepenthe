import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEAT, brainSize, firstBrain, metronome, packBrain, sensesOf, unpackBrain, weightsIn } from '../core/brain.ts';
import { frameOf, problemsWith, type Body, type Problem } from '../core/body.ts';
import { FLOORS, floorHeight, groundOf, type Floor } from '../core/ground.ts';
import { FREE, STOPS, STRENGTH } from '../core/world.ts';
import { LIMITED_VERSION, LINK_VERSION, readLink, REFUSALS, writeLink, type Refusal } from '../core/link.ts';
import { cosineOfTurn, f32, logOfPart, smallTangent, tanh } from '../core/maths.ts';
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
  for (let d = -10; d <= 10; d++) near(smallTangent((d * Math.PI) / 180), Math.tan((d * Math.PI) / 180), 1e-8, `tan ${d}`);
});

test('the metronome ticks once and twice a second, and is silent for the brain without one', () => {
  const table = metronome('network');
  assert.equal(BEAT, 50);
  for (let tick = 0; tick < BEAT; tick++) {
    const t = tick * SPEC.world.dt * SPEC.world.tick;
    [Math.sin(2 * Math.PI * t), Math.cos(2 * Math.PI * t), Math.sin(4 * Math.PI * t), Math.cos(4 * Math.PI * t)].forEach((want, k) => near(table[tick * 4 + k]!, want, 5e-7, `tick ${tick} input ${k}`));
  }
  assert.ok(metronome('no-metronome').every((n) => n === 0));
});

const square: Body = { v: 1, id: 'square', name: 'Square', points: [[0, 0], [4, 0], [0, 4], [4, 4]], springs: [[0, 1, 0], [0, 2, 1], [1, 3, 1], [2, 3, 0], [0, 3, 0], [1, 2, 0]] };
test('a body is measured, and each thing wrong with one is named', () => {
  const frame = frameOf(square);
  assert.deepEqual([frame.points, frame.springs, frame.muscles, frame.inputs], [4, 6, 2, 20]);
  near(frame.length, 0.1, 1e-7, 'length'); near(frame.rest[4]!, Math.SQRT2 / 10, 1e-7, 'diagonal');
  assert.deepEqual([...frame.muscle], [-1, 0, 1, -1, -1, -1]);
  assert.equal(Math.min(...frame.y), 0); near(frame.startX, 0, 1e-8, 'centre');
  assert.deepEqual([weightsIn('network', frame), weightsIn('one-layer', frame), weightsIn('no-metronome', frame)], [16 * 20 + 16 + 32 + 2, 42, 370]);
  // Four senses a point, and two numbers for the scale of each.
  assert.equal(sensesOf(frame), 16); assert.equal(brainSize('network', frame), 370 + 32);
  // The plan's own example: 12 points and 26 muscles make 1,290 numbers.
  assert.equal(weightsIn('network', { inputs: 52, muscles: 26 }), 1290);
  const wrong = (change: Partial<Body>, problem: Problem) => assert.ok(problemsWith({ ...square, ...change }).includes(problem), problem);
  const row = (n: number) => Array.from({ length: n }, (_, i) => [i % 16, 5 * Math.floor(i / 16)] as [number, number]);
  wrong({ points: square.points.slice(0, 2), springs: [[0, 1, 1]] }, 'points'); wrong({ points: row(17) }, 'points');
  wrong({ points: [[0, 0], [4, 0], [0, 4], [16, 4]] }, 'off-grid'); wrong({ points: [[0, 0], [4, 0], [0, 4], [1.5, 4]] }, 'off-grid');
  wrong({ points: [[0, 0], [4, 0], [0, 4], [0, 0]] }, 'shared-cell');
  wrong({ points: row(16), springs: Array.from({ length: 41 }, (_, i) => [i % 16, (i + 1 + Math.floor(i / 16)) % 16, 1] as const) }, 'springs');
  wrong({ springs: [...square.springs, [2, 2, 0]] }, 'loose-spring'); wrong({ springs: [...square.springs, [2, 4, 0]] }, 'loose-spring');
  wrong({ springs: [...square.springs, [1, 0, 1]] }, 'twin-spring'); wrong({ springs: square.springs.map(([a, b]) => [a, b, 0] as const) }, 'no-muscle');
  wrong({ points: row(10), springs: Array.from({ length: 9 }, (_, i) => [0, i + 1, 1] as const) }, 'crowded');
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
    assert.deepEqual(read.shared, { ...shared, limits: FREE, pull: null, eats: false, sees: false }); assert.equal(Buffer.from(link.slice(3), 'base64url')[0], LINK_VERSION, 'a free creature gets the shorter link');
    longest = Math.max(longest, link.length);
    if (read.shared.brain) { const back = unpackBrain(read.shared.brain), weights = weightsIn(kind, frame); brain.forEach((n, j) => near(back[j]!, n, j < weights ? read.shared.brain!.scale * 0.5001 : 0, 'a brain number')); }
  }
  assert.ok(longest > 1200 && longest < 3400, `the longest link has ${longest} characters`);
  assert.deepEqual([...packBrain(new Float32Array(4), { inputs: METRONOME }).bytes], [0, 0, 0, 0]);
});

test('a link carries every world that the bars can make, and each muscle as it is', () => {
  let at = 0;
  // Every stop of each bar, together with many of the others.
  const pick = <T,>(stops: readonly T[], by: number): T => stops[Math.floor(at / by) % stops.length]!;
  for (; at < 7 * 5 * 2 * 5 * 3 * 4 * 2; at += 11) {
    const body = randomBody(at), limits = { weight: pick(STOPS.weight, 1), energy: pick(STOPS.energy, 7), fragility: pick(STOPS.fragility, 35), air: pick(STOPS.air, 70), joints: pick(STOPS.joints, 350), grip: pick(STOPS.grip, 1050), shoves: pick([false, true], 4200) }, { muscles } = frameOf(body), pull = at % 3 ? Float32Array.from({ length: muscles }, (_, m) => [STRENGTH.whole, STRENGTH.weak, STRENGTH.slack][(m + at) % 3]!) : null;
    const shared = { floor: { kind: 'ice' }, points: body.points, springs: body.springs, brain: null, limits, pull } as const, read = readLink(writeLink(shared));
    assert.ok(read.ok, read.ok ? '' : read.says); assert.deepEqual(read.shared, { ...shared, pull: pull?.some((n) => n !== 1) ? pull : null, eats: false, sees: false });
  }
  assert.throws(() => writeLink({ floor: { kind: 'flat' }, points: square.points, springs: square.springs, brain: null, limits: { ...FREE, weight: 5 } }));
});

test('each kind of broken link is refused by name', () => {
  const brain = packBrain(firstBrain('network', frameOf(square), 3), frameOf(square)), good = { floor: { kind: 'flat' }, points: square.points, springs: square.springs, brain: { kind: 'network', ...brain } } as const;
  const bytes = [...Buffer.from(writeLink(good).slice(3), 'base64url')], bare = [...Buffer.from(writeLink({ ...good, brain: null }).slice(3), 'base64url')];
  const text = (b: readonly number[]) => `#s=${Buffer.from(b).toString('base64url')}`, put = (from: readonly number[], at: number, n: number) => from.map((old, i) => (i === at ? n : old));
  // In a square: 1 version, 1 floor, 1 count, 4 points from byte 3, 1 count at byte 7, 6 springs from byte 8, 1 byte of muscles at 14, the brain at 15, its scale from 16.
  const broken: [string, Refusal][] = [
    ['#s=', 'empty'], ['#s=AQ!!', 'letters'], [text(put(bytes, 0, 9)), 'version'], [text(bytes.slice(0, 40)), 'short'], [text(bytes.slice(0, 9)), 'short'], [text([1]), 'short'], ...[1, 2, 3, 4].map((cut): [string, Refusal] => [writeLink(good).slice(0, -cut), 'short']), [text(put(bytes, 1, 4)), 'floor'], [text(put(bytes, 1, 43)), 'floor'],
    [text(put(bytes, bytes.length - 1, 0xbf)), 'scale'], [text([...bytes, 0]), 'long'], [text([...bare, 7]), 'long'], [text(put(bytes, 15, 3)), 'brain'], [text(bytes.map((n, i) => (i === 18 ? 0xc0 : i === 19 ? 0x7f : n))), 'scale'], [text(put(bytes, 26, 128)), 'value'],
    [text(put(bytes, 14, 0b11000000)), 'spare-bits'], [text(put(bytes, 2, 2)), 'points'], [text(put(bytes, 2, 200)), 'points'], [text(put(bytes, 7, 41)), 'springs'],
    [text(put(bare, 6, bare[3]!)), 'shared-cell'], [text(put(bare, 8, 0x14)), 'loose-spring'], [text(put(bare, 9, 0x10)), 'twin-spring'], [text(put(bare, 14, 0)), 'no-muscle'],
  ];
  for (const [link, why] of broken) { const read = readLink(link); assert.ok(!read.ok, why); assert.equal(read.why, why); assert.equal(read.says, REFUSALS[why]); }
  // A link from before brains had scales still opens, and its creature takes its senses as they come.
  const old = readLink(text(put(bytes, 0, 1).slice(0, bytes.length - 8 * 16)));
  assert.ok(old.ok && old.shared.brain); assert.deepEqual(old.shared.brain.bytes, brain.bytes); assert.deepEqual([...old.shared.brain.senses], [...new Array(16).fill(0), ...new Array(16).fill(1)]);
  // Under limits: 1 version, 3 bytes of the world, and then as above. Energy at 1 is stop 3, the weight of 48 is stop 6, a fall is 1, thin air is stop 2, joints are at stop 1 and grip at stop 3, no shoves, in 2 dimensions.
  const limited = [...Buffer.from(writeLink({ ...good, limits: { energy: 1, fragility: 1, weight: 48, shoves: false, air: STOPS.air[2], joints: STOPS.joints[1], grip: STOPS.grip[3] } }).slice(3), 'base64url')];
  assert.deepEqual(limited.slice(0, 5), [LIMITED_VERSION, 0b01110011, 0b01101010, 0b10, 0]); assert.equal(limited.length, bytes.length + 4);
  for (const [at, n, why] of [[0, 2, 'version'], [1, 0b01110101, 'world'], [1, 0b01111011, 'world'], [1, 0b11110011, 'world'], [2, 0b01101101, 'world'], [3, 0b110, 'world'], [3, 0b11, 'dimensions'], [18, 0b10000, 'spare-bits']] as const) broken.push([text(put(limited, at, n)), why]);
  for (const [link, why] of broken.slice(-8)) { const read = readLink(link); assert.ok(!read.ok && read.why === why, `${why}, and not ${read.ok ? 'read' : read.why}`); }
  assert.ok(new Set(broken.map(([, why]) => why)).size >= 12);
  // Whatever arrives, the reader answers.
  const next = stream(5);
  for (const from of [bytes, limited]) for (let i = 0; i < 20000; i++) readLink(text(from.slice(0, Math.floor(next() * 60)).map((n) => (next() < 0.1 ? Math.floor(next() * 256) : n))));
});

test('the build rules hold, and catch each break', () => {
  assert.deepEqual(checkAll(), []);
  const caught = (name: string, text: string, words: RegExp) => assert.match(checkFile(name, text).join('\n'), words);
  caught('core/a.ts', 'export const a = Math.random();', /not seeded/); caught('core/a.ts', 'export const a = Math.tanh(1);', /Math\.tanh/);
  caught('twin/a.ts', 'export const a = performance.now();', /performance/); caught('core/a.ts', 'export const a = Date.now();', /Date/);
  caught('core/a.ts', "import { x } from '../twin/x.ts';", /may only import/); caught('twin/a.ts', "import { x } from '../gpu/x.ts';", /may only import/);
});
