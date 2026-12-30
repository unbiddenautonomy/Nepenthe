import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf, type Body } from '../core/body.ts';
import { BRAINS, brainSize, sensesOf, type BrainKind } from '../core/brain.ts';
import type { Setup } from '../core/engine.ts';
import { FLOORS, groundOf } from '../core/ground.ts';
import { fingerprint, noise, stream } from '../core/rng.ts';
import { train } from '../core/run.ts';
import { MARK, marksAt, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { DIALS, HOME, isHome, STOPS, STRENGTH, type Limits } from '../core/world.ts';
import { compiled, laneSource } from '../scripts/lanes.ts';
import { randomBody } from '../scripts/random-body.ts';
import { CpuEngine } from '../twin/engine.ts';
import { house } from '../zoo/house.ts';

const { module: lanes, from } = compiled(), flat = groundOf({ kind: 'flat' }), stool = house.find((b) => b.id === 'stool')!;
const same = (a: Float32Array, b: Float32Array) => { const p = new Uint32Array(a.buffer, a.byteOffset, a.length), q = new Uint32Array(b.buffer, b.byteOffset, b.length); return p.length === q.length && p.every((n, i) => n === q[i]); };
/** A brain that moves a body well about, with its senses on a scale. */
const stirred = (body: Body, kind: BrainKind, seed: number) => { const frame = frameOf(body), size = brainSize(kind, frame), senses = sensesOf(frame); return Float32Array.from({ length: size }, (_, j) => { const n = noise(seed, 1, 1, j); return j < size - 2 * senses ? 0.5 * n : j < size - senses ? 0.1 * n : 1 + Math.abs(n); }); };
/** The same swarm on both, walked in slices. */
async function both(setup: Setup, slices: readonly number[], generation = 3): Promise<[CpuEngine, CpuEngine]> {
  const twin = new CpuEngine(), fast = new CpuEngine({ lanes });
  for (const e of [twin, fast]) { await e.setup(setup); e.setMiddle(stirred(setup.body, setup.brain, setup.seed)); e.perturb(generation); e.reset(); for (const steps of slices) e.step(steps); }
  return [twin, fast];
}

test('the fast lanes were compiled from the source and the constants that are here now', () => {
  assert.equal(from, fingerprint(laneSource()), 'twin/lanes.c or a constant has changed. Run `npm run lanes`, and commit what it makes');
});

test('the fast lanes walk every creature to the very bits of the twin', async () => {
  const next = stream(12), pick = <T,>(of: readonly T[]): T => of[Math.floor(next() * of.length)]!;
  const bodies = [...house, ...Array.from({ length: 18 }, (_, i) => randomBody(700 + i))]; let fell = 0, tired = 0;
  for (const [i, body] of bodies.entries()) {
    const kind = FLOORS[i % FLOORS.length]!, ground = groundOf({ kind, degrees: i % 2 ? 7 : -7 }), { muscles } = frameOf(body);
    const limits: Limits = i % 4 === 0 ? HOME : { ...HOME, ...(i % 4 === 1 ? {} : Object.fromEntries(Object.entries(DIALS).map(([dial, stops]) => [dial, pick<number>(stops)]))), energy: pick(STOPS.energy), weight: pick(STOPS.weight), fragility: pick(STOPS.fragility), air: pick(STOPS.air), joints: pick(STOPS.joints), grip: pick(STOPS.grip), shoves: next() < 0.5 };
    // Twenty is a whole group of lanes and a part of one.
    const [twin, fast] = await both({ body, ground, limits, pull: i % 3 || isHome(limits) ? null : Float32Array.from({ length: muscles }, () => pick([STRENGTH.whole, STRENGTH.weak, STRENGTH.slack])), brain: BRAINS[i % BRAINS.length]!, method: 'ars', n: 20, seed: i + 1 }, i % 2 ? [600] : [10, 390, 100, 100]);
    for (const part of ['brains', 'state', 'felt'] as const) assert.ok(same(twin[part], fast[part]), `${part} of ${body.id} on ${kind}, under ${JSON.stringify(limits)}`);
    assert.deepEqual(await fast.tallies(), await twin.tallies());
    const frame = frameOf(body); for (let c = 0; c < 20; c++) { const at = c * stride(frame) + marksAt(frame); fell += fast.state[at + MARK.over]!; if (fast.state[at + MARK.gone]!) tired++; }
  }
  assert.ok(fell > 20 && tired > 100, `${fell} fell and ${tired} spent energy`);
});

test('a swarm that nobody watches may leave its fallen where they are, and scores the same', async () => {
  const setup: Setup = { body: house[0]!, ground: flat, limits: HOME, brain: 'network', method: 'ars', n: 32, seed: 4 }, [twin] = await both(setup, [SPEC.world.episode]), fast = new CpuEngine({ lanes, brief: true });
  await fast.setup(setup); fast.setMiddle(stirred(setup.body, 'network', 4)); fast.perturb(3); fast.reset(); fast.step(SPEC.world.episode);
  assert.deepEqual(await fast.tallies(), await twin.tallies()); assert.ok(!same(fast.state, twin.state), 'some of them would have dropped');
});

test('whole runs come out the same on both, for each method', async () => {
  for (const [method, brain] of [['ars', 'network'], ['es', 'one-layer'], ['random', 'network']] as const) {
    const setup: Setup = { body: stool, ground: flat, limits: HOME, brain, method, n: 32, seed: 9 }, run = (engine: CpuEngine) => train(engine, setup, { generations: 4 });
    assert.deepEqual(await run(new CpuEngine({ lanes, brief: true })), await run(new CpuEngine()), method);
  }
});
