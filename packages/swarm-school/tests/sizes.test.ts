import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_SEEDS, barGroup, good, type BarRecord } from '../board/bars.ts';
import { besides, MEASURES, type Bar, type Effects } from '../board/effects.ts';
import stored from '../board/effects.json' with { type: 'json' };
import { frameOf, type Body } from '../core/body.ts';
import { isSlender, SLENDER, standsOn } from '../core/draft.ts';
import { passes } from '../core/exam.ts';
import { pushOf } from '../core/gait.ts';
import { fingerprint } from '../core/rng.ts';
import { FREE, STOPS, STRENGTH } from '../core/world.ts';
import { pushesLike } from '../room/words.ts';
import { ANIMALS, closest, weightLike } from '../zoo/animals.ts';
import { Breeding, type BreedRecord } from '../zoo/breed.ts';
import { drawn, house, likeAnAnimal } from '../zoo/house.ts';
import { readRecords } from '../../../tools/swarm/board.ts';
import { spec } from '../../../tools/swarm/record.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dog } from './walking-dog.ts';

/** The recorded runs of bodies that evolve, and those of as many random ones. */
const runs = ['run', 'random'].flatMap((kind) => [1, 2, 3].map((seed) => Breeding.from(JSON.parse(readFileSync(new URL(`../board/breeds/${kind}-${seed}.json`, import.meta.url), 'utf8')) as BreedRecord)));
const at = (weight: number = FREE.weight, pull: Float32Array | null = null) => ({ limits: { ...FREE, weight }, pull }), name = (body: Body, weight?: number) => { const like = closest(frameOf(body), at(weight)); return typeof like === 'string' ? like : like.name; };
const effects = stored as unknown as Effects, records = readRecords<BarRecord>(fileURLToPath(new URL('../board/bars', import.meta.url)));

test('each real animal stands on the size bar where the creature pushes as hard for its weight as it was measured to', () => {
  // The first dog pushes with 34.1 times its weight at 4.8. By hand: 34.1 x 4.8 / 18 for the two feet of the bushbaby, and 17.05 x 4.8 / 4.3 for the one of the hare.
  const frame = frameOf(dog); assert.deepEqual(ANIMALS.map((animal) => Math.round(weightLike(frame, at(), animal))), [9, 19, 51, 82]);
  for (const animal of ANIMALS) {
    const weight = weightLike(frame, at(), animal); assert.ok(Math.abs(weightLike(frame, at(48), animal) - weight) < 1e-3, 'the place does not hang on the weight it has now');
    assert.ok(Math.abs(pushOf(frame, at(weight)) / (animal.feet === 1 ? 2 : 1) - animal.push) < 1e-3); assert.equal(closest(frame, at(weight)), animal); assert.match(animal.at, /^https:\/\/doi\.org\/10\./);
  }
  // Weak muscles push half as hard, so every animal moves to half the weight.
  const weak = new Float32Array(frame.muscles).fill(STRENGTH.weak); assert.ok(Math.abs(weightLike(frame, at(FREE.weight, weak), ANIMALS[0]!) - weightLike(frame, at(), ANIMALS[0]!) * STRENGTH.weak) < 1e-3);
});

test('a creature is called after the animal that it is closest to, and after none far from all of them', () => {
  assert.deepEqual(house.map((body) => name(body, likeAnAnimal(body.id).weight)), ['Hare', 'Hare', 'Hare', 'Hare', 'Dog', 'Dog']);
  const stool = house.find((b) => b.id === 'stool')!; assert.equal(name(stool), 'stronger'); assert.equal(pushesLike(frameOf(stool), at()), 'harder than a bushbaby'); assert.equal(pushesLike(frameOf(dog), at(200)), 'less hard than an elephant'); assert.equal(pushesLike(frameOf(dog), at(82)), 'about as hard as an elephant');
});

test('the drawing sheet answers for a body that was worked out by hand', () => {
  // The same triangle as in the test of the gait: two feet, and 30000 x 0.15 x 0.3 / 14.4 times its weight.
  const wedge: Body = { v: 1, id: 'wedge', name: 'Wedge', points: [[0, 0], [8, 0], [0, 6]], springs: [[0, 1, 0], [0, 2, 1], [1, 2, 1]] }, lifted = { points: wedge.points.map(([x, y]) => [x, y + 3] as const) };
  assert.deepEqual(standsOn(wedge), [0, 1]); assert.deepEqual(standsOn(lifted), [0, 1], 'it is set down on its lowest points'); assert.ok(Math.abs(pushOf(frameOf(wedge), at()) - 93.75) < 0.01); assert.equal(name(wedge, 25), 'Bushbaby');
  assert.deepEqual([...house, ...drawn].filter(isSlender).map((b) => b.id), ['kangaroo', 'hopper'], 'only these two are tall for the little that they stand on');
  assert.ok(isSlender({ points: [[4, 0], [3, 3], [5, 3]] }), 'one on a single foot'); assert.ok(!isSlender({ points: [] }));
  assert.equal(runs.reduce((sum, run) => sum + run.made.length, 0), SLENDER.of);
  const share = (slender: boolean) => { const all = runs.flatMap((run) => run.made.filter((one) => isSlender(one) === slender).map((one) => Number(passes(run.grades[one.at]!)))); return Math.round((100 * all.reduce((sum, one) => sum + one, 0)) / all.length) / 100; };
  assert.deepEqual([share(true), share(false)], [SLENDER.good, SLENDER.others], 'and what the sheet says of slender bodies is in the recorded runs');
});

test('what the page says about each bar is what the runs behind the bars say', () => {
  assert.equal(effects.from, fingerprint(records.filter((r) => r.spec === spec()).map((r) => r.hash).join(' ')), 'run npm run effects'); assert.equal(effects.runs, records.length);
  for (const { id } of house) for (const bar of Object.keys(STOPS) as Bar[]) STOPS[bar].forEach((stop, i) => {
    const group = barGroup(id, { ...likeAnAnimal(id), [bar]: stop }), shown = effects.each[id]![bar][i]!; assert.equal(shown.good, good(records, group), group);
    for (const m of MEASURES) { assert.equal(shown[m].values.length, BAR_SEEDS.length); const { mean, low, high } = shown[m].middle; if (mean !== null && low !== null && high !== null) assert.ok(low <= mean && mean <= high, `${group} ${m}`); }
  });
  // In every creature a heavier body spends less of its time in the air, by more than luck would do.
  for (const { id } of house) { const [light, heavy] = [effects.each[id]!.weight[0]!, effects.each[id]!.weight.at(-1)!]; assert.ok(heavy.air.middle.high! < light.air.middle.low!, id); }
});

test('a creature stands beside the runs only if no more than that bar is another one', () => {
  const own = likeAnAnimal('hound'); assert.ok(besides('hound', 'weight', { limits: own, pull: null })); assert.ok(besides('hound', 'weight', { limits: { ...own, weight: 34 }, pull: null }));
  assert.ok(!besides('hound', 'weight', { limits: { ...own, grip: 0.3 }, pull: null })); assert.ok(besides('hound', 'grip', { limits: { ...own, grip: 0.3 }, pull: null })); assert.ok(!besides('hound', 'weight', { limits: { ...own, shoves: true }, pull: null })); assert.ok(!besides('hound', 'weight', { limits: own, pull: new Float32Array(8) }));
});
