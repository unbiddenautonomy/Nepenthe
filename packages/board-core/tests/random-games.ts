import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from '../src/chess.ts';
import type { Checkers } from '../src/checkers.ts';
import type { Piece, Position } from '../src/game.ts';
import { rng } from '../src/rng.ts';

const GAMES = 10_000;
const look = (p: Position) => Array.from({ length: 64 }, (_, i) => p.at(i));
/** Plays the listed changes on a plain copy, the way the page does. */
function apply(board: (Piece | null)[], p: Position, m: number) {
  for (const c of p.changes(m)) {
    if (c.do === 'move') { assert.equal(board[c.to], null); board[c.to] = board[c.from]!; board[c.from] = null; }
    else if (c.do === 'take') { assert.ok(board[c.at]); board[c.at] = null; }
    else board[c.at] = { ...board[c.at]!, kind: c.kind };
  }
}
export const randomGames = (name: 'chess' | 'checkers', make: () => Chess | Checkers) => test(`${GAMES} random games of ${name} stay legal, and taking every move back returns the start`, () => {
  const start = make().key(), ends = new Map<string, number>();
  for (let seed = 0; seed < GAMES; seed++) {
    const p = make(), r = rng(seed, 'random-game'), keys: string[] = [], [a, b] = [p.hashA, p.hashB], careful = seed % 50 === 0;
    let end = null;
    while (p.ply < 400) {
      const moves = p.legal();
      if (!moves.length || (p.ply % 8 === 0 && (end = p.result()))) break;
      const m = moves[r.below(moves.length)]!;
      if (careful) {
        const seen = look(p), side = p.side;
        keys.push(p.key());
        apply(seen, p, m);
        p.play(m);
        assert.deepEqual(look(p), seen);
        if (name === 'chess') { const again = new Chess((p as Chess).fen()); assert.equal(again.hashA, p.hashA); assert.equal(again.hashB, p.hashB); assert.deepEqual(again.legal(), p.legal()); }
        assert.notEqual(p.side, side);
      } else p.play(m);
    }
    end ??= p.result();
    if (end) ends.set(end.reason, (ends.get(end.reason) ?? 0) + 1);
    while (p.ply) { p.undo(); if (careful) assert.equal(p.key(), keys[p.ply]); }
    assert.equal(p.key(), start); assert.equal(p.hashA, a); assert.equal(p.hashB, b);
  }
  assert.ok(ends.size >= 2, [...ends].join());
});
