import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Backgammon, left } from '../src/backgammon.ts';
import { rng } from '../src/rng.ts';

const GAMES = 10_000;
test(`${GAMES} random games of backgammon stay legal and finish, and taking every play back returns the start`, () => {
  const start = new Backgammon(0).board.join();
  for (let seed = 0; seed < GAMES; seed++) {
    const g = new Backgammon(seed), r = rng(seed, 'random-game');
    while (!g.result()) {
      const n = g.legal().length;
      assert.ok(n > 0);
      g.play(r.below(n));
      const b = g.board;
      if (b.some((v) => v < 0) || left(b, 0) > 15 || left(b, 1) > 15) assert.fail('checkers went missing');
      for (let i = 0; i < 24; i++) if (b[i] && b[25 + 23 - i]) assert.fail('both sides stand on one point');
      if (g.ply > 5000) assert.fail('the game did not end');
    }
    while (g.ply) g.undo();
    assert.equal(g.board.join(), start);
  }
});
