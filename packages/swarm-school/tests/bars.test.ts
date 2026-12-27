import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_GROUPS, BAR_SEEDS, barGroup, BARS, settle, walked, type BarRecord } from '../board/bars.ts';
import { SPEC } from '../core/spec.ts';
import { FREE } from '../core/world.ts';
import { house, likeAnAnimal, SETTLED } from '../zoo/house.ts';
import { readRecords } from '../../../tools/swarm/board.ts';
import { spec } from '../../../tools/swarm/record.ts';
import { fileURLToPath } from 'node:url';

const records = readRecords<BarRecord>(fileURLToPath(new URL('../board/bars', import.meta.url)));

test('every run behind the bars is recorded once, in this world, and none is left from an earlier plan', () => {
  const key = (group: string, seed: number) => `${group} ${seed}`, want = BAR_GROUPS.flatMap((g) => BAR_SEEDS.map((seed) => key(g.id, seed))).sort();
  assert.deepEqual(records.map((r) => key(r.group, r.seed)).sort(), want); assert.ok(records.every((r) => r.spec === spec()));
});
test('the weight of each creature is the one that its runs settle', () => {
  for (const { id } of house) assert.deepEqual(SETTLED[id], settle(records, id), id);
  // By hand: 8 at the lightest and 9 at the second. The second is the heaviest that is enough. With 6 and 6, neither is, and the heavier one stands.
  const made = (weight: number, n: number) => Array.from({ length: BARS.seeds }, (_, i) => ({ group: barGroup('hound', { ...likeAnAnimal('hound'), weight }), gait: { distance: i < n ? SPEC.walk : 1 } }) as BarRecord);
  const at = (...counts: number[]) => { const { weight, walked: n, suits } = settle(BARS.weights.flatMap((weight, i) => made(weight, counts[i]!)), 'hound'); return [weight, n, suits]; };
  assert.deepEqual(at(8, 9, 7, 0), [12, 9, true]); assert.deepEqual(at(1, 6, 6, 0), [24, 6, false]); assert.equal(walked(made(FREE.weight, 3), made(FREE.weight, 3)[0]!.group), 3);
});
