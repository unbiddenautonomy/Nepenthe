/**
 * The planner's demonstrations, spread evenly over the four lessons, on teaching layouts 0 to 9,999, or from 80,000 up when
 * `--from` says so. The head-on layouts, a person's, and the ones that recipes are compared on lie in between. Only the ones that
 * succeed are kept. The planner is a function of the table and its stream alone, so the same command writes the same file.
 *
 *   npm run demos -w @nepenthe/robot-school                       # the 300 that are committed, demos/planner.jsonl
 *   npm run demos -w @nepenthe/robot-school -- --many 3200 --out /tmp/planner-3200.jsonl
 *   npm run demos -w @nepenthe/robot-school -- --many 800 --from 4000 --learner /tmp/flow.rsw --out /tmp/corrected.jsonl
 *
 * With a learner, the policy that was taught so far has a go first, and the planner takes its hand again and again.
 * `--lessons D` keeps to one lesson, or to some. With `--drops`, a tumbler is put down in the way at some move of every
 * demonstration on a table without one, as a visitor may do. With `--walls`, the planner also takes over a little before
 * the learner drives something against a wall, where nothing can get behind it any more.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { OPENING } from '../../packages/robot-school/core/episode.ts';
import { inTheWay, putDown } from '../../packages/robot-school/room/hand.ts';
import { shapeOf, wallGap } from '../../packages/robot-school/core/shapes.ts';
import { asWritten, type Demo } from '../../packages/robot-school/core/demo.ts';
import { start } from '../../packages/robot-school/core/layout.ts';
import { nextMove } from '../../packages/robot-school/core/planner.ts';
import { Policy, readWeights } from '../../packages/robot-school/core/policy.ts';
import { pcg, stream as random } from '../../packages/robot-school/core/rng.ts';
import { has, LESSONS, mayTune, SPEC, TABLE_HASH, type Lesson } from '../../packages/robot-school/core/spec.ts';
import { move } from '../../packages/robot-school/core/step.ts';
import { apply, count, pushed, succeeded, type Change } from '../../packages/robot-school/core/task.ts';
import { AT, present, snapshot, type World } from '../../packages/robot-school/core/world.ts';
import { flag, shared } from './pool.ts';

const FROM = Number(flag('from') ?? 0), TO = FROM < 10000 ? 10000 : SPEC.sets.teaching[1];
if (FROM >= 10000 && FROM < 80000) throw new Error('Layouts 10,000 to 79,999 are kept for other things.');
/** The jogs: how many moves apart on average, how many moves each lasts, and how far it carries the target at most. */
const JOG = { apart: Number(flag('jog') ?? 30), least: 2, most: 4, far: 0.1 } as const;
/**
 * One demonstration by the planner, or null when it fails. A planner that never slips never shows how to recover, and a
 * policy that copies it is lost the first time it slips. So its hand is jogged now and then, as in DART (Laskey and
 * others, 2017), and it carries on from wherever that leaves it.
 */
export function shown(lesson: Lesson, layout: number, stream: number): Demo | null {
  const world = start(lesson, mayTune(layout)), moves: [number, number][] = [], jogs: [number, number][] = [], next = random(pcg((stream ^ 0x10c5) >>> 0));
  let left = 0, dx = 0, dy = 0;
  while (!succeeded(world)) {
    if (moves.length >= SPEC.time.moves || world[AT.tipped] === 1) return null;
    if (left > 0) left--;
    else if (JOG.apart && next() < 1 / JOG.apart) {
      do { dx = 2 * next() - 1; dy = 2 * next() - 1; } while (dx * dx + dy * dy > 1);
      left = JOG.least + Math.floor(next() * (JOG.most - JOG.least + 1)); jogs.push([moves.length, left]); left--; dx *= JOG.far; dy *= JOG.far;
    } else dx = dy = 0;
    const [x, y] = nextMove(world, stream), to: [number, number] = [asWritten(x + dx), asWritten(y + dy)];
    moves.push(to); move(world, ...to); count(world);
  }
  return { v: 1, spec: TABLE_HASH, by: 'planner', lesson, layout, stream, moves, ...(jogs.length ? { jogs } : {}), success_at: moves.length };
}
/** How many moves the learner has a go for, and how many the planner then shows. After so many moves the planner finishes. */
const GO = { least: 4, most: 60 }, SHOWS = { least: 24, most: 60 }, LAST_GO = 150, CARRIES = Number(flag('carries') ?? OPENING.carries);
/** When a tumbler comes down, in moves. */
const DROPS = process.argv.includes('--drops') ? { least: 2, most: 80 } : null;
const WALLS = process.argv.includes('--walls'), stuck = (w: World): boolean => (['thali', 'spoon'] as const).some((b) => present(w, b) && wallGap(shapeOf(w, b)) < 0.004);
/** Where it comes down: where the room's own button puts it, or on the way of the thing that is being pushed, a little to one side. */
function dropOn(w: World, next: () => number): [number, number] {
  if (next() < 0.5) return inTheWay(w);
  const body = pushed(w), goal = body === 'spoon' ? AT.spoonGoal : AT.thaliGoal, x = w[AT[body] + 1]!, y = w[AT[body] + 2]!, along = 0.3 + 0.5 * next();
  return [x + (w[goal]! - x) * along + 0.12 * (next() - 0.5), y + (w[goal + 1]! - y) * along + 0.12 * (next() - 0.5)];
}
/**
 * One demonstration of putting right what the learner gets wrong. The learner plays, the planner takes over and shows
 * how to go on from there, and so on until everything is in place. This is DAgger (Ross and others, 2011) with the
 * teacher holding the hand, as in HG-DAgger (Kelly and others, 2019). The learner's own moves are written down as
 * jogs, so nothing learns from them. When the learner tips the tumbler, the planner takes over a few moves before.
 */
export function corrected(lesson: Lesson, layout: number, stream: number, learner: Policy): Demo | null {
  let world = start(lesson, mayTune(layout)); const moves: [number, number][] = [], jogs: [number, number][] = [], was: World[] = [snapshot(world)], next = random(pcg((stream ^ 0xda66e5) >>> 0)), between = (r: { least: number; most: number }) => r.least + Math.floor(next() * (r.most - r.least + 1));
  const dropAt = DROPS && !has(lesson, 'tumbler') ? between(DROPS) : 0; let drop: Change | null = null;
  const take = (x: number, y: number) => {
    const to: [number, number] = [asWritten(x), asWritten(y)]; moves.push(to); move(world, ...to); count(world);
    if (dropAt && moves.length === dropAt && !succeeded(world)) { const [tx, ty] = dropOn(world, next); drop = putDown(world, dropAt, { body: 'tumbler', x: tx, y: ty, cos: 1, sin: 0, dx: 0, dy: 0 }); if (drop) { apply(world, drop); was.at(-1)!.set(world.subarray(AT.tumbler, AT.tumbler + 8), AT.tumbler); } }
    was.push(snapshot(world));
  };
  const over = () => succeeded(world) || moves.length >= SPEC.time.moves || world[AT.tipped] === 1;
  // In every other demonstration the planner begins, so that its first moves are shown too.
  for (let planners = next() < 0.5; !over(); planners = false) {
    if (!planners && moves.length < LAST_GO) {
      const from = moves.length, until = from + between(GO);
      while (!over() && moves.length < until && !(WALLS && stuck(world))) {
        const { moves: plan } = learner.plan(was[Math.max(0, moves.length - 1)]!, world, { seed: stream, move: moves.length, steps: 4, candidates: 1 });
        for (let k = 0; k < CARRIES && !over() && moves.length < until && !(WALLS && stuck(world)); k++) { take(plan[2 * k]!, plan[2 * k + 1]!); if (moves.length === dropAt) break; }
      }
      if (world[AT.tipped] === 1 || (WALLS && stuck(world))) { const back = Math.max(from, drop ? dropAt : 0, moves.length - between(world[AT.tipped] === 1 ? { least: 3, most: 12 } : { least: 8, most: 30 })); moves.length = back; was.length = back + 1; world = snapshot(was[back]!); }
      if (moves.length > from) jogs.push([from, moves.length - from]);
    }
    for (let left = moves.length < LAST_GO ? between(SHOWS) : Infinity; left > 0 && !over(); left--) take(...nextMove(world, stream));
  }
  return succeeded(world) ? { v: 1, spec: TABLE_HASH, by: 'planner', lesson, layout, stream, moves, ...(jogs.length ? { jogs } : {}), ...(drop ? { drop } : {}), success_at: moves.length } : null;
}
const taught = flag('learner'), learner = taught ? new Policy(readWeights(readFileSync(taught)), 1) : null;
/** The first `many` that succeed on every fourth layout, and how many were tried. */
function lessonOf({ lesson, many }: { lesson: Lesson; many: number }): { demos: Demo[]; tried: number } {
  const demos: Demo[] = []; let tried = 0;
  for (let layout = FROM + LESSONS.indexOf(lesson); layout < TO && demos.length < many; layout += LESSONS.length) { tried++; const demo = learner ? corrected(lesson, layout, layout, learner) : shown(lesson, layout, layout); if (demo) demos.push(demo); }
  return { demos, tried };
}

if (import.meta.main || !isMainThread) {
  const many = Number(flag('many') ?? 300), out = flag('out') ?? fileURLToPath(new URL('../../packages/robot-school/demos/planner.jsonl', import.meta.url));
  const only = LESSONS.filter((l) => (flag('lessons') ?? LESSONS.join('')).includes(l)), each = await shared(fileURLToPath(import.meta.url), only.map((lesson, i) => ({ lesson, many: Math.floor((many + only.length - 1 - i) / only.length) })), lessonOf);
  // One of each lesson in turn, so that the first part of the file is a balanced set too.
  const lines = Array.from({ length: Math.ceil(many / only.length) }, (_, i) => each.flatMap(({ demos }) => demos[i] ?? [])).flat();
  writeFileSync(out, lines.map((d) => `${JSON.stringify(d)}\n`).join(''));
  console.log(`${lines.length} demonstrations, ${lines.reduce((sum, d) => sum + d.moves.length, 0)} moves. Tried ${only.map((l, i) => `${l} ${each[i]!.tried}`).join(', ')}.`);
}
