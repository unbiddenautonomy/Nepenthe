import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Backgammon, BAR, left, Plays, startBoard, type Board, type Hop } from '../src/backgammon.ts';
import { rng } from '../src/rng.ts';

/** A board from two lists of `point: checkers`, each counted from its own side. */
const board = (light: Record<number, number>, dark: Record<number, number>) => {
  const b = new Int8Array(50) as Board;
  for (const [p, n] of Object.entries(light)) b[+p - 1] = n;
  for (const [p, n] of Object.entries(dark)) b[25 + +p - 1] = n;
  return b;
};
const listed = (b: Board, x: number, y: number) => { const p = new Plays(); p.list(b, 0, x, y); return Array.from({ length: p.n }, (_, i) => p.get(i)); };

test('the opening roll has the known number of plays', () => {
  // Counted by hand from the starting position for 6-5: 24/13, 24/18 13/8, 13/7 13/8, 24/18 24/19 is blocked, and so on.
  assert.deepEqual([listed(startBoard(), 6, 5).length, listed(startBoard(), 2, 1).length, listed(startBoard(), 5, 5).length], [7, 15, 4]);
});
test('a checker on the bar must come in first', () => {
  for (const p of listed(board({ 25: 1, 13: 5, 6: 9 }, { 6: 5, 13: 10 }), 3, 1)) assert.equal(p.hops[0]!.from, BAR);
  const shut = board({ 25: 1, 6: 14 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 5 });
  assert.deepEqual(listed(shut, 6, 3).map((p) => p.hops), [[]]);
});
test('when only one die can be played it must be the larger', () => {
  // One light checker on 13. A 6 or a 2 can be played, but not one after the other.
  const b = board({ 13: 1, 1: 14 }, { 20: 2, 12: 13 });
  const only = listed(b, 6, 2);
  assert.ok(only.every((p) => p.hops.length === 1 && p.hops[0]!.die === 6), JSON.stringify(only.map((p) => p.hops)));
});
test('both dice must be played when some order allows it', () => {
  for (const p of listed(startBoard(), 6, 4)) assert.equal(p.hops.length, 2);
});
test('a die that is too big takes the farthest checker, and only when all are home', () => {
  assert.deepEqual(listed(board({ 3: 2 }, { 6: 15 }), 6, 5).map((p) => left(p.board, 0)), [0]);
  assert.ok(listed(board({ 7: 1, 3: 2 }, { 6: 15 }), 6, 5).every((p) => left(p.board, 0) >= 2));
});
test('the higher opening die starts, and a tie is rolled again', () => {
  for (let seed = 0; seed < 300; seed++) { const g = new Backgammon(seed), [a, b] = g.rollAt(0); assert.notEqual(a, b); assert.equal(g.side, a > b ? 0 : 1); }
});
test('dice are fair: every face and every pair turns up as often as it should', () => {
  const faces = Array(6).fill(0), games = 4000, each = 50;
  let doubles = 0;
  for (let s = 0; s < games; s++) { const g = new Backgammon(s); for (let t = 1; t <= each; t++) { const [a, b] = g.rollAt(t); faces[a - 1]++; faces[b - 1]++; if (a === b) doubles++; } }
  const n = games * each;
  // Chi-square with 5 degrees of freedom passes 20.5 once in a thousand tries.
  assert.ok(faces.reduce((sum, f) => sum + (f - n / 3) ** 2 / (n / 3), 0) < 20.5, faces.join());
  assert.ok(Math.abs(doubles / n - 1 / 6) < 0.003);
});
test('playing hop by hop reaches exactly the listed plays', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const g = new Backgammon(seed), r = rng(seed, 'test');
    while (!g.result() && g.ply < 60) {
      const ends = new Set<number>(), walk = (done: Hop[]) => { const { open } = g.partway(done); if (!open.length) ends.add(g.find(done)); else for (const h of open) walk([...done, h]); };
      if (g.roll[0] !== g.roll[1]) { walk([]); assert.deepEqual([...ends].sort((a, b) => a - b), g.legal()); }
      else { const done: Hop[] = []; for (let o = g.partway(done).open; o.length; o = g.partway(done).open) done.push(o[r.below(o.length)]!); assert.ok(g.find(done) >= 0); }
      g.play(r.below(g.legal().length));
    }
  }
});
test('a gammon and a backgammon are named', () => {
  const g = new Backgammon(1);
  g.board = board({}, { 6: 15 }); assert.match(g.result()!.reason, /^a gammon/);
  g.board = board({}, { 6: 14, 25: 1 }); assert.match(g.result()!.reason, /^a backgammon/);
  g.board = board({ 1: 1 }, {}); assert.deepEqual(g.result(), { winner: 1, reason: 'every checker is off' });
});
