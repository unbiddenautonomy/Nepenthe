/**
 * A big table as one array of numbers: a heading, then every thing, then every outline, then every fixed wall. It holds
 * what never changes too, so a copy of the array is the whole table.
 */
import { fingerprint } from '../rng.ts';
import { KINDS, type Kind } from './spec.ts';

export type Table = Float64Array;
export const HEAD = { step: 0, held: 1, finger: 2, speed: 4, target: 6, side: 8, things: 9, outlines: 10, walls: 11,
  /** The most moves that an episode here may take. Under zero on the small table, where a tumbler that tips ends it too. */
  limit: 12,
  /** The largest push that a tumbler took in the last step. */
  push: 13, size: 14 } as const;
/** One thing. Its kind counts from 1, and is under zero while it is off the table. The bowl of a spoon is at the end that its cosine and sine point to. */
export const PART = { kind: 0, x: 1, y: 2, cos: 3, sin: 4, vx: 5, vy: 6, spin: 7, tipped: 8, size: 9 } as const;
/** An outline: the kind that belongs there, its place and direction, and how far away that was when the episode began. */
export const OUTLINE = 6, WALL = 5;

export const thingAt = (i: number): number => HEAD.size + PART.size * i;
export const outlineAt = (w: Table, j: number): number => HEAD.size + PART.size * w[HEAD.things]! + OUTLINE * j;
export const wallAt = (w: Table, k: number): number => outlineAt(w, w[HEAD.outlines]!) + WALL * k;
export const kindOf = (w: Table, i: number): Kind => KINDS[Math.abs(w[thingAt(i)]!) - 1]!;
export const here = (w: Table, i: number): boolean => w[thingAt(i)]! > 0;

export interface Piece { kind: Kind; x: number; y: number; cos?: number; sin?: number }
/** A straight wall with round ends, from one place to another. It never moves. */
export interface Wall { x1: number; y1: number; x2: number; y2: number; thick: number }
export interface Set { side: number; limit?: number; finger: readonly [number, number]; things: readonly Piece[]; outlines: readonly Piece[]; walls?: readonly Wall[] }

export function lay({ side, limit = 0, finger, things, outlines, walls = [] }: Set): Table {
  const w = new Float64Array(HEAD.size + PART.size * things.length + OUTLINE * outlines.length + WALL * walls.length), number = (kind: Kind) => KINDS.indexOf(kind) + 1;
  w[HEAD.side] = side; w[HEAD.limit] = limit; w[HEAD.things] = things.length; w[HEAD.outlines] = outlines.length; w[HEAD.walls] = walls.length;
  w.set([finger[0], finger[1], 0, 0, finger[0], finger[1]], HEAD.finger);
  things.forEach(({ kind, x, y, cos = 1, sin = 0 }, i) => w.set([number(kind), x, y, cos, sin], thingAt(i)));
  outlines.forEach(({ kind, x, y, cos = 1, sin = 0 }, j) => w.set([number(kind), x, y, cos, sin], outlineAt(w, j)));
  walls.forEach(({ x1, y1, x2, y2, thick }, k) => w.set([x1, y1, x2, y2, thick], wallAt(w, k)));
  return w;
}
export const snapshot = (w: Table): Table => w.slice();
export const fingerprintOf = (w: Table): string => fingerprint(w);
