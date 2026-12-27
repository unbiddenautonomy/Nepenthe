import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Backgammon, Plays } from '../src/backgammon.ts';
import { PER_SIDE, see, SEEN } from '../src/eyes.ts';
import { judge, rank, unpack } from '../src/net.ts';
import { file } from './practice.ts';

/** A board from places and counts: the side to move, then the other side, each by its own places. */
const board = (mine: Record<number, number>, theirs: Record<number, number>) => { const b = new Int8Array(50); for (const [p, n] of Object.entries(mine)) b[+p] = n; for (const [p, n] of Object.entries(theirs)) b[25 + +p] = n; return b; };
const seen = (b: Int8Array) => { const out = new Int32Array(SEEN); see(b, 0, 0, out); return out; };
/** One runner on place 23 and a lone checker so many pips in front of it. */
const shots = (away: number, walls: Record<number, number> = {}) => seen(board({ 23: 1, 0: 14 }, { [away]: 1, ...walls }))[0];

test('it counts the rolls that hit, as every backgammon book does', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => shots(n)), [11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3]);
  // With the points one and five away blocked, 5 and 1 no longer hits. With all five blocked, only a six does.
  assert.equal(shots(6, { 1: 2, 5: 2 }), 15);
  assert.equal(shots(6, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 }), 11);
});
test('nobody gets past six points in a row, and an empty board holds nobody', () => {
  const wall = { 0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 12: 3 }, held = seen(board(wall, { 24: 1, 0: 14 }));
  assert.deepEqual([held[3], held[4], held[12], held[15]], [0, 0, 30, 36]);
  const free = seen(board({ 23: 2, 12: 13 }, { 23: 2, 12: 13 }));
  assert.ok(free[3]! > 20 && free[12] === 0);
});
test('it says when the sides have passed each other', () => {
  const race = seen(board({ 5: 15 }, { 5: 15 }));
  assert.equal(race[2 * PER_SIDE], 30);
  assert.equal(race[0], 0);
});
test('the short way to judge a play gives the same number as the long way', () => {
  const plays = new Plays();
  for (const games of [300_000, 5_000_000]) {
    const net = unpack(file(games)), p = new Backgammon(4);
    while (!p.result() && p.ply < 60) {
      const list = rank(net, p.board, p.side, ...p.roll);
      plays.list(p.board, p.side, ...p.roll);
      const long = Array.from({ length: plays.n }, (_, i) => judge(net, plays.boards, i * 50, p.side ^ 1));
      for (let i = 1; i < list.length; i++) if (list[i - 1]!.chance < 1) assert.ok(long[list[i - 1]!.play]! <= long[list[i]!.play]!);
      p.play(list[0]!.play);
    }
  }
});
