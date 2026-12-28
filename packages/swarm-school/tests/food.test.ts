import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EATERS, endOf, finds, FOOD_GROUPS, foodGroup, FOOD_SEEDS, settleEater, type FoodRecord } from '../board/food.ts';
import { frameOf, type Body } from '../core/body.ts';
import { brainSize, sensesOf } from '../core/brain.ts';
import { stepsIn, type Setup } from '../core/engine.ts';
import { courseIn, EXAM, passes } from '../core/exam.ts';
import { courseOf, FOOD, foodText, mealsOf, pieceOf, PRICE } from '../core/food.ts';
import { gaitOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import { Race, RACE_STEPS } from '../core/race.ts';
import { readLink, writeLink } from '../core/link.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import { fingerprint, noise } from '../core/rng.ts';
import { train } from '../core/run.ts';
import { MARK, marksAt, MEAL, mealsAt, PLACE, rest, runnerFor, score, stateSize, STEP, stride, worth } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { Walker } from '../core/walker.ts';
import { priceOf, timesOf, WAY } from '../core/way.ts';
import { FREE, worldOf } from '../core/world.ts';
import { compiled } from '../scripts/lanes.ts';
import { CpuEngine } from '../twin/engine.ts';
import { examiner } from '../twin/examiner.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import eaters from '../zoo/eaters.json' with { type: 'json' };
import { HUNGRY, type StoredLesson } from '../zoo/lesson.ts';
import { floatsFromText } from '../core/bytes.ts';

const { module: lanes } = compiled(), flat = groundOf({ kind: 'flat' }), { tick, dt } = SPEC.world, dog = house[0]!, frame = frameOf(dog, [], true), limits = likeAnAnimal(dog.id);
const same = (a: Float32Array, b: Float32Array) => { const p = new Uint32Array(a.buffer, a.byteOffset, a.length), q = new Uint32Array(b.buffer, b.byteOffset, b.length); return p.length === q.length && p.every((n, i) => n === q[i]); };
const stirred = (body: Body, seed: number, eats = true) => { const f = frameOf(body, [], eats), size = brainSize('network', f), senses = sensesOf(f); return Float32Array.from({ length: size }, (_, j) => { const n = noise(seed, 1, 1, j); return j < size - 2 * senses ? 0.5 * n : j < size - senses ? 0.1 * n : 1 + Math.abs(n); }); };
const lesson = JSON.parse(readFileSync(new URL('../zoo/lessons/hound_food.json', import.meta.url), 'utf8')) as StoredLesson, taught = floatsFromText(lesson.middles.at(-1)!);
const meal = (state: Float32Array, k: number, creature = 0) => state[creature * stride(frame) + mealsAt(frame) + k]!;

test('a piece falls ahead or behind with an even chance, within reach of a short walk, and the same for everybody', () => {
  const { key } = courseOf(1, 5), pieces = Array.from({ length: 4000 }, (_, n) => pieceOf(key, n)), behind = pieces.filter((p) => p.side < 0).length;
  assert.ok(Math.abs(behind - 2000) < 150, `${behind} of 4,000 fell behind`); assert.ok(pieces.every((p) => p.far >= FOOD.nearest && p.far < FOOD.nearest + FOOD.within + 1e-6 && p.far > FOOD.reach));
  assert.deepEqual(pieceOf(key, 7), pieces[7]); assert.equal(new Set([...Array.from({ length: 200 }, (_, g) => courseOf(1, g + 1).key), ...Array.from({ length: EXAM.starts }, (_, i) => courseIn(i).key)]).size, 200 + EXAM.starts, 'no two runs have the same food');
  assert.equal(courseOf(1, FOOD.practice.generations).practice, true); assert.equal(courseOf(1, FOOD.practice.generations + 1).practice, false); assert.equal(courseIn(0).practice, false);
  assert.equal(stepsIn({}, 1), SPEC.world.episode); assert.equal(stepsIn({ eats: true }, FOOD.practice.generations), FOOD.practice.steps); assert.equal(stepsIn({ eats: true }, FOOD.practice.generations + 1), FOOD.lesson.steps);
});

test('in life nothing fills a store but food, and in practice it fills by itself', () => {
  const still = new Float32Array(brainSize('network', frame)), run = (practice: boolean, seconds: number) => { const state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); runnerFor(frame, flat, 'network', {}, { ...STEP, limits: { ...limits, fragility: 0 }, course: { key: 9, practice } })(still, state, 0, 0, Math.round(seconds / dt)); return state; };
  const { store, meal: gives, gone } = mealsOf(frame, limits.weight, false), left = (state: Float32Array) => 1 - state[marksAt(frame) + MARK.gone]! / store;
  // One that stands still, with the food out of its reach.
  assert.ok(Math.abs(1 - gone / store - FOOD.starts) < 1e-6 && Math.abs(gives / store - FOOD.meal / FOOD.store) < 1e-6);
  assert.ok(Math.abs(left(run(false, 10)) - (FOOD.starts - (10 * FOOD.alive) / FOOD.store)) < 0.01, `${left(run(false, 10))} is left after ten seconds`); assert.ok(left(run(false, 40)) < 0.001); assert.ok(left(run(true, 10)) > 0.99);
  assert.equal(meal(run(false, 10), MEAL.ateAhead) + meal(run(false, 10), MEAL.ateBehind), 0); assert.equal(meal(run(false, 11), MEAL.count), 2, 'a piece that nobody takes is gone, and another one falls');
});

test('a piece that it comes near enough to is eaten, and the next one falls later', () => {
  const state = new Float32Array(stateSize(frame, 1)), still = new Float32Array(brainSize('network', frame)), step = (from: number, steps: number) => runnerFor(frame, flat, 'network', {}, { ...STEP, limits: { ...limits, fragility: 0 }, course: { key: 9, practice: false } })(still, state, 0, from, steps); rest(frame, state, 0); step(0, 500);
  const middle = () => { let sum = 0; for (let p = 0; p < frame.points; p++) sum += state[p * PLACE]!; return sum / frame.points; }, was = state[marksAt(frame) + MARK.gone]!, { side } = pieceOf(9, 0);
  state[mealsAt(frame) + MEAL.place] = middle() + 0.9 * PRICE.reach * frame.length; step(500, tick);
  assert.equal(meal(state, side > 0 ? MEAL.ateAhead : MEAL.ateBehind), 1); assert.equal(meal(state, MEAL.side), 0); assert.ok(was - state[marksAt(frame) + MARK.gone]! > 0.99 * mealsOf(frame, limits.weight, false).meal);
  step(500 + tick, (FOOD.next - 1) * tick); assert.equal(meal(state, MEAL.count), 1); step(500 + FOOD.next * tick, tick); assert.equal(meal(state, MEAL.count), 2);
});

test('a run is worth the way toward food and the pieces, in life less its hunger, and one that fell goes hungry until the end', () => {
  const state = new Float32Array(stateSize(frame, 1)), at = mealsAt(frame), marks = marksAt(frame), price = FOOD.hunger * dt * tick, found = 3 + 3 * FOOD.practice.piece; rest(frame, state, 0);
  state[at + MEAL.toward] = 3; state[at + MEAL.ateAhead] = 2; state[at + MEAL.ateBehind] = 1; assert.equal(worth(frame, state, 0, true, 600), found);
  state[at + MEAL.hunger] = 100; state[at + MEAL.lived] = 600; assert.ok(Math.abs(worth(frame, state, 0, false, 600) - (found - 100 * price)) < 1e-5);
  for (let p = 0; p < frame.points; p++) state[p * PLACE] = state[p * PLACE]! + 5 * frame.length; assert.ok(Math.abs(score(frame, state, 0) - 5) < 1e-5); assert.ok(Math.abs(worth(frame, state, 0, false, 600) - (found - 100 * price)) < 1e-5, 'the distance ahead earns nothing');
  state[marks + MARK.over] = 1; state[at + MEAL.lived] = 200; assert.ok(Math.abs(worth(frame, state, 0, false, 600) - (found - 500 * price)) < 1e-5);
});

test('the way to food has a price ahead and one back, and one that does not go there has none', () => {
  const world = worldOf(flat, limits), [ahead, behind] = priceOf(frame, world, 'network', taught); assert.ok(ahead! > 0.2 && ahead! < 3 && behind! > 0.2 && behind! < 3, `${ahead} ahead and ${behind} back`);
  assert.deepEqual(priceOf(frame, world, 'network', new Float32Array(brainSize('network', frame))), [null, null]); assert.equal(timesOf([0.5, 0.75]), WAY.fair); assert.equal(timesOf([0.5, null]), null);
});

test('the fast lanes feed every creature to the very bits of the twin, in practice and in life, and so do whole lessons', async () => {
  let ate = 0, fell = 0;
  for (const [i, body] of house.entries()) for (const g of [3, FOOD.practice.generations + 20]) {
    const setup: Setup = { body, ground: groundOf({ kind: i % 2 ? 'flat' : 'steps' }), limits: { ...likeAnAnimal(body.id), fragility: i % 2 ? 1 : 0, shoves: i > 2 }, brain: 'network', method: 'ars', n: 20, seed: i + 1, eats: true }, twin = new CpuEngine(), fast = new CpuEngine({ lanes });
    for (const e of [twin, fast]) { await e.setup(setup); e.setMiddle(stirred(body, i)); e.perturb(g); e.reset(); e.step(700); e.step(300); }
    for (const part of ['brains', 'state', 'felt'] as const) assert.ok(same(twin[part], fast[part]), `${part} of ${body.id} in generation ${g}`);
    assert.deepEqual(await fast.scores(), await twin.scores());
    const f = frameOf(body, [], true); for (let c = 0; c < 20; c++) { const of = (k: number) => fast.state[c * stride(f) + mealsAt(f) + k]!; ate += of(MEAL.ateAhead) + of(MEAL.ateBehind); fell += fast.state[c * stride(f) + marksAt(f) + MARK.over]!; }
  }
  assert.ok(ate > 5 && fell > 5, `${ate} pieces were eaten, and ${fell} fell`);
  // Across the end of practice, where the runs grow longer.
  const setup: Setup = { body: house[3]!, ground: flat, limits: likeAnAnimal('stool'), brain: 'network', method: 'ars', n: 32, seed: 9, eats: true }, from = { generation: FOOD.practice.generations - 1, middle: stirred(house[3]!, 2) }, run = (engine: CpuEngine) => train(engine, setup, { generations: from.generation + 3, from });
  assert.deepEqual(await run(new CpuEngine({ lanes, brief: true })), await run(new CpuEngine()));
});

test('the dog of the recorded lesson finds its food on both sides, and does not with a blindfold on', () => {
  const fast = examiner(frame, 'network', lanes), world = worldOf(flat, limits), seeing = fast(taught, world), blind = fast(taught, world, true);
  assert.ok(passes(seeing) && Math.min(seeing.ate!.ahead, seeing.ate!.behind) > 0.8, JSON.stringify(seeing)); assert.ok(!passes(blind), JSON.stringify(blind));
  assert.deepEqual(examiner(frame, 'network')(taught, world, true), blind, 'the twin alone comes to the same');
});

test('the recorded lesson with food is of these rules, and what it practised already shows in the exam', () => {
  assert.equal(lesson.spec, fingerprint(foodText()), 'the rules of the food have changed. Run npm run zoo -- --kinds food'); assert.equal(lesson.body, HUNGRY.id); assert.deepEqual(lesson.shows, HUNGRY.shows);
  for (const list of [lesson.champion, lesson.ahead!, lesson.behind!]) assert.equal(list.length, HUNGRY.generations); assert.ok(lesson.reached! <= FOOD.practice.generations);
  // Its two new senses keep the scale that they came on, so a hungry creature does not feel a hundred times what a full one did.
  const scale = taught.subarray(brainSize('network', frame) - sensesOf(frame)), middles = taught.subarray(brainSize('network', frame) - 2 * sensesOf(frame), brainSize('network', frame) - sensesOf(frame)); assert.deepEqual([...scale.slice(-FOOD.senses), ...middles.slice(-FOOD.senses)], [1, 1, 0, 0]); assert.notEqual(scale[0], 1);
  assert.ok(Math.min(lesson.ahead!.at(-1)!, lesson.behind!.at(-1)!) >= FOOD.exam.share);
});

test('a link says whether its creature eats, and one from before there was food reads as it always did', () => {
  for (const eats of [true, false]) {
    const f = frameOf(dog, [], eats), brain = { kind: 'network', ...packBrain(stirred(dog, 2, eats), f) } as const, read = readLink(writeLink({ floor: { kind: 'flat' }, points: dog.points, springs: dog.springs, brain, limits, eats }));
    assert.ok(read.ok); assert.equal(read.shared.eats, eats); assert.deepEqual(unpackBrain(read.shared.brain!), unpackBrain(brain)); assert.deepEqual(read.shared.limits, limits);
    const bare = readLink(writeLink({ floor: { kind: 'flat' }, points: dog.points, springs: dog.springs, brain: null, eats })); assert.ok(bare.ok && bare.shared.eats === eats);
  }
  const { floor, points, springs } = { floor: { kind: 'flat' }, points: dog.points, springs: dog.springs } as const; assert.equal(writeLink({ floor, points, springs, brain: null }), writeLink({ floor, points, springs, brain: null, eats: false }));
});

test('the one in front lives on what it finds for as long as it is watched, and loses its food with a blindfold on', () => {
  const live = (blind: boolean) => { const w = new Walker(frame, 'network', 3); w.live(worldOf(flat, limits)); w.blind = blind; w.learn(taught); let nearest = 1; for (let s = 0; s < 40_000; s += 100) { w.step(100); if (s > 4000) nearest = Math.min(nearest, w.full); if (w.food !== null) assert.ok(Math.abs(w.food - w.x) / frame.length < 60); } return { ...w.eaten, nearest, rose: w.rose, far: w.lengths }; };
  const seeing = live(false), blind = live(true), share = ({ ahead, behind, ateAhead, ateBehind }: typeof seeing) => Math.min(ateAhead / ahead, ateBehind / behind);
  // Without strength it would lie there for good. It gets up again with some food in its store, and walks on.
  assert.ok(seeing.rose < 2 && blind.rose > 3 && blind.far > 5, `it was set on its feet ${blind.rose} times`);
  assert.ok(seeing.ahead > 10 && seeing.behind > 10); assert.ok(share(seeing) > 0.8, JSON.stringify(seeing)); assert.ok(share(blind) < 0.5, JSON.stringify(blind));
});

test('a creature that does not eat is worked out as it always was', () => {
  const plain = frameOf(dog), a = new Float32Array(stateSize(plain, 1)), b = a.slice(), brain = Float32Array.from({ length: brainSize('network', plain) }, (_, j) => noise(4, 1, 1, j)); for (const s of [a, b]) rest(plain, s, 0);
  assert.equal(stride(plain) + MEAL.all, stride(frame)); assert.equal(plain.inputs + FOOD.senses, frame.inputs);
  runnerFor(plain, flat, 'network')(brain, a, 0, 0, 1000); runnerFor(plain, flat, 'network', {}, { ...STEP, limits: FREE, course: { key: 3, practice: false } })(brain, b, 0, 0, 1000); assert.ok(same(a, b));
});

test('in a race, and where its gait is measured, its food lies ahead and it does not tire', () => {
  const race = new Race([{ body: dog, kind: 'network', brain: taught, rules: { ...STEP, limits: { ...limits, energy: 1.5 } }, eats: true }], flat); race.step(RACE_STEPS); const far = (race.distances()[0]! * SPEC.floor.cell) / frame.length, gait = gaitOf(frame, worldOf(flat, { ...limits, energy: 1.5 }), 'network', taught);
  assert.ok(far > 5, `${far} body lengths`); assert.ok(Math.abs(gait.distance - far) < 1e-5); assert.equal(race.lanes[0]!.state[marksAt(frame) + MARK.gone], 0); assert.ok(Object.values(gait).every((v) => typeof v !== 'number' || Number.isFinite(v)));
});

test('who gets the switch follows from the records alone', () => {
  assert.equal(FOOD_GROUPS.length, house.length); assert.equal(FOOD_SEEDS.length, 20); assert.ok(FOOD_GROUPS.every((g) => g.eats && g.generations === FOOD.lesson.generations));
  assert.ok(finds([0.5, 0.5]) && !finds([1, 0.49]) && !finds([0.49, 1]));
  const folder = new URL('../board/food/', import.meta.url), records = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(new URL(f, folder), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as FoodRecord)) : [], now = fingerprint(foodText());
  assert.equal(records.length, FOOD_GROUPS.length * FOOD_SEEDS.length); assert.ok(records.every((r) => r.spec === now && r.ahead.length === FOOD.lesson.generations), 'the rules of the food have changed. Record these runs again');
  for (const { id } of house) { const settled = settleEater(records, id); assert.deepEqual((eaters as Record<string, unknown>)[id], settled, `${id}: run npm run board -- --plan food --settle`); assert.equal(settled.suits, records.filter((r) => r.group === foodGroup(id) && finds(endOf(r))).length >= EATERS.enough); }
});
