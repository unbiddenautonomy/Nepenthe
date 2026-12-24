import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chess } from '../src/chess.ts';
import { perft } from './perft.ts';

// Published counts: https://www.chessprogramming.org/Perft_Results
const known: [string, number[]][] = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281, 4865609]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890, 3894594]],
];
for (const [fen, counts] of known) test(`move counts match the published ones: ${fen}`, () => {
  counts.forEach((n, i) => assert.equal(perft(new Chess(fen), i + 1), n));
});

const say = (fen: string, move: string) => { const p = new Chess(fen), m = p.legal().find((x) => p.notation(x) === move); assert.ok(m !== undefined, `${move} is not legal`); return { p, m, words: p.words(m) }; };
test('moves are written as players write them', () => {
  assert.equal(say('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'O-O-O').words, 'light castles queen side');
  assert.equal(say('3rk3/2P5/8/8/8/8/8/4K3 w - - 0 1', 'cxd8=N').words, 'light pawn takes rook on d8 and becomes a knight');
  say('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'Rh8+'); say('R6R/8/8/4k3/8/8/8/4K3 w - - 0 1', 'Rad8'); say('R7/8/8/8/R7/7k/8/4K3 w - - 0 1', 'R8a5');
  assert.equal(say('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#').words, 'light rook from d1 to d8, checkmate');
});
const ends = (fen: string) => new Chess(fen).result()?.reason ?? null;
test('every draw is declared by the game itself', () => {
  assert.equal(ends('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), 'stalemate');
  assert.match(ends('8/8/4k3/8/8/3NK3/8/8 w - - 0 1')!, /too few/); assert.match(ends('8/8/4kb2/8/8/2B1K3/8/8 w - - 0 1')!, /too few/);
  assert.equal(ends('8/8/4k1b1/8/8/2B1K3/8/8 w - - 0 1'), null); assert.equal(ends('8/8/4k3/8/8/3PK3/8/8 w - - 0 1'), null);
  assert.match(ends('8/8/4k3/8/8/3RK3/8/8 w - - 100 90')!, /fifty/);
  assert.equal(ends('7k/6Q1/6K1/8/8/8/8/8 b - - 100 90'), 'checkmate');
  const p = new Chess();
  for (const m of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) { p.play(p.legal().find((x) => p.notation(x) === m)!); assert.equal(p.result(), null); }
  p.play(p.legal().find((x) => p.notation(x) === 'Ng8')!);
  assert.match(p.result()!.reason, /three times/);
});
test('en passant counts as part of a position only when it can be played', () => {
  // The pawn on e5 is pinned to its king, so d6 is not a move.
  const p = new Chess('4r1k1/3p4/8/4P3/8/8/8/4K3 b - - 0 1');
  p.play(p.legal().find((x) => p.notation(x) === 'd5')!);
  assert.ok(p.fen().includes(' - 0 '), p.fen()); // on the file the pawn may still take? No: leaving e opens the check.
});
