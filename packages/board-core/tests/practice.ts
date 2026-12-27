import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { match } from '../../../tools/train-backgammon/train.ts';
import results from '../../../tools/train-backgammon/results.json' with { type: 'json' };
import { unpack } from '../src/net.ts';

export const file = (games: number) => new Uint8Array(readFileSync(new URL(`../nets/practice-${games}.bin`, import.meta.url)));

/** Two saved players meet. The better one must win its share, and as often as results.json says. */
export function beats(better: number, worse: number, least = 0.6, games = 10_000) {
  const said: Record<string, number> = { ...results.seeds.find((s) => s.seed === results.shipped)!.wins, ...results.master.wins, ...results.seer.wins };
  const share = match(unpack(file(better)), unpack(file(worse)), games, 99);
  assert.ok(share >= least, `${share}`);
  assert.ok(Math.abs(share - said[`${better} v ${worse}`]!) < 0.02, `${share} is not what results.json says`);
}
