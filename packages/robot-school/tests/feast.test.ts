import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FEASTS, isSmall, limitOf, PROBLEMS, RIDDLE_NAMES, sideOf, spareOf, startOf } from '../core/feast/game.ts';
import { drawAnywhere, seats } from '../core/feast/layout.ts';
import { match } from '../core/feast/match.ts';
import { BEFORE, look, MIRRORED, observe, PAIRS, SEEN } from '../core/feast/observe.ts';
import { order } from '../core/feast/order.ts';
import { drive, nextMove } from '../core/feast/planner.ts';
import { drawPuzzle, PUZZLE_NAMES } from '../core/feast/puzzles.ts';
import { episodeOf, play } from '../core/feast/run.ts';
import { edgeGap, fingertip, gap, others, shape, thing, wallGap } from '../core/feast/shapes.ts';
import { KINDS, type Kind } from '../core/feast/spec.ts';
import { move } from '../core/feast/step.ts';
import { count, inPlace, succeeded } from '../core/feast/task.ts';
import { HEAD, here, kindOf, lay, outlineAt, PART, snapshot, thingAt, wallAt, type Table } from '../core/feast/world.ts';
import { stream } from '../core/rng.ts';
import { feastJson } from '../scripts/spec-json.ts';

const all = (w: Table) => Array.from({ length: w[HEAD.things]! }, (_, i) => i).filter((i) => here(w, i));
/** The same table with its x running the other way, and then turned by so many quarters. */
function turned(w: Table, quarters: number, flip: boolean): Table {
  const t = snapshot(w), side = w[HEAD.side]!, point = (at: number) => { let x = flip ? side - t[at]! : t[at]!, y = t[at + 1]!; for (let q = 0; q < quarters; q++) [x, y] = [side - y, x]; t[at] = x; t[at + 1] = y; }, way = (at: number) => { let x = flip ? -t[at]! : t[at]!, y = t[at + 1]!; for (let q = 0; q < quarters; q++) [x, y] = [-y, x]; t[at] = x; t[at + 1] = y; };
  point(HEAD.finger); point(HEAD.target); way(HEAD.speed);
  for (let i = 0; i < t[HEAD.things]!; i++) { const at = thingAt(i); if (!here(t, i)) continue; point(at + PART.x); if (kindOf(t, i) === 'spoon') way(at + PART.cos); way(at + PART.vx); if (flip) t[at + PART.spin] = -t[at + PART.spin]!; }
  for (let j = 0; j < t[HEAD.outlines]!; j++) { const o = outlineAt(t, j); point(o + 1); if (KINDS[t[o]! - 1] === 'spoon') way(o + 3); }
  for (let k = 0; k < t[HEAD.walls]!; k++) { const at = wallAt(t, k); point(at); point(at + 2); }
  return t;
}

test('what Python knows about the big tables is what the room does', () => { assert.equal(readFileSync(new URL('../train/feast.json', import.meta.url), 'utf8'), feastJson()); });

test('every problem begins with room between its things, and with outlines that things fit into side by side', () => {
  for (const problem of PROBLEMS) for (let n = 0; n < 40; n++) {
    const w = startOf(problem, 100000 + n), side = w[HEAD.side]!; assert.equal(side, sideOf(problem)); assert.equal(here(w, spareOf(w)), isSmall(w) && (problem === 'B' || problem === 'D'));
    for (const i of all(w)) { const p = thing(w, i); assert.ok(edgeGap(side, p) > 0.02 && wallGap(w, p) > 0.02 && gap(p, fingertip(w)) > 0.01); for (const o of others(w, i)) assert.ok(gap(p, o) > 0.02); }
    const outlines = Array.from({ length: w[HEAD.outlines]! }, (_, j) => { const o = outlineAt(w, j); return shape(KINDS[w[o]! - 1]!, w[o + 1]!, w[o + 2]!, w[o + 3]!, w[o + 4]!); });
    outlines.forEach((p, j) => { assert.ok(edgeGap(side, p) > 0.02 && wallGap(w, p) > 0.02, problem); outlines.slice(j + 1).forEach((o) => assert.ok(gap(p, o) > 0.005, problem)); });
    if (!isSmall(w)) assert.equal(inPlace(w), 0); assert.deepEqual(startOf(problem, 100000 + n), w);
  }
  for (const { side, people } of Object.values(FEASTS)) assert.equal(new Set(seats(side, people).map((s) => s.slice(0, 2).join())).size, people);
});

test('things are shared out over the outlines in the cheapest way there is', () => {
  const next = stream(5);
  for (let n = 0; n < 200; n++) {
    const many = 1 + Math.floor(5 * next()), places = 1 + Math.floor(5 * next()), at = () => ({ kind: 'katori' as Kind, x: 2 * next(), y: 2 * next() }), things = Array.from({ length: many }, at), outlines = Array.from({ length: places }, at), w = lay({ side: 2, finger: [0, 0], things, outlines }), belongs = match(w);
    const cost = (i: number, j: number) => Math.sqrt(Math.hypot(things[i]!.x - outlines[j]!.x, things[i]!.y - outlines[j]!.y)), given = [...belongs].flatMap((j, i) => (j < 0 ? [] : [[i, j] as const]));
    assert.equal(given.length, Math.min(many, places)); assert.equal(new Set(given.map(([, j]) => j)).size, given.length);
    // Every other way, one thing after the other.
    const least = (i: number, used: number, left: number): number => (left === 0 ? 0 : i === many ? Infinity : Math.min(many - i > left ? least(i + 1, used, left) : Infinity, ...outlines.map((_, j) => (used & (1 << j) ? Infinity : cost(i, j) + least(i + 1, used | (1 << j), left - 1)))));
    assert.ok(Math.abs(given.reduce((sum, [i, j]) => sum + cost(i, j), 0) - least(0, 0, Math.min(many, places))) < 1e-9);
  }
});

test('the policy sees a turned table as the same one, and a mirrored one as its mirror image', () => {
  for (let n = 0; n < 60; n++) {
    const w = n % 3 === 0 ? drawPuzzle(PUZZLE_NAMES[n % 6]!, n) : drawAnywhere(1.4, KINDS, n, n % 3 === 1) ?? drawPuzzle('gate', n); if (n % 2) for (let m = 0; m < 12; m++) move(w, ...nextMove(w, n));
    const before = snapshot(w); move(w, ...nextMove(w, n)); const seen = new Float32Array(SEEN), again = new Float32Array(SEEN); observe(before, w, seen); assert.ok(seen.every((v) => Math.abs(v) < 12)); assert.equal(seen.subarray(BEFORE).some((v) => v !== 0), w[HEAD.walls]! > 0);
    for (const [quarters, flip] of [[1, false], [2, false], [3, false], [0, true], [1, true]] as const) {
      observe(turned(before, quarters, flip), turned(w, quarters, flip), again); if (flip) for (const i of [...PAIRS.map((p) => p + 1), ...MIRRORED]) again[i] = -again[i]!;
      const off = seen.findIndex((v, i) => Math.abs(v - again[i]!) > 2e-4); assert.equal(off, -1, `table ${n}, turned ${quarters}${flip ? ' and mirrored' : ''}: number ${off}`);
    }
  }
});

test('on a shelf the back is filled first, and a tumbler in the door goes before what is behind it', () => {
  for (let n = 0; n < 12; n++) {
    const shelf = drawPuzzle('shelf', n), first = order(shelf), goes = all(shelf).filter((i) => !first.waits[i]); assert.equal(goes.length, 1); assert.equal(first.belongs[goes[0]!], 0, 'the first outline is the one at the back');
    const glass = drawPuzzle('glass', n), { waits } = order(glass); assert.deepEqual([...waits], [0, 1, 1]); assert.equal(look(glass).ready.reduce((a, b) => a + b, 0), 1);
  }
});

test('the planner solves the puzzles and lays a table for two, and plays the same episode again', () => {
  let solved = 0, many = 0;
  for (const problem of [...RIDDLE_NAMES.filter((r) => r !== 'M'), 'E'] as const) for (const layout of [100001, 100002]) {
    const o = play(episodeOf({ problem, layout, method: 'planner' }), drive); many++; if (o.success) solved++; assert.ok(o.moves <= limitOf(startOf(problem, layout)));
    if (problem === 'K') assert.deepEqual(play(episodeOf({ problem, layout, method: 'planner' }), drive), o);
  }
  // On sixty layouts of each it solves them all, but for one gate.
  assert.ok(solved >= many - 1, `${solved} of ${many}`);
});

test('a table that is done stays done, and a tumbler that fell does not keep the rest from ending', () => {
  const at = (kind: Kind, x: number, y: number) => ({ kind, x, y }), w = lay({ side: 1.4, limit: 500, finger: [0.2, 0.2], things: [at('thali', 0.7, 0.7), at('tumbler', 1.2, 0.3)], outlines: [at('thali', 0.7, 0.7), at('tumbler', 1.2, 0.3)] });
  for (let m = 0; m < 6; m++) { move(w, 0.2, 0.2); count(w); } assert.ok(succeeded(w));
  w[thingAt(1) + PART.tipped] = 1; count(w); assert.ok(!succeeded(w)); assert.ok(w[HEAD.held]! >= 5);
});
