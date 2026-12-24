import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { match } from '../../../tools/train-backgammon/train.ts';
import results from '../../../tools/train-backgammon/results.json' with { type: 'json' };
import { inputs, SIZE, unpack } from '../src/net.ts';
import { startBoard } from '../src/backgammon.ts';

const file = (games: number) => new Uint8Array(readFileSync(new URL(`../nets/practice-${games}.bin`, import.meta.url)));
const said = results.seeds.find((s) => s.seed === results.shipped)!.wins as Record<string, number>;

test('the saved players have the size they should', () => { for (const g of [100, 10_000, 300_000]) assert.equal(file(g).length, SIZE * 2 + 8); });
test('both sides see the opening alike', () => {
  const see = (side: number) => { const at = new Int32Array(80), x = new Int32Array(80), n = inputs(startBoard(), 0, side, at, x); return [...at.slice(0, n)].map((a, i) => `${a}:${x[i]}`); };
  assert.deepEqual(see(0).filter((s) => !/^19[56]:/.test(s)), see(1).filter((s) => !/^19[56]:/.test(s)));
});
for (const [better, worse] of [[10_000, 100], [300_000, 10_000]] as const) test(`${better} games of practice beat ${worse} in at least 60% of 10,000 games`, () => {
  const share = match(unpack(file(better)), unpack(file(worse)), 10_000, 99);
  assert.ok(share >= 0.6, `${share}`);
  assert.ok(Math.abs(share - said[`${better} v ${worse}`]!) < 0.02, `${share} is not what results.json says`);
});
