import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_SEEDS, barGroup, good, type BarRecord } from '../board/bars.ts';
import { besides, MEASURES, type Bar, type Effects } from '../board/effects.ts';
import { onBoard } from '../board/plan.ts';
import stored from '../board/effects.json' with { type: 'json' };
import { frameOf, type Body } from '../core/body.ts';
import { standsOn } from '../core/draft.ts';
import { pushOf } from '../core/gait.ts';
import { fingerprint } from '../core/rng.ts';
import { HOME, STOPS, STRENGTH, type Limits } from '../core/world.ts';
import { pushesLike } from '../room/words.ts';
import { ANIMALS, closest, weightLike } from '../zoo/animals.ts';
import { house } from '../zoo/house.ts';
import { readRecords } from '../../../tools/swarm/board.ts';
import { spec } from '../../../tools/swarm/record.ts';
import { fileURLToPath } from 'node:url';
import { recorded } from './recorded.ts';
import { dog } from './walking-dog.ts';

const at = (weight: number = HOME.weight, pull: Float32Array | null = null) => ({ limits: { ...HOME, weight }, pull }), name = (body: Body, weight?: number) => { const like = closest(frameOf(body), at(weight)); return typeof like === 'string' ? like : like.name; };
const effects = stored as unknown as Effects, records = readRecords<BarRecord>(fileURLToPath(new URL('../board/bars', import.meta.url)));

test('each real animal stands on the size bar where the creature pushes as hard for its weight as it was measured to', () => {
  // The dog pushes with 3.85 times its weight at 12. By hand: 3.85 x 12 / 18 for the two feet of the bushbaby, and 1.925 x 12 / 4.3 for the one of the hare.
  const frame = frameOf(dog); assert.deepEqual(ANIMALS.map((animal) => Math.round(weightLike(frame, at(), animal))), [3, 5, 14, 23]);
  for (const animal of ANIMALS) {
    const weight = weightLike(frame, at(), animal); assert.ok(Math.abs(weightLike(frame, at(48), animal) - weight) < 1e-3, 'the place does not hang on the weight it has now');
    assert.ok(Math.abs(pushOf(frame, at(weight)) / (animal.feet === 1 ? 2 : 1) - animal.push) < 1e-3); assert.equal(closest(frame, at(weight)), animal); assert.match(animal.at, /^https:\/\/doi\.org\/10\./);
  }
  // Weak muscles push half as hard, so every animal moves to half the weight.
  const weak = new Float32Array(frame.muscles).fill(STRENGTH.weak); assert.ok(Math.abs(weightLike(frame, at(HOME.weight, weak), ANIMALS[0]!) - weightLike(frame, at(), ANIMALS[0]!) * STRENGTH.weak) < 1e-3);
});

test('a creature is called after the animal that it is closest to, and after none far from all of them', () => {
  assert.deepEqual(house.map((body) => name(body)), ['Dog', 'Dog', 'Elephant', 'Hare', 'Dog', 'Elephant', 'weaker', 'Elephant', 'Hare', 'Dog', 'Elephant'], 'in the one world that all of them live in');
  const stool = house.find((b) => b.id === 'stool')!; assert.equal(name(stool, 1.5), 'stronger'); assert.equal(pushesLike(frameOf(stool), at(1.5)), 'harder than a bushbaby'); assert.equal(pushesLike(frameOf(dog), at(48)), 'less hard than an elephant'); assert.equal(pushesLike(frameOf(dog), at(24)), 'about as hard as an elephant');
});

test('the drawing sheet answers for a body that was worked out by hand', () => {
  // The same triangle as in the test of the gait: two feet that push with 2.8878 times its weight.
  const wedge: Body = { v: 1, id: 'wedge', name: 'Wedge', points: [[0, 0], [8, 0], [0, 6]], springs: [[0, 1, 0], [0, 2, 1], [1, 2, 1]] }, lifted = { points: wedge.points.map(([x, y]) => [x, y + 3] as const) };
  assert.deepEqual(standsOn(wedge), [0, 1]); assert.deepEqual(standsOn(lifted), [0, 1], 'it is set down on its lowest points'); assert.ok(Math.abs(pushOf(frameOf(wedge), at()) - 2.8878) < 1e-3); assert.equal(name(wedge), 'Dog'); assert.equal(name(wedge, 2), 'Bushbaby');
});

test('what the page says about each bar is what the runs behind the bars say', recorded, () => {
  assert.equal(effects.from, fingerprint(records.filter((r) => r.spec === spec()).map((r) => r.hash).join(' ')), 'run npm run effects'); assert.equal(effects.runs, records.length);
  for (const { id } of onBoard) for (const bar of Object.keys(STOPS) as Bar[]) STOPS[bar].forEach((stop, i) => {
    const group = barGroup(id, { ...HOME, [bar]: stop }), shown = effects.each[id]![bar][i]!; assert.equal(shown.good, good(records, group), group);
    for (const m of MEASURES) { assert.equal(shown[m].values.length, BAR_SEEDS.length); const { mean, low, high } = shown[m].middle; if (mean !== null && low !== null && high !== null) assert.ok(low <= mean && mean <= high, `${group} ${m}`); }
  });
  // In every creature a heavier body spends less of its time in the air, by more than luck would do.
  for (const { id } of onBoard) { const [light, heavy] = [effects.each[id]!.weight[0]!, effects.each[id]!.weight.at(-1)!]; assert.ok(heavy.air.middle.high! < light.air.middle.low!, id); }
});

test('a creature stands beside the runs only if no more than that bar is another one', () => {
  const beside = (bar: Bar, over: Partial<Limits>, pull: Float32Array | null = null) => besides(bar, { limits: { ...HOME, ...over }, pull });
  assert.ok(beside('weight', {})); assert.ok(beside('weight', { weight: 34 })); assert.ok(beside('grip', { grip: 0.3 }));
  assert.ok(!beside('weight', { grip: 0.3 })); assert.ok(!beside('weight', { shoves: true })); assert.ok(!beside('weight', {}, new Float32Array(8)));
});
