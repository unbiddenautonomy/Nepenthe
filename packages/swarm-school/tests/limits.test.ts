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
import { stream } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';
import { endsOf, FREE, isFree, LIMITS, SHOVE, shovesOf, STOPS, STORE, worldOf, type Limits, type World } from '../core/world.ts';
import { CpuEngine } from '../twin/engine.ts';
import { houseRacer } from '../zoo/champions.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import { champion, dog } from './bounder.ts';

const flat = groundOf({ kind: 'flat' }), { episode, dt } = SPEC.world;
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
  assert.ok(isFree(FREE)); for (const some of [{ energy: 3 }, { fragility: 1 }, { weight: 7 }, { shoves: true }, { air: 1 }, { joints: 0.1 }, { grip: 0.3 }] as const) assert.ok(!isFree({ ...FREE, ...some }), JSON.stringify(some));
  assert.ok(STOPS.air[0] === FREE.air && STOPS.air.every((left, i) => !i || left > STOPS.air[i - 1]!));
  for (const body of house) {
    const frame = frameOf(body), { brain } = houseRacer(body), free = walk(frame, brain, under({})), fed = walk(frame, brain, under({ energy: 1e6 }));
    assert.deepEqual(fed.still, free.still, body.id); assert.equal(fed.score, free.score); assert.ok(!fed.over && fed.work > 0 && free.work === 0);
  }
});

test('energy that is spent faster than it comes back makes a creature weak, ends nothing, and comes back when it rests', () => {
  const frame = frameOf(dog), marks = marksAt(frame), left: number[] = [], energy = 0.5, { store, back } = endsOf(frame, { ...FREE, energy }), whole = walk(frame, champion, under({ energy: 1e6 }));
  const tired = walk(frame, champion, under({ energy }), { after: (_, state) => left.push(1 - state[marks + MARK.gone]! / store) });
  assert.ok(!tired.over && tired.score > 0 && tired.score < 0.8 * whole.score, `${tired.score} and ${whole.score}`); assert.ok(left[0]! > 0.9 && Math.min(...left) < STORE.weak);
  // Whatever it spent came out of its store, or came back since.
  assert.ok(Math.abs(tired.work - store * (1 - left.at(-1)!) - episode * back) < 1e-3 * store && whole.work > 5 * tired.work, `${tired.work} and ${whole.work}`);
  assert.deepEqual(walk(frame, champion, under({ energy }), { slice: 5 }).state, tired.state);
  // The gait gets the same work from numbers that are not rounded to 32 bits.
  const gait = gaitOf(frame, under({ energy }), 'network', champion); assert.equal(gait.steps, episode); assert.equal(gait.ended, null);
  assert.ok(Math.abs(gait.cost! * frame.points * FREE.weight * gait.distance * frame.length - tired.work) < 0.01 * tired.work);
  // One that lies still gets all of it back, and no more than its store.
  const slack = new Float32Array(champion.length), empty = walk(frame, slack, under({ energy: 3 }), { start: (state) => { state[marks + MARK.gone] = store; } }); assert.equal(empty.state[marks + MARK.gone], 0);
});

test('thin air leaves more of a speed, joints that rub still a body, and with less grip its feet slip', () => {
  const frame = frameOf(box), slack = new Float32Array(firstBrain('network', frame, 1).length), speed = (state: Float32Array) => [0, 1, 2, 3].reduce((sum, p) => sum + state[p * PLACE + 2]!, 0) / 4;
  // Thrown along high above the floor, for as long as it does not land.
  const thrown = (some: Partial<Limits>, start: (state: Float32Array) => void = () => {}, steps = 50) => { let at = new Float32Array(); walk(frame, slack, under(some), { start: (state) => { for (let p = 0; p < 4; p++) { state[p * PLACE + 1]! += 1; state[p * PLACE + 2] = 1; } start(state); }, after: (step, state) => { if (step === steps - 1) at = state.slice(); } }); return at; };
  for (const air of STOPS.air) assert.ok(Math.abs(speed(thrown({ air })) - air ** 50) < 1e-3, `air ${air}`);
  // One corner is pulled out. How much the box still swings, after a while without air.
  const swing = (joints: number) => { const state = thrown({ air: 1, joints }, (s) => { s[0]! -= 0.02; }), [x, y] = [0, 1].map((k) => [0, 1, 2, 3].reduce((sum, p) => sum + state[p * PLACE + 2 + k]!, 0) / 4) as [number, number]; return [0, 1, 2, 3].reduce((sum, p) => sum + (state[p * PLACE + 2]! - x) ** 2 + (state[p * PLACE + 3]! - y) ** 2, 0); };
  const [free, some, more] = STOPS.joints.map(swing) as [number, number, number]; assert.ok(free > 3 * some && some > 3 * more, `${free}, ${some}, ${more}`);
  // Pushed along the floor, it slides further with every stop.
  const slid = STOPS.grip.map((grip) => { const { state } = walk(frame, slack, under({ grip }), { start: (s) => { for (let p = 0; p < 4; p++) s[p * PLACE + 2] = 1; } }); return score(frame, state, 0); }); assert.ok(slid.every((far, i) => !i || far > slid[i - 1]!), `${slid}`);
});

test('no creature shakes itself apart at any stop of air and joints, whatever its muscles do', () => {
  for (const body of house) for (const air of STOPS.air) for (const joints of STOPS.joints) {
    const frame = frameOf(body), state = new Float32Array(stateSize(frame, 1)), next = stream(3); let longest = 0; rest(frame, state, 0);
    runnerFor(frame, flat, 'network', { drive: (_, signals) => { for (let m = 0; m < signals.length; m++) signals[m] = next() < 0.5 ? -1 : 1; }, after: () => { for (let s = 0; s < frame.springs; s++) { const a = frame.a[s]! * PLACE, b = frame.b[s]! * PLACE; longest = Math.max(longest, Math.sqrt((state[a]! - state[b]!) ** 2 + (state[a + 1]! - state[b + 1]!) ** 2) / frame.rest[s]!); } } }, { ...STEP, limits: { ...FREE, air, joints } })(champion, state, 0, 0, episode);
    assert.ok(state.every(Number.isFinite) && longest < 3, `${body.id}, air ${air}, joints ${joints}: a spring got ${longest.toFixed(1)} times as long`);
  }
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
  const setup = { body: dog, ground: flat, brain: 'network', method: 'es', n: 32, seed: 5 } as const, heavy = { ...under({ weight: 24, energy: 1, fragility: 1, air: STOPS.air[2], joints: 0.1 }), from: 4 };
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
    const own = likeAnAnimal(id), mine = BAR_GROUPS.filter((g) => g.body.id === id).map((g) => g.limits!), at = (k: keyof Limits) => new Set(mine.filter((l) => LIMITS.every((other) => other === k || l[other] === own[other])).map((l) => l[k]));
    assert.ok(STOPS.weight.some((w) => w === own.weight), `the bar stops at the ${id}'s own weight`);
    assert.deepEqual(at('weight'), new Set(BARS.weights)); for (const k of ['energy', 'fragility', 'air', 'joints', 'grip'] as const) assert.deepEqual(at(k), new Set<unknown>(STOPS[k]), k);
  }
});

test('a shove by hand is the same as one of the lesson, and a run that is over is left alone', () => {
  const frame = frameOf(dog), state = new Float32Array(stateSize(frame, 1)), run = runnerFor(frame, flat, 'network', {}, { ...STEP, limits: { ...FREE, energy: 1e6 } }); rest(frame, state, 0);
  run(champion, state, 0, 0, 200); shove(frame, state, 0, 0.5); run(champion, state, 0, 200, 100);
  const wide = walk(frame, champion, under({ energy: 1e6 }), { shoves: { at: Uint32Array.of(200), push: Float32Array.of(0.5) }, after: (step, now) => { if (step === 299) assert.deepEqual(state.slice(0, marksAt(frame)), now.slice(0, marksAt(frame))); } });
  assert.ok(!wide.over); const over = state.slice(); over[marksAt(frame) + MARK.over] = 1; shove(frame, over, 0, 0.5); assert.equal(over[2], state[2]);
});

test('a race under limits: whoever ends stops there, the other goes on, and it is over when both have', () => {
  const limits: Limits = { ...FREE, fragility: 1, weight: 12 }, frail = { ...STEP, limits }, racer = { body: dog, kind: 'network' as const, brain: champion };
  const run = (rules: (typeof frail | undefined)[]) => { const race = new Race(rules.map((r) => ({ ...racer, ...(r ? { rules: r } : {}) })), flat); while (!race.over) race.step(5); return race; };
  const mixed = run([frail, undefined]), both = run([frail, frail]), [mine, theirs] = mixed.distances() as [number, number];
  assert.equal(mixed.at, RACE_STEPS); assert.ok(mine > 0 && theirs > 1.5 * mine, `${mine} and ${theirs}`); assert.ok(both.at < RACE_STEPS && both.at > 250); assert.equal(both.distances()[0], mine);
});
