/**
 * A demonstration: a layout and the fingertip's targets, ten a second, from the start to success. That is all it holds,
 * because the table plays the rest again exactly. The planner's and a person's are the same kind of file.
 */
import { start } from './layout.ts';
import { LESSONS, SPEC, TABLE_HASH, type Lesson } from './spec.ts';
import { move } from './step.ts';
import { apply, count, succeeded, type Change } from './task.ts';
import { AT, type World } from './world.ts';

export interface Demo {
  v: 1; spec: string; by: 'planner' | 'human'; lesson: Lesson; layout: number;
  /** What the planner's coins were seeded with. A person has none. */
  stream?: number;
  moves: [number, number][];
  /** Where the planner's hand was jogged: the first move of each jog, and how many. What it does next shows how to recover. */
  jogs?: [number, number][];
  /** A tumbler that was put down in the way while the demonstration ran, as a visitor may do. */
  drop?: Change;
  /** The move at which everything had stayed in place for long enough. It is the last one. */
  success_at: number;
}

/** A target as a demonstration writes it, to four places. Targets are rounded before they are used, so a file replays exactly. */
export const asWritten = (v: number): number => { const n = Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000; return n === 0 ? 0 : n; };

/** Plays a demonstration again. `onMove` sees the table before each move. Returns the move it succeeded at, or null when it does not. */
export function replay(demo: Pick<Demo, 'lesson' | 'layout' | 'moves' | 'drop'>, onMove?: (world: World, move: number) => void): number | null {
  const world = start(demo.lesson, demo.layout);
  for (let m = 0; m < demo.moves.length; m++) {
    if (demo.drop?.move === m) apply(world, demo.drop);
    onMove?.(world, m);
    const [x, y] = demo.moves[m]!;
    move(world, x, y); count(world);
    if (world[AT.tipped] === 1) return null;
    if (succeeded(world)) return m === demo.moves.length - 1 ? m + 1 : null;
  }
  return null;
}

/** What is wrong with something that says it is a demonstration, or null. */
export function wrongWith(raw: unknown): string | null {
  const d = raw as Partial<Demo> | null;
  if (!d || typeof d !== 'object' || d.v !== 1) return 'It is not a demonstration.';
  if (d.by !== 'planner' && d.by !== 'human') return 'It does not say who made it.';
  if (!d.lesson || !LESSONS.includes(d.lesson)) return 'It names no lesson.';
  if (!Number.isInteger(d.layout) || d.layout! < 0 || d.layout! >= SPEC.sets.teaching[1]) return 'Its layout is not one for teaching.';
  if (d.spec !== TABLE_HASH) return 'It was made on a table with other rules.';
  if (!Array.isArray(d.moves) || !d.moves.length || d.moves.length > SPEC.time.moves) return 'It has no moves, or too many.';
  if (!d.moves.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && asWritten(v) === v))) return 'One of its moves is not a place on the table.';
  if (d.drop && (d.by !== 'planner' || d.drop.body !== 'tumbler' || !d.drop.present || !Number.isInteger(d.drop.move) || d.drop.move < 1 || ![d.drop.x, d.drop.y].every((v) => v > 0 && v < 1))) return 'What was put down in it is not a tumbler on the table.';
  if (replay(d as Demo) !== d.success_at) return 'It does not end the way it says.';
  return null;
}
