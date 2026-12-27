import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { replay, wrongWith, type Demo } from '../core/demo.ts';
import { episodeOf, play } from '../core/episode.ts';
import { behind, draw } from '../core/layout.ts';
import { nextMove, planner } from '../core/planner.ts';
import { sideOf } from '../core/sides.ts';
import { checkingLayouts, LESSONS, mayTune, SPEC, TABLE_HASH, type Lesson } from '../core/spec.ts';
import { move } from '../core/step.ts';
import { count, succeeded } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';
import { headOn } from '../scripts/head-on.ts';
import { fresh, MANY, nextLesson, readKept, tally, WANTED } from '../room/record-set.ts';
import { checkSet } from '../../../tools/robot/check-human.ts';

const drive = (w: World, stream: number): World => { while (!succeeded(w) && !w[AT.tipped] && w[AT.step]! < 3000) { move(w, ...nextMove(w, stream)); count(w); } return w; };

for (const lesson of LESSONS) test(`the planner's bar, lesson ${lesson}: at least 90% of the checking layouts, and under 2% tipped`, { concurrency: true }, () => {
  const ends = checkingLayouts(lesson).map((layout) => drive(draw(lesson, layout).world, layout)), done = ends.filter(succeeded).length, tipped = ends.filter((w) => w[AT.tipped]).length;
  assert.ok(done >= 90, `${done} of 100`); assert.ok(tipped < 2, `${tipped} tipped`);
});

test('the coin: with the tumbler dead ahead the planner goes round each side between 40% and 60% of the time', () => {
  let left = 0, right = 0;
  for (let n = 0; n < 200; n++) {
    const { world: w, from, to, block } = headOn(n), path: [number, number][] = [[w[AT.finger]!, w[AT.finger + 1]!]];
    while (!succeeded(w) && !w[AT.tipped] && path.length < 60) { move(w, ...nextMove(w, n)); count(w); path.push([w[AT.finger]!, w[AT.finger + 1]!]); }
    const side = sideOf(path, from, to, block); if (side === 'left') left++; else if (side === 'right') right++;
  }
  assert.ok(left + right >= 190, `${left + right} of 200 passed it`); const share = left / (left + right); assert.ok(share >= 0.4 && share <= 0.6, `${(100 * share).toFixed(0)}% on the left`);
});

test('the planner as a rival is the same planner: it plans sixteen moves, and an episode repeats', () => {
  for (const lesson of LESSONS) {
    const e = episodeOf({ lesson, layout: 100003, method: 'planner' }), a = play(e, planner), b = play(e, planner);
    assert.deepEqual(a, b); assert.ok(a.moves <= SPEC.time.moves);
  }
});

const lines = readFileSync(new URL('../demos/planner.jsonl', import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Demo);
test('the planner\'s 300: 75 of each lesson, on teaching layouts, and every one replays to the move it says', () => {
  assert.equal(lines.length, 300);
  for (const lesson of LESSONS) assert.equal(lines.filter((d) => d.lesson === lesson).length, 75);
  for (const d of lines) { assert.equal(wrongWith(d), null); assert.ok(d.layout < 10000); assert.equal(d.by, 'planner'); }
  assert.equal(new Set(lines.map((d) => `${d.lesson}${d.layout}`)).size, 300);
});

test('a demonstration that was changed is refused, and says why', () => {
  const good = lines[3]!, bad = (change: Partial<Demo>) => wrongWith({ ...good, ...change });
  assert.match(bad({ spec: '00000000' })!, /other rules/); assert.match(bad({ layout: 200001 })!, /not one for teaching/); assert.match(bad({ moves: [] })!, /no moves/);
  assert.match(bad({ moves: good.moves.slice(0, -1) })!, /does not end/); assert.match(bad({ moves: [[0.12345, 0.5]] })!, /not a place/); assert.match(wrongWith(null)!, /not a demonstration/);
  assert.equal(replay({ ...good, moves: good.moves.slice(0, 5) }), null); assert.equal(good.spec, TABLE_HASH);
});

test('no teaching or tuning on the test layouts', () => {
  assert.equal(mayTune(199999), 199999);
  for (const layout of [200000, 200499, 200500, 999999, -1, 0.5]) assert.throws(() => mayTune(layout));
});

test('the hand-recorded set: the order of lessons, the tally, and what the browser kept', () => {
  const kept = fresh(), order: Lesson[] = [];
  for (let i = 0; i < 5; i++) { order.push(nextLesson(kept)); kept.warm++; }
  assert.deepEqual(order, ['A', 'B', 'C', 'D', 'D']);
  const of = (lesson: Lesson, i: number): Demo => ({ ...lines.filter((d) => d.lesson === lesson)[i % 75]!, by: 'human' });
  for (let i = 0; i < MANY; i++) kept.demos.push(of(nextLesson(kept), i));
  const t = tally(kept.demos); assert.deepEqual(t.of, WANTED); assert.equal(t.thali + t.spoon, 60); assert.ok(t.left > 10 && t.right > 10);
  kept.demos.splice(7, 1); assert.equal(nextLesson(kept), 'C', 'the one that is missing comes next');
  const back = readKept(JSON.stringify({ ...kept, demos: [...kept.demos, { ...lines[0], spec: 'old' }] })); assert.equal(back.dropped, 1); assert.equal(back.kept.demos.length, MANY - 1);
  for (const text of [null, '', '{', '[]', '{"v":2}', '{"v":1,"demos":4}']) assert.deepEqual(readKept(text), { kept: fresh(), dropped: 0 });
  const set = checkSet([...kept.demos, { v: 1 }]); assert.equal(set.good.length, MANY - 1); assert.equal(set.dropped.length, 1); assert.equal(set.lines.find((l) => l.check === 'Lesson C')!.good, false);
});

test('sides: left is left for somebody looking along the way, with y pointing down', () => {
  assert.equal(sideOf([[0, 0], [0.5, -0.1], [1, 0]], [0, 0], [1, 0], [0.5, 0]), 'left'); assert.equal(sideOf([[0, 0], [0.5, 0.1], [1, 0]], [0, 0], [1, 0], [0.5, 0]), 'right');
  assert.equal(sideOf([[0, 0], [0.3, 0]], [0, 0], [1, 0], [0.5, 0]), null);
  const { world } = draw('B', 7); assert.ok(behind({ x: world[AT.thali + 1]!, y: world[AT.thali + 2]! }, { x: 0.5, y: 0.5 }).every(Number.isFinite));
});
