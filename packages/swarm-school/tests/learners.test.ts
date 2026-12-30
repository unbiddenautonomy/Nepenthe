import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import type { Method, Setup } from '../core/engine.ts';
import { groundOf } from '../core/ground.ts';
import { firstBrain, weightsIn } from '../core/brain.ts';
import { noMemory, pairSum, rescale, UPDATE, weighPairs } from '../core/learners.ts';
import { noise } from '../core/rng.ts';
import { assess, keepsCheckpoint, sumUp, train } from '../core/run.ts';
import { feltSize, rest, runnerFor, stateSize } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { HOME } from '../core/world.ts';
import { CpuEngine } from '../twin/engine.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);
const triangle: Body = { v: 1, id: 'triangle', name: 'Triangle', points: [[0, 0], [6, 0], [3, 4]], springs: [[0, 1, 1], [1, 2, 1], [0, 2, 1]] };
/** Three weights rows of 16 inputs, and three biases. The scale of the senses comes after them, and no method touches that. */
const WEIGHTS = 3 * 16 + 3, SENSES = 14;
const setup = (more: Partial<Setup> = {}): Setup => ({ body: triangle, ground: groundOf({ kind: 'flat' }), brain: 'one-layer', method: 'es', n: 16, seed: 11, ...more });
const dot = (a: Float32Array, b: Float32Array) => a.reduce((sum, n, i) => sum + n * b[i]!, 0);

test('the evolution strategy\'s step points along a gradient that is known, as closely as the noise allows', async () => {
  // With q pairs and d numbers, random directions leave the step about atan(sqrt(d / q)) away from the true slope.
  const anglesFor = async (body: Body) => {
    const angles: number[] = [];
    let numbers = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const engine = new CpuEngine(), s = setup({ body, n: 512, seed });
      await engine.setup(s); engine.perturb(1);
      const middle = await engine.middle(), size = middle.length, slope = Float32Array.from(middle, (_, j) => (j < weightsIn('one-layer', frameOf(body)) ? noise(99, 1, 1, j) : 0)); numbers = weightsIn('one-layer', frameOf(body));
      // A score with this slope and a bend in it. Its size does not matter, because only ranks are used.
      const scores = Float32Array.from({ length: s.n }, (_, i) => { const x = dot(engine.brains.subarray(i * size, (i + 1) * size), slope); return 100 * x + 30 * x * x * x; });
      const step = pairSum('es', middle, engine.brains, weighPairs('es', scores, noMemory()));
      angles.push((Math.acos(dot(step, slope) / Math.sqrt(dot(step, step) * dot(slope, slope))) * 180) / Math.PI);
    }
    return { angles, expected: (Math.atan(Math.sqrt(numbers / 255)) * 180) / Math.PI };
  };
  const small = await anglesFor({ ...triangle, springs: [[0, 1, 1], [1, 2, 0], [0, 2, 0]] }), larger = await anglesFor(triangle);
  assert.ok(Math.max(...small.angles) < 25, `degrees off: ${small.angles.map((a) => a.toFixed(1)).join(', ')}`);
  for (const { angles, expected } of [small, larger]) near(angles.reduce((a, b) => a + b, 0) / 10, expected, 3, 'average angle');
});

test('ranks become weights, and equal scores go by creature number', () => {
  // In order: creature 3 (1), 0 (2), 1 (2), 2 (9). Ranks -1/2, -1/6, 1/6, 1/2.
  const w = weighPairs('es', Float32Array.of(2, 2, 9, 1), noMemory());
  near(w[0]!, -1 / 3, 1e-6, 'pair 0'); near(w[1]!, 1, 1e-6, 'pair 1');
});

test('simple random search matches a case worked by hand', () => {
  // Thirty-six creatures make eighteen pairs. Pair 0 is left out although it did best. The others share sixteen starts, and
  // each start is marked on its own. Pairs 1 and 17 scored 0, 1, 4, 3, whose variance is 10 / 4. All the rest are alone and
  // scored 5 and 5, but for the second half of pair 4 with 5.5, which is so close that a quarter of the spread of all 34 counts.
  const scores = new Float32Array(36).fill(5); scores.set([20, 20, 0, 1]); scores[9] = 5.5; scores.set([4, 3], 34);
  const first = Math.sqrt(10 / 4), alone = Math.sqrt(781.25 / 34 - (158.5 / 34) * (158.5 / 34)) / 4, hand = new Map([[1, -1 / first], [4, -0.5 / alone], [17, 1 / first]]);
  for (const step of [1, 2]) weighPairs('ars', scores, noMemory(), step).forEach((w, pair) => near(w, (step * (hand.get(pair) ?? 0)) / 17, 1e-6, `pair ${pair}`));
  assert.ok(weighPairs('ars', new Float32Array(16), noMemory()).every((n) => n === 0), 'a swarm that never moved gives no step');
});

test('simple random search moves the middle brain by its rate times the noise that it weighs', async () => {
  const engine = new CpuEngine();
  await engine.setup(setup({ method: 'ars' })); engine.perturb(4);
  const weights = Float32Array.of(0, 0, 0.5, 0, 0, -2, 0, 0);
  engine.update(weights);
  (await engine.middle()).forEach((got, j) => near(got, j < WEIGHTS ? SPEC.learner.ars.rate * (0.5 * noise(11, 4, 2, j) - 2 * noise(11, 4, 5, j)) : Number(j >= WEIGHTS + SENSES), 2e-6, `number ${j}`));
});

test('the first step of the evolution strategy is Adam\'s: its rate, in the direction of the gradient', async () => {
  const { rate, fullStep } = SPEC.learner.es;
  assert.deepEqual([fullStep / 16, fullStep / 4, fullStep, fullStep * 4].map(UPDATE.esRate), [rate / 4, rate / 2, rate, rate].map(Math.fround));
  const engine = new CpuEngine();
  await engine.setup(setup()); engine.perturb(1);
  engine.update(Float32Array.of(0, 1, 0, 0, 0, 0, 0, 0));
  (await engine.middle()).forEach((got, j) => near(got, j < WEIGHTS ? UPDATE.esRate(16) * Math.sign(noise(11, 1, 1, j)) : Number(j >= WEIGHTS + SENSES), 1e-4, `number ${j}`));
});

test('blind guessing keeps the best brain it has seen, and only a better one replaces it', async () => {
  const engine = new CpuEngine(), memory = noMemory();
  await engine.setup(setup({ method: 'random', brain: 'network' })); engine.perturb(1);
  const size = (await engine.middle()).length, seventh = engine.brains.slice(7 * size, 8 * size);
  engine.update(weighPairs('random', Float32Array.from({ length: 16 }, (_, i) => (i === 7 ? 3 : 1)), memory));
  assert.deepEqual(await engine.middle(), seventh);
  engine.perturb(2);
  assert.deepEqual(engine.brains.slice(size, 2 * size), seventh);
  assert.notDeepEqual(engine.brains.slice(7 * size, 8 * size), seventh);
  assert.ok(weighPairs('random', new Float32Array(16).fill(3), memory).every((w) => w === 0));
});

test('the scale of the senses follows what the champion felt, and every sense is felt on it', async () => {
  // One sense, felt four times: 1, 2, 3 and 6 from a middle of 0. Its mean is 3 and its variance 3.5.
  const brain = Float32Array.of(9, 0, 1), feel = (off: number[]) => Float32Array.of(off.reduce((a, b) => a + b), off.reduce((a, b) => a + b * b, 0), off.length, 0);
  rescale(brain, feel([1, 2, 3, 6]), 1); assert.deepEqual([...brain], [9, 3, Math.fround(1 / Math.sqrt(3.5))]);
  // Four of the same at 2 below the new middle count for a tenth from generation 10 on, and for half in the second.
  const second = brain.slice(), later = brain.slice(); rescale(second, feel([-2, -2, -2, -2]), 2); rescale(later, feel([-2, -2, -2, -2]), 40);
  near(second[1]!, 2, 1e-6, 'middle'); near(1 / second[2]! ** 2, (3.5 + 4) / 2 - 1, 1e-5, 'variance'); near(later[1]!, 2.8, 1e-6, 'middle'); near(1 / later[2]! ** 2, 0.9 * 3.5 + 0.4 - 0.04, 1e-5, 'variance');
  // A sense that never moves is not blown up without end, and a champion that felt nothing changes nothing.
  const flat = Float32Array.of(0, 1); rescale(flat, feel([5, 5]), 1); near(flat[1]!, 1 / Math.sqrt(SPEC.learner.senses.least), 1e-3, 'the most'); const was = brain.slice(); rescale(brain, new Float32Array(4), 3); assert.deepEqual(brain, was);
  // The last of two senses that comes on a scale of its own keeps it, and the other one does not notice.
  const two = Float32Array.of(9, 0, 0, 1, 1), sums2 = Float32Array.of(12, 50, 12, 50, 4, 0); rescale(two, sums2, 1, 1); assert.deepEqual([...two], [9, 3, 0, Math.fround(1 / Math.sqrt(3.5)), 1]);
  // On a real walk: the walker's own numbers, after one generation, are on a scale of 0 and 1.
  const s = setup({ brain: 'network', method: 'ars' }), frame = frameOf(triangle), engine = new CpuEngine(); await engine.setup(s); engine.setMiddle(firstBrain('network', frame, 5, 1)); engine.perturb(1); engine.reset(); engine.step(SPEC.world.episode); engine.update(new Float32Array(8));
  const scaled = await engine.middle(), weights = weightsIn('network', frame), seen = new Float32Array(feltSize(frame)), state = new Float32Array(stateSize(frame, 1)); assert.ok(scaled.subarray(weights).some((n) => n !== 0 && n !== 1));
  // The same brain on the old scale walks the same walk, so what it feels, told from the new middle, has a mean of 0 and a spread of 1.
  const same = firstBrain('network', frame, 5, 1), sums = new Float64Array(2 * SENSES); rest(frame, state, 0); runnerFor(frame, s.ground, 'network', { felt: seen })(same, state, 0, 0, SPEC.world.episode);
  for (let k = 0; k < SENSES; k++) { const mean = seen[2 * k]! / 400, square = seen[2 * k + 1]! / 400, middle = scaled[weights + k]!, per = scaled[weights + SENSES + k]!; sums[k] = (mean - middle) * per; sums[SENSES + k] = per * Math.sqrt(square - mean * mean); near(sums[k]!, 0, 1e-3, `sense ${k}`); assert.ok(sums[SENSES + k]! < 1.001, `sense ${k}`); }
});

test('a run repeats to the bit, and a past generation can be rebuilt from its checkpoint', async () => {
  for (const method of ['es', 'ars', 'random'] satisfies Method[]) {
    const kept = new Map<number, Float32Array>(), s = setup({ method, brain: method === 'ars' ? 'one-layer' : 'network', n: 32 });
    const run = () => train(new CpuEngine(), s, { generations: 6, checkpoint: (g, m) => kept.set(g, m) }), first = await run();
    assert.deepEqual(await run(), first);
    assert.deepEqual([...kept.keys()], [0, 1, 2, 4]);
    const engine = new CpuEngine();
    await engine.setup(s); engine.setMiddle(kept.get(4)!); engine.perturb(5); engine.reset(); engine.step(SPEC.world.episode);
    const { median, best, walking } = assess(s, frameOf(triangle), { limits: HOME }, 5, await engine.tallies(), noMemory()).now, then = first.generations[4]!;
    assert.deepEqual([median, best, walking], [then.median, then.best, then.walking]);
  }
  assert.deepEqual(Array.from({ length: 33 }, (_, g) => g).filter(keepsCheckpoint), [0, 1, 2, 4, 8, 16, 24, 32]);
});

test('a generation is summed up by its middle, its best and its walkers', () => {
  assert.deepEqual(sumUp(Float32Array.of(0.25, 0.75, 0.5, 0.125), 3, 0.25, 2, 0.5), { generation: 3, champion: 0.25, median: 0.375, best: 0.75, walking: 0.5, cost: 2, price: 0.5 });
  assert.ok(frameOf(triangle).muscles === 3);
});
