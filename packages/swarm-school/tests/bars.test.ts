import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_GROUPS, BAR_SEEDS, barGroup, BARS, good, settle, type BarRecord } from '../board/bars.ts';
import { EXAM } from '../core/exam.ts';
import { FREE, STOPS } from '../core/world.ts';
import { house, likeAnAnimal, SETTLED } from '../zoo/house.ts';
import { readRecords } from '../../../tools/swarm/board.ts';
import { spec } from '../../../tools/swarm/record.ts';
import { fileURLToPath } from 'node:url';

const records = readRecords<BarRecord>(fileURLToPath(new URL('../board/bars', import.meta.url)));

test('every run behind the bars is recorded once, in this world, and none is left from an earlier plan', () => {
  const key = (group: string, seed: number) => `${group} ${seed}`, want = BAR_GROUPS.flatMap((g) => BAR_SEEDS.map((seed) => key(g.id, seed))).sort();
  assert.deepEqual(records.map((r) => key(r.group, r.seed)).sort(), want); assert.ok(records.every((r) => r.spec === spec()));
});
test('the weight of each creature is the one that its runs settle, and enough of its swarms make a good walker there', () => {
  for (const { id } of house) { assert.deepEqual(SETTLED[id], settle(records, id), id); assert.ok(SETTLED[id]!.suits, `${id} has no place in the room`); }
  // By hand. The heaviest weight with 18 of 20 is taken, and not a heavier one with fewer. With 17 and 17 at best, the heavier one stands.
  const made = (weight: number, n: number) => Array.from({ length: BARS.seeds }, (_, i) => ({ group: barGroup('hound', { ...likeAnAnimal('hound'), weight }), exam: { upright: i < n ? EXAM.starts : 0, lengths: EXAM.lengths } }) as BarRecord);
  const at = (...counts: number[]) => { const { weight, good: n, suits } = settle(STOPS.weight.flatMap((weight, i) => made(weight, counts[i]!)), 'hound'); return [weight, n, suits]; };
  assert.deepEqual(at(20, 20, 19, 18, 17, 16, 0), [17, 18, true]); assert.deepEqual(at(3, 17, 9, 17, 16, 2, 0), [17, 17, true]); assert.deepEqual(at(0, 0, 0, 0, 0, 15, 15), [48, 15, false]);
  assert.equal(good(made(FREE.weight, 3), made(FREE.weight, 3)[0]!.group), 3);
});
