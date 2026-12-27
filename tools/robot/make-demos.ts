/**
 * The planner's demonstrations, spread evenly over the four lessons, on teaching layouts 0 to 9,999. Only the ones that
 * succeed are kept. The planner is a function of the table and its stream alone, so the same command writes the same file.
 *
 *   npm run demos -w @nepenthe/robot-school                       # the 300 that are committed, demos/planner.jsonl
 *   npm run demos -w @nepenthe/robot-school -- --many 3200 --out /tmp/planner-3200.jsonl
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { asWritten, type Demo } from '../../packages/robot-school/core/demo.ts';
import { start } from '../../packages/robot-school/core/layout.ts';
import { nextMove } from '../../packages/robot-school/core/planner.ts';
import { LESSONS, mayTune, SPEC, TABLE_HASH, type Lesson } from '../../packages/robot-school/core/spec.ts';
import { move } from '../../packages/robot-school/core/step.ts';
import { count, succeeded } from '../../packages/robot-school/core/task.ts';
import { AT } from '../../packages/robot-school/core/world.ts';
import { flag, shared } from './pool.ts';

const FROM = 0, TO = 10000;
/** One demonstration by the planner, or null when it fails. */
export function shown(lesson: Lesson, layout: number, stream: number): Demo | null {
  const world = start(lesson, mayTune(layout)), moves: [number, number][] = [];
  while (!succeeded(world)) {
    if (moves.length >= SPEC.time.moves || world[AT.tipped] === 1) return null;
    const [x, y] = nextMove(world, stream), to: [number, number] = [asWritten(x), asWritten(y)];
    moves.push(to); move(world, ...to); count(world);
  }
  return { v: 1, spec: TABLE_HASH, by: 'planner', lesson, layout, stream, moves, success_at: moves.length };
}
/** The first `many` that succeed on every fourth layout, and how many were tried. */
function lessonOf({ lesson, many }: { lesson: Lesson; many: number }): { demos: Demo[]; tried: number } {
  const demos: Demo[] = []; let tried = 0;
  for (let layout = FROM + LESSONS.indexOf(lesson); layout < TO && demos.length < many; layout += LESSONS.length) { tried++; const demo = shown(lesson, layout, layout); if (demo) demos.push(demo); }
  return { demos, tried };
}

const many = Number(flag('many') ?? 300), out = flag('out') ?? fileURLToPath(new URL('../../packages/robot-school/demos/planner.jsonl', import.meta.url));
const each = await shared(fileURLToPath(import.meta.url), LESSONS.map((lesson, i) => ({ lesson, many: Math.floor((many + LESSONS.length - 1 - i) / LESSONS.length) })), lessonOf);
// One of each lesson in turn, so that the first part of the file is a balanced set too.
const lines = Array.from({ length: Math.ceil(many / LESSONS.length) }, (_, i) => each.flatMap(({ demos }) => demos[i] ?? [])).flat();
writeFileSync(out, lines.map((d) => `${JSON.stringify(d)}\n`).join(''));
console.log(`${lines.length} demonstrations, ${lines.reduce((sum, d) => sum + d.moves.length, 0)} moves. Tried ${LESSONS.map((l, i) => `${l} ${each[i]!.tried}`).join(', ')}.`);
