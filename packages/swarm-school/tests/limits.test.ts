import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_GROUPS, BAR_SEEDS, BARS } from '../board/bars.ts';
import { SEEDS } from '../board/plan.ts';
import { frameOf, type Body, type Frame } from '../core/body.ts';
import { firstBrain } from '../core/brain.ts';
import { gaitOf, pushOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { train } from '../core/run.ts';
import { Race, RACE_STEPS } from '../core/race.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, score, shove, stateSize, STEP } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { endsOf, FREE, isFree, SHOVE, shovesOf, STOPS, worldOf, type Limits, type World } from '../core/world.ts';
import { CpuEngine } from '../twin/engine.ts';
import { houseRacer } from '../zoo/champions.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';

const flat = groundOf({ kind: 'flat' }), { episode, dt } = SPEC.world, dog = house[0]!, champion = houseRacer(dog).brain;
const under = (some: Partial<Limits>, pull: Float32Array | null = null): World => worldOf(flat, { ...FREE, ...some }, pull);
/** One creature walked for an episode, in slices. */
function walk(frame: Frame, brain: Float32Array, { ground, limits, pull }: World, { slice = episode as number, shoves = null as ReturnType<typeof shovesOf> | null, start = (_: Float32Array): void => {}, after = undefined as ((step: number, state: Float32Array) => void) | undefined } = {}) {
  const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); start(state);
  const run = runnerFor(frame, ground, 'network', after ? { after: (step) => after(step, state) } : {}, { ...STEP, limits, pull, shoves });
  for (let at = 0; at < episode; at += slice) run(brain, state, 0, at, slice);
  const marks = marksAt(frame);
  return { state, score: score(frame, state, 0), work: state[marks + MARK.work]!, over: state[marks + MARK.over] === 1, still: state.slice(0, marks) };
}

test('limits that never bite change nothing, to the bit', () => {
  assert.ok(isFree(FREE) && !isFree({ ...FREE, food: 8 }) && !isFree({ ...FREE, fragility: 1 }) && !isFree({ ...FREE, weight: 7 }) && !isFree({ ...FREE, shoves: true }));
  for (const body of house) {
    const frame = frameOf(body), { brain } = houseRacer(body), free = walk(frame, brain, under({})), fed = walk(frame, brain, under({ food: 1e6 }));
    assert.deepEqual(fed.still, free.still, body.id); assert.equal(fed.score, free.score); assert.ok(!fed.over && fed.work > 0 && free.work === 0);
  }
});

test('a creature that runs out of food stops there, and its score stays', () => {
  const frame = frameOf(dog), whole = walk(frame, champion, under({ food: 1e6 })), food = (0.5 * whole.work) / (frame.points * FREE.weight * frame.length);
  let ended = -1, there = 0;
  const half = walk(frame, champion, under({ food }), { after: (step, state) => { if (ended < 0 && state[marksAt(frame) + MARK.over]) { ended = step; let sum = 0; for (let p = 0; p < frame.points; p++) sum += state[p * PLACE]!; there = (sum / frame.points - frame.startX) / frame.length; } } });
  assert.ok(half.over && ended > 100 && ended < 900 && half.score < whole.score, `ended at step ${ended}`); assert.ok(Math.abs(half.score - there) < 1e-5);
  assert.ok(half.work > endsOf(frame, { ...FREE, food }).tank && half.work < 1.05 * endsOf(frame, { ...FREE, food }).tank, 'the work stops where the food did');
  // Its muscles let go, so it comes to rest while others still run.
  for (let p = 0; p < frame.points; p++) assert.ok(Math.abs(half.state[p * PLACE + 2]!) < 0.05, `point ${p} still moves`);
  assert.deepEqual(walk(frame, champion, under({ food }), { slice: 5 }).state, half.state);
  // The gait is measured up to the same step, and gets the same work from numbers that are not rounded to 32 bits.
  const gait = gaitOf(frame, under({ food }), 'network', champion);
  assert.equal(gait.steps, ended + 1); assert.ok(Math.abs(gait.distance - half.score) < 1e-5); assert.ok(gait.falls.every((f) => f.length === gait.steps));
  assert.ok(Math.abs(gait.cost! * frame.points * FREE.weight * gait.distance * frame.length - half.work) < 0.01 * half.work);
});

/** A box on two feet, dropped with its muscles slack. */
const box: Body = { v: 1, id: 'box', name: 'Box', points: [[0, 0], [6, 0], [0, 6], [6, 6]], springs: [[0, 1, 1], [0, 2, 0], [1, 3, 0], [2, 3, 0], [0, 3, 0], [1, 2, 0]] };
test('a fall ends a run that a landing on the feet does not, and a hard landing ends it too', () => {
  const frame = frameOf(box), high = 0.15, slack = new Float32Array(firstBrain('network', frame, 1).length);
  const landed = (fragility: 0 | 1 | 2, speed: number, { upside = false, weight = FREE.weight as number } = {}) => walk(frame, slack, under({ fragility, weight }), { start: (state) => { for (let p = 0; p < 4; p++) { if (upside) state[p * PLACE + 1] = high - state[p * PLACE + 1]!; state[p * PLACE + 1]! += 1e-3; state[p * PLACE + 3] = -speed; } } }).over;
  assert.deepEqual([landed(0, 0), landed(1, 3), landed(1, 0, { upside: true }), landed(0, 0, { upside: true })], [false, false, true, false]);
  // The speed after a drop of half its height without air. It grows with the weight, because the limit is a height.
  for (const weight of [4.8, 48]) { const limit = Math.sqrt(weight * high); assert.deepEqual([landed(2, 0.95 * limit, { weight }), landed(2, 1.05 * limit, { weight })], [false, true], `at weight ${weight}`); }
});

test('weight is gravity, and it makes a creature less strong for its size', () => {
  const frame = frameOf(box), slack = new Float32Array(firstBrain('network', frame, 1).length), fallen: number[] = [];
  walk(frame, slack, under({ weight: 24 }), { start: (state) => { for (let p = 0; p < 4; p++) state[p * PLACE + 1]! += 1; }, after: (step, state) => { if (step === 9) fallen.push(-[0, 1, 2, 3].reduce((sum, p) => sum + state[p * PLACE + 3]!, 0) / 4); } });
  let v = 0; for (let i = 0; i < 10; i++) v = SPEC.world.drag * v + dt * 24;
  assert.ok(Math.abs(fallen[0]! - v) < 1e-4);
  assert.ok(Math.abs(pushOf(frameOf(dog), under({ weight: 48 })) - 3.41) < 0.01);
});

test('a slack muscle does not pull, and a weak one pulls less', () => {
  const frame = frameOf(dog), all = (n: number) => new Float32Array(frame.muscles).fill(n);
  assert.ok(Math.abs(walk(frame, champion, under({}, all(0))).score) < 1e-3); assert.deepEqual(walk(frame, champion, under({}, all(1))).state, walk(frame, champion, under({})).state);
  assert.ok(Math.abs(pushOf(frame, under({}, all(0.5))) - pushOf(frame, under({})) / 2) < 1e-4);
});

test('everybody in a generation gets the same four shoves, and the next generation gets others', () => {
  const kept = new Set<string>();
  for (let g = 1; g <= 200; g++) {
    const { at, push } = shovesOf(7, g); kept.add(`${at}`);
    for (let i = 0; i < SHOVE.count; i++) assert.ok(at[i]! % SPEC.world.tick === 0 && at[i]! >= SHOVE.first + i * SHOVE.every && at[i]! < SHOVE.first + i * SHOVE.every + SHOVE.within && Math.abs(push[i]!) >= SHOVE.most / 2 && Math.abs(push[i]!) <= SHOVE.most);
  }
  assert.ok(kept.size > 190); assert.deepEqual(shovesOf(7, 3), shovesOf(7, 3)); assert.notDeepEqual(shovesOf(8, 3), shovesOf(7, 3));
  const frame = frameOf(dog), slack = new Float32Array(champion.length), speeds: number[] = [], shoves = shovesOf(7, 3), head = frame.y.indexOf(Math.max(...frame.y));
  walk(frame, slack, under({ shoves: true }), { shoves, after: (step, state) => { if (step === shoves.at[0]! - 1 || step === shoves.at[0]!) speeds.push(state[head * PLACE + 2]!); } });
  assert.ok(Math.abs(speeds[0]!) < 0.01 && Math.sign(speeds[1]!) === Math.sign(shoves.push[0]!) && Math.abs(speeds[1]!) > 0.1, `${speeds}`);
});

test('a change in the middle of a run holds from its generation on, and the learner goes on from what it knew', async () => {
  const setup = { body: dog, ground: flat, brain: 'network', method: 'es', n: 32, seed: 5 } as const, heavy = { ...under({ weight: 24, food: 8, fragility: 1 }), from: 4 };
  const plain = await train(new CpuEngine(), setup, { generations: 6 }), kept = new Map<number, Float32Array>(), changed = await train(new CpuEngine(), setup, { generations: 6, changes: [heavy], keeps: () => true, checkpoint: (g, middle) => kept.set(g, middle) });
  assert.deepEqual(changed.generations.slice(0, 3), plain.generations.slice(0, 3)); assert.notDeepEqual(changed.generations[3], plain.generations[3]);
  // Any generation can be made again from the checkpoint before it, in the world that it lived in.
  for (const g of [3, 4, 6]) {
    const again = await train(new CpuEngine(), setup, { generations: g, changes: [heavy], from: { generation: g - 1, middle: kept.get(g - 1)! } });
    assert.deepEqual(again.generations, [changed.generations[g - 1]], `generation ${g}`);
  }
});

test('the plan for the bars has every stop of each creature once, and none of the Board\'s seeds', () => {
  assert.equal(new Set(BAR_GROUPS.map((g) => g.id)).size, BAR_GROUPS.length); assert.ok(BAR_SEEDS.every((s) => !SEEDS.includes(s)));
  for (const { id } of house) {
    const own = likeAnAnimal(id), mine = BAR_GROUPS.filter((g) => g.body.id === id).map((g) => g.limits!), at = (k: 'food' | 'weight' | 'fragility') => mine.filter((l) => (['food', 'weight', 'fragility'] as const).every((other) => other === k || l[other] === own[other])).map((l) => l[k]);
    assert.ok(STOPS.weight.some((w) => w === own.weight), `the bar stops at the ${id}'s own weight`);
    assert.deepEqual(new Set(at('food')), new Set(STOPS.food)); assert.deepEqual(new Set(at('fragility')), new Set(STOPS.fragility)); assert.deepEqual(new Set(at('weight')), new Set(BARS.weights));
  }
});

test('one shove by hand moves the same creature as a shove of the lesson, and no other', async () => {
  const engine = new CpuEngine(), frame = frameOf(dog), setup = { body: dog, ground: flat, brain: 'network', method: 'es', n: 4, seed: 1 } as const;
  await engine.setup(setup); engine.setMiddle(champion); engine.perturb(1); engine.reset(); engine.step(200);
  const before = engine.state.slice(), one = marksAt(frame) + PLACE; engine.shove(0, 0.5);
  assert.deepEqual(engine.state.subarray(one), before.subarray(one)); engine.step(100);
  const wide = walk(frame, champion, under({ food: 1e6 }), { shoves: { at: Uint32Array.of(200), push: Float32Array.of(0.5) }, after: (step, state) => { if (step === 299) assert.deepEqual(engine.state.slice(0, marksAt(frame)), state.slice(0, marksAt(frame))); } });
  assert.ok(!wide.over); engine.reset(); engine.step(300); const calm = engine.state.slice(0, one); engine.reset(); engine.step(200); assert.deepEqual(engine.state.slice(0, one), before.slice(0, one), 'the next walk knows nothing of it'); assert.notDeepEqual(calm, before.slice(0, one));
  const over = before.slice(); over[marksAt(frame) + MARK.over] = 1; shove(frame, over, 0, 0.5); assert.equal(over[2], before[2]);
});

test('a race under limits: whoever ends stops there, the other goes on, and it is over when both have', () => {
  const limits: Limits = { ...FREE, food: 4 }, hungry = { ...STEP, limits }, racer = { body: dog, kind: 'network' as const, brain: champion };
  const run = (rules: (typeof hungry | undefined)[]) => { const race = new Race(rules.map((r) => ({ ...racer, ...(r ? { rules: r } : {}) })), flat); while (!race.over) race.step(5); return race; };
  const mixed = run([hungry, undefined]), both = run([hungry, hungry]), [mine, theirs] = mixed.distances() as [number, number];
  assert.equal(mixed.at, RACE_STEPS); assert.ok(mine > 0 && theirs > 1.5 * mine, `${mine} and ${theirs}`); assert.ok(both.at < RACE_STEPS && both.at > 250); assert.equal(both.distances()[0], mine);
});
