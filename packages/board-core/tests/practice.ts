import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { match } from '../../../tools/train-backgammon/train.ts';
import results from '../../../tools/train-backgammon/results.json' with { type: 'json' };
import { unpack } from '../src/net.ts';

export const file = (games: number) => new Uint8Array(readFileSync(new URL(`../nets/practice-${games}.bin`, import.meta.url)));

/** Two saved players meet 10,000 times. The better one must win 60%, and as often as results.json says. */
export function beats(better: number, worse: number) {
  const said = results.seeds.find((s) => s.seed === results.shipped)!.wins as Record<string, number>;
  const share = match(unpack(file(better)), unpack(file(worse)), 10_000, 99);
  assert.ok(share >= 0.6, `${share}`);
  assert.ok(Math.abs(share - said[`${better} v ${worse}`]!) < 0.02, `${share} is not what results.json says`);
}
