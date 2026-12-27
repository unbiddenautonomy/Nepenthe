import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startBoard } from '../src/backgammon.ts';
import results from '../../../tools/train-backgammon/results.json' with { type: 'json' };
import { inputs, SIZE, unpack } from '../src/net.ts';
import { beats, file } from './practice.ts';

test('the saved players have the size they should', () => { for (const g of [100, 10_000, 300_000]) assert.equal(file(g).length, SIZE * 2 + 8); for (const [g, r, eyes] of [[2_000_000, results.master, false], [5_000_000, results.seer, true]] as const) { const net = unpack(file(g)); assert.equal(net.out.length, r.units + 1); assert.equal(net.eyes, eyes); } });
test('both sides see the opening alike', () => {
  const see = (side: number) => { const at = new Int32Array(80), x = new Int32Array(80), n = inputs(startBoard(), 0, side, at, x); return [...at.slice(0, n)].map((a, i) => `${a}:${x[i]}`); };
  assert.deepEqual(see(0).filter((s) => !/^19[56]:/.test(s)), see(1).filter((s) => !/^19[56]:/.test(s)));
});
test('10,000 games of practice beat 100', () => beats(10_000, 100));
