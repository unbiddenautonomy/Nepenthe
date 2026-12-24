import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, type GameId } from '../src/games.ts';
import { fromLink, LinkError, toLink, type Saved } from '../src/link.ts';
import { rng } from '../src/rng.ts';

const some = (game: GameId, seed: number, length: number): Saved => {
  const t = open(game, seed), r = rng(seed, 'link'), moves: number[] = [];
  while (moves.length < length && !t.result()) { const l = t.legal(), m = l[r.below(l.length)]!; t.play(m); moves.push(m); }
  return { game, seed, level: seed % 4, you: ([0, 1, 'both'] as const)[seed % 3]!, moves };
};
test('a game comes back from its link exactly', () => {
  for (const game of ['chess', 'checkers', 'backgammon'] as const) for (let seed = 0; seed < 60; seed++) { const g = some(game, seed * 71_234_567, 10 + seed * 3); assert.deepEqual(fromLink(toLink(g)), g); }
});
test('rolls from real dice travel with the game', () => {
  const g: Saved = { game: 'backgammon', seed: 5, level: 2, you: 0, moves: [], rolls: [[0, 6, 1], [1, 3, 3]] }, t = open('backgammon', 5);
  t.setRoll!(0, 6, 1); t.setRoll!(1, 3, 3);
  for (let i = 0; i < 3; i++) { g.moves.push(t.legal()[0]!); t.play(t.legal()[0]!); }
  assert.deepEqual(fromLink(toLink(g)), g);
});
test('a chess game of 80 moves a side fits in a short link', () => {
  let longest = 0;
  for (let seed = 1; seed < 200; seed++) { const g = some('chess', seed, 160); if (g.moves.length === 160) longest = Math.max(longest, toLink(g).length); }
  assert.ok(longest > 100 && longest <= 430, String(longest));
});
test('a link that was cut, changed or made by another version is refused in words', () => {
  const link = toLink(some('chess', 4, 40));
  assert.throws(() => fromLink(link.slice(0, -4)), LinkError);
  assert.throws(() => fromLink('D' + link.slice(1)), /different version/);
  assert.throws(() => fromLink('hello there'), LinkError);
  assert.throws(() => fromLink(''), LinkError);
});
