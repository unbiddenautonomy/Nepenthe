import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromLink, open, type GameId } from '@nepenthe/board-core';
import { STORED } from '../src/stored.ts';

test('the games in the lift window open and have an ending', () => {
  for (const [game, link] of Object.entries(STORED) as [GameId, string][]) {
    const g = fromLink(link), t = open(game, g.seed);
    assert.equal(g.game, game);
    for (const m of g.moves) t.play(m);
    assert.ok(t.result() && t.result()!.winner !== null, game);
  }
});
