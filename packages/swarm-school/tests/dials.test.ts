/** The dials of a lesson: each turns one thing, by as much as it says, and at 1 everything is as spec.ts has it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameOf } from '../core/body.ts';
import { beatOf, firstBrain, weightsIn } from '../core/brain.ts';
import { MAIN, type Setup } from '../core/engine.ts';
import { begin, lengthsAt } from '../core/exam.ts';
import { COSTS, costParts } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { costsOf, paceOf, priceOf, ratesOf, TALLY, worthOf } from '../core/pay.ts';
import { noise } from '../core/rng.ts';
import { MARK, marksAt, PLACE, rest, stateSize } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { setOut, startOf } from '../core/start.ts';
import { alike, DIALS, HOME, TURNS, worldOf, type Dials } from '../core/world.ts';
import { CpuEngine } from '../twin/engine.ts';
import { house } from '../zoo/house.ts';

const dog = house[0]!, frame = frameOf(dog), flat = groundOf({ kind: 'flat' }), PRICED = ['work', 'hold', 'land', 'scuff', 'shake', 'rush'] as const satisfies readonly (keyof Dials)[];
const near = (got: number, want: number, off = 1e-5) => assert.ok(Math.abs(got - want) <= off * Math.max(1, Math.abs(want)), `${got}, and not ${want}`);

test('every dial has a stop at 1, where it stands at home', () => {
  assert.deepEqual(Object.keys(DIALS), TURNS); for (const dial of TURNS) { assert.equal(HOME[dial], 1); assert.ok((DIALS[dial] as readonly number[]).includes(1)); assert.deepEqual([...DIALS[dial]], [...DIALS[dial]].sort((a, b) => a - b)); }
  assert.ok(!alike({ ...HOME, work: 2 }, HOME)); assert.ok(alike({ ...HOME, weight: 7 }, HOME, TURNS));
  assert.deepEqual(ratesOf(frame), ratesOf(frame, HOME));
});
test('the dial of a cost turns that one and no other', () => {
  // A brain of plain noise moves enough for each of the costs to come to something.
  const brain = firstBrain('network', frame, 5, 0.6), at = (dials: Partial<Dials>) => costParts(frame, worldOf(flat, { ...HOME, fragility: 0, ...dials }), 'network', brain), home = at({});
  assert.ok(COSTS.every((cost) => home[cost] > 0), JSON.stringify(home));
  PRICED.forEach((dial, i) => { for (const times of [0, 4]) { const turned = at({ [dial]: times }); COSTS.forEach((cost, k) => near(turned[cost], home[cost] * (k === i ? times : 1))); } });
});
test('a faster pace is paid for as the root of its Froude number, its beat goes with it, and the exam asks for the same walk as before', () => {
  near(paceOf(frame, undefined, 2.5), Math.sqrt(0.5 * SPEC.world.gravity * frame.hip)); near(ratesOf(frame, { ...HOME, pace: 4 }).pace, ratesOf(frame).pace / 2);
  const beat = beatOf(frame); near(beatOf(frame, { ...HOME, pace: 5 }) / beat, 1 / Math.sqrt(Math.sqrt(5)), 0.06); assert.ok(beatOf(frame, { ...HOME, pace: 0.25 }) > beat);
  // The way costs a runner what it costs a walker, and what grows with the square of its speed is held against its pace.
  const walks = ratesOf(frame), runs = ratesOf(frame, { ...HOME, pace: 4 }); for (const same of ['energy', 'scuff'] as const) assert.equal(runs[same], walks[same]); for (const eased of ['effort', 'landing', 'shake', 'haste'] as const) near(runs[eased], walks[eased] / 4);
  const gone = (paces: number) => { const t = new Float32Array(TALLY.size), ticks = 1000; t[TALLY.alive] = ticks; t[TALLY.cost] = ticks; t[TALLY.lengths] = (paces * paceOf(frame) * ticks * SPEC.world.dt * SPEC.world.tick) / frame.length; return t; };
  near(costsOf(frame, gone(2))[0]!, 1); near(costsOf(frame, gone(2), { ...HOME, pace: 4 })[0]!, 0.5); near(costsOf(frame, gone(9), { ...HOME, pace: 4 })[0]!, 0.5); near(costsOf(frame, gone(0.5), { ...HOME, pace: 4 })[0]!, 2);
  const walk = lengthsAt(frame); assert.equal(lengthsAt(frame, HOME.weight), walk);
});
test('starts go from easy to hard, and the dial makes all of them harder but not those of the exam', () => {
  const { starts, standing } = SPEC.learner, put = (go: (state: Float32Array) => void) => { const state = new Float32Array(stateSize(frame, 1)); go(state); return state; }, speed = (state: Float32Array) => { let sum = 0; for (let p = 0; p < frame.points; p++) sum += Math.abs(state[PLACE * p + 2]!) + Math.abs(state[PLACE * p + 3]!); return sum; };
  const still = put((s) => rest(frame, s, 0)), average = (which: number, start = 1) => { let sum = 0; for (let g = 1; g <= 200; g++) sum += speed(put((s) => setOut(frame, s, 0, startOf(3, g, which), { ...HOME, start }))); return sum / 200; };
  for (let k = 0; k < standing; k++) assert.deepEqual(put((s) => setOut(frame, s, 0, startOf(3, 7, k))), still);
  const rungs = [standing, starts >> 1, starts - 1].map((k) => average(k)); near(rungs[1]! / rungs[2]!, (starts >> 1) / (starts - 1), 0.1); near(rungs[0]! / rungs[2]!, standing / (starts - 1), 0.05); near(average(starts - 1, 2) / rungs[2]!, 2, 0.02);
  // Turned all the way down, all that is left is the moment of its beat.
  const calm = put((s) => setOut(frame, s, 0, startOf(3, 7, starts - 1), { ...HOME, start: 0 })), phase = marksAt(frame) + MARK.phase; calm[phase] = still[phase]!; assert.deepEqual(calm.map((n) => n + 0), still);
  assert.deepEqual(put((s) => begin(frame, s, 0, 5, { ...HOME, start: 2 })), put((s) => begin(frame, s, 0, 5)));
});
test('the beat is as fast as its dial says, and a swarm differs and steps by as much', async () => {
  near(beatOf(frame, { ...HOME, beat: 2 }) / beatOf(frame), 0.5, 0.05); assert.ok(beatOf(frame, { ...HOME, beat: 0.5 }) > beatOf(frame));
  const setup = (dials: Partial<Dials>): Setup => ({ body: dog, ground: flat, brain: 'network', method: MAIN, n: 64, seed: 4, limits: { ...HOME, ...dials } }), first = firstBrain('network', frame, 4), moved = weightsIn('network', frame);
  const taught = async (dials: Partial<Dials>) => { const engine = new CpuEngine(); await engine.setup(setup(dials)); engine.perturb(1); const brains = engine.brains.slice(); engine.update(Float32Array.from({ length: 32 }, (_, p) => (p === 9 ? 0.5 : 0))); return { brains, middle: await engine.middle() }; };
  for (const [noisy, off] of [[1, 1], [4, 1]] as const) { const { brains, middle } = await taught({ noise: noisy }); for (let j = 0; j < 40; j++) { near(brains[18 * first.length + j]!, first[j]! + noisy * SPEC.learner.ars.spread * noise(4, 1, 9, j)); near(middle[j]!, first[j]! + off * SPEC.learner.ars.rate * 0.5 * noise(4, 1, 9, j), 1e-5); } }
  assert.ok(moved > 40);
});
test('a walk that costs a lot is still worth more than standing still', () => {
  // Six that walk at different costs and two that only shift their feet.
  const n = 8, tallies = new Float32Array(n * TALLY.size), costs = Float32Array.of(12, 9, 14, 10, 8, 11, 0.9, 0.8), full = SPEC.world.episode / SPEC.world.tick; for (let i = 0; i < n; i++) tallies[i * TALLY.size + TALLY.paid] = full * (i < 6 ? 0.6 : 0.02);
  const paces = Float32Array.from(costs, (_, i) => (i < 6 ? SPEC.exam.pace : 0.02)), price = priceOf(costs, paces), worth = worthOf(tallies, costs, price); near(price * 9.5, SPEC.pay.most, 1e-3); const still = Math.max(...worth.subarray(6)); assert.ok(Math.min(...worth.subarray(0, 6)) > still && worth.subarray(0, 6).filter((w) => w > 2 * still).length >= 4, [...worth].join(' '));
  const cheap = Float32Array.of(0.5, 0.6, 0.7, 0.8), all = (pace: number) => new Float32Array(4).fill(pace); assert.equal(priceOf(cheap, all(0.6)), 1);
  // A swarm of which the middle one is slower than the exam asks pays less, and one that lies still pays nothing.
  near(priceOf(cheap, all(SPEC.exam.pace / 2)), 0.5); assert.equal(priceOf(cheap, all(0)), 0); assert.equal(priceOf(cheap, all(-0.1)), 0);
});
