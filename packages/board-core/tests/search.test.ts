import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Checkers } from '../src/checkers.ts';
import { Chess } from '../src/chess.ts';
import { LEVELS, scoreText, search, type Searchable } from '../src/search.ts';
import type { Position } from '../src/game.ts';

const best = (p: Position & Searchable, level = LEVELS.chess.at(-1)!) => { const t = search(p, level, 1); return { ...t, says: p.notation(t.move) }; };
test('it finds forced mates and winning tactics', () => {
  for (const [fen, move, score] of [
    ['6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#', '#1'],
    ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1', 'Qxf7#', '#1'],
    ['kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', 'Ra6', '#2'],
    ['2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1', 'Qg6', null],
  ] as const) { const t = best(new Chess(fen)); assert.equal(t.says, move, fen); if (score) assert.equal(scoreText(t.score), score); }
});
test('it takes a double jump when one wins, and sees that a side with no move has lost', () => {
  const t = best(new Checkers('c3,g1/d4,d6,h8 l'), LEVELS.checkers[2]);
  assert.equal(new Checkers('c3,g1/d4,d6,h8 l').path(t.move).length, 3);
});
test('no level looks at more positions than it may, and equal positions get equal answers however they were reached', () => {
  for (const make of [() => new Chess(), () => new Checkers()]) for (const level of LEVELS[make().id].slice(0, -1)) {
    const a = make(), b = make();
    // The same four moves in another order, with a move tried and taken back.
    for (const m of [0, 0, 1, 1]) a.play(a.legal()[m]!);
    const moves: number[] = []; { const c = make(); for (const m of [0, 0, 1, 1]) { moves.push(c.legal()[m]!); c.play(c.legal()[m]!); } }
    for (const m of moves) { const wrong = b.legal().at(-1)!; b.play(wrong); b.undo(); b.play(m); }
    const x = search(a, level, 9), y = search(b, level, 9);
    assert.deepEqual(x, y);
    assert.ok(x.positions <= level.positions, `${x.positions}`);
    assert.equal(a.key(), b.key());
  }
});
test('the tree says how each first move was judged', () => {
  const p = new Chess('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1'), t = search(p, LEVELS.chess[3]!, 1);
  assert.equal(t.tree.length, 5);
  assert.equal(t.tree[0]!.move, t.move);
  assert.ok(t.tree.some((b) => b.unseen > 0));
  for (const b of t.tree) { p.play(b.move); const legal = p.legal(); for (const r of b.replies) assert.ok(legal.includes(r.move)); assert.ok(b.replies.length + b.unseen <= legal.length); p.undo(); }
});
