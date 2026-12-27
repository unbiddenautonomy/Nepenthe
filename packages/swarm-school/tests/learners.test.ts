import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import type { Method, Setup } from '../core/engine.ts';
import { groundOf } from '../core/ground.ts';
import { noMemory, pairSum, UPDATE, weighPairs } from '../core/learners.ts';
import { noise } from '../core/rng.ts';
import { keepsCheckpoint, sumUp, train } from '../core/run.ts';
import { SPEC } from '../core/spec.ts';
import { CpuEngine } from '../twin/engine.ts';

const near = (got: number, want: number, within: number, what: string) => assert.ok(Math.abs(got - want) <= within, `${what}: got ${got}, wanted ${want}`);
const triangle: Body = { v: 1, id: 'triangle', name: 'Triangle', points: [[0, 0], [6, 0], [3, 4]], springs: [[0, 1, 1], [1, 2, 1], [0, 2, 1]] };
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
      const middle = await engine.middle(), slope = Float32Array.from(middle, (_, j) => noise(99, 1, 1, j)), size = numbers = middle.length;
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
  // Sixteen creatures make eight pairs, and a quarter of them is two. Pair 0 is left out although it did best.
  // Of the rest, pair 5's better half has 9 and pair 2's has 8. Their four scores 9, 1, 4, 8 have mean 5.5 and
  // variance (12.25 + 20.25 + 2.25 + 6.25) / 4 = 10.25.
  const scores = Float32Array.of(20, 20, 0, 1, 4, 8, 7, 7, 3, 2, 9, 1, 0, 0, 5, 6), w = weighPairs('ars', scores, noMemory()), spread = Math.sqrt(10.25);
  near(w[5]!, 8 / (2 * spread), 1e-6, 'pair 5'); near(w[2]!, -4 / (2 * spread), 1e-6, 'pair 2');
  assert.deepEqual([...w].map((n, p) => (n ? p : -1)).filter((p) => p >= 0), [2, 5]);
  assert.ok(weighPairs('ars', new Float32Array(16), noMemory()).every((n) => n === 0), 'a swarm that never moved gives no step');
});

test('simple random search moves the middle brain by its rate times the kept noise', async () => {
  const engine = new CpuEngine();
  await engine.setup(setup({ method: 'ars' })); engine.perturb(4);
  const weights = Float32Array.of(0, 0, 0.5, 0, 0, -2, 0, 0);
  engine.update(weights);
  (await engine.middle()).forEach((got, j) => near(got, SPEC.learner.ars.rate * (0.5 * noise(11, 4, 2, j) - 2 * noise(11, 4, 5, j)), 2e-6, `number ${j}`));
});

test('the first step of the evolution strategy is Adam\'s: its rate, in the direction of the gradient', async () => {
  const { rate, fullStep } = SPEC.learner.es;
  assert.deepEqual([fullStep / 16, fullStep / 4, fullStep, fullStep * 4].map(UPDATE.esRate), [rate / 4, rate / 2, rate, rate].map(Math.fround));
  const engine = new CpuEngine();
  await engine.setup(setup()); engine.perturb(1);
  engine.update(Float32Array.of(0, 1, 0, 0, 0, 0, 0, 0));
  (await engine.middle()).forEach((got, j) => near(got, UPDATE.esRate(16) * Math.sign(noise(11, 1, 1, j)), 1e-4, `number ${j}`));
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

test('a run repeats to the bit, and a past generation can be rebuilt from its checkpoint', async () => {
  for (const method of ['es', 'ars', 'random'] satisfies Method[]) {
    const kept = new Map<number, Float32Array>(), s = setup({ method, brain: method === 'ars' ? 'one-layer' : 'network', n: 32 });
    const run = () => train(new CpuEngine(), s, { generations: 6, checkpoint: (g, m) => kept.set(g, m) }), first = await run();
    assert.deepEqual(await run(), first);
    assert.deepEqual([...kept.keys()], [0, 1, 2, 4]);
    const engine = new CpuEngine();
    await engine.setup(s); engine.setMiddle(kept.get(4)!); engine.perturb(5); engine.reset(); engine.step(SPEC.world.episode);
    const { median, best, walking } = sumUp(await engine.scores(), 5, 0), then = first.generations[4]!;
    assert.deepEqual([median, best, walking], [then.median, then.best, then.walking]);
  }
  assert.deepEqual(Array.from({ length: 33 }, (_, g) => g).filter(keepsCheckpoint), [0, 1, 2, 4, 8, 16, 24, 32]);
});

test('a generation is summed up by its middle, its best and its walkers', () => {
  assert.deepEqual(sumUp(Float32Array.of(1, 7, 5, 4), 3, 1), { generation: 3, champion: 1, median: 4.5, best: 7, walking: 0.5 });
  assert.ok(frameOf(triangle).muscles === 3);
});
