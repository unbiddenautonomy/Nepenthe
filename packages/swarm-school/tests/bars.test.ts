import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BAR_GROUPS, BAR_SEEDS, barGroup, BARS, good, type BarRecord } from '../board/bars.ts';
import { frameOf } from '../core/body.ts';
import { EXAM, gradeOf, lengthsAt } from '../core/exam.ts';
import { HOME } from '../core/world.ts';
import { house } from '../zoo/house.ts';
import { readRecords } from '../../../tools/swarm/board.ts';
import { spec } from '../../../tools/swarm/record.ts';
import { fileURLToPath } from 'node:url';
import { recorded } from './recorded.ts';

const records = readRecords<BarRecord>(fileURLToPath(new URL('../board/bars', import.meta.url)));

test('every run behind the bars is recorded once, in this world, and none is left from an earlier plan', recorded, () => {
  const key = (group: string, seed: number) => `${group} ${seed}`, want = BAR_GROUPS.flatMap((g) => BAR_SEEDS.map((seed) => key(g.id, seed))).sort();
  assert.deepEqual(records.map((r) => key(r.group, r.seed)).sort(), want); assert.ok(records.every((r) => r.spec === spec()));
});
test('a bar counts the swarms that made a good walker at one of its stops', () => {
  const frame = frameOf(house[0]!), made = (weight: number, n: number) => Array.from({ length: BARS.seeds }, (_, i) => ({ group: barGroup('hound', { ...HOME, weight }), exam: gradeOf(frame, { upright: i < n ? EXAM.starts : 0, lengths: lengthsAt(frame, weight) }, weight) }) as BarRecord);
  assert.equal(good(made(HOME.weight, 3), made(HOME.weight, 3)[0]!.group), 3); assert.equal(good([...made(24, 5), ...made(34, 7)], barGroup('hound', { ...HOME, weight: 34 })), 7);
});
