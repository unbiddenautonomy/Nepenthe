/**
 * Six tables with walls on them, where it matters which way round a thing is pushed and what goes first. Each is one
 * idea, and every layout number draws it a little differently: other gaps, other places, and turned or mirrored.
 */
import { pcg, stream } from '../rng.ts';
import type { Kind } from './spec.ts';
import { disc, edgeGap, gap, shape, TIP, wallGap, type Placed } from './shapes.ts';
import { lay, type Piece, type Table, type Wall } from './world.ts';

/** A box on the table, from its lowest x and y to its highest. */
type Box = readonly [x1: number, y1: number, x2: number, y2: number];
interface Plan { side: number; walls: Wall[]; outlines: Piece[]; /** What starts where. */ things: readonly (readonly [Kind, Box])[]; finger: Box }
type Draw = (from: (low: number, high: number) => number) => Plan;

const THICK = 0.014, wall = (x1: number, y1: number, x2: number, y2: number): Wall => ({ x1, y1, x2, y2, thick: THICK });
/** A wall across the table at this x, with a gap in it. */
const gate = (x: number, side: number, middle: number, wide: number): Wall[] => [wall(x, 0, x, middle - wide / 2), wall(x, middle + wide / 2, x, side)];

export const PUZZLES = {
  /** A wall with one gap, and everything belongs on the other side. */
  gate(from) {
    const side = 1.4, middle = from(0.45, 0.95), left: Box = [0.05, 0.05, 0.6, 1.35], turn = from(-0.3, 0.3);
    return { side, walls: gate(0.7, side, middle, 0.36), things: [['thali', left], ['katori', left], ['spoon', left]], finger: left,
      outlines: [{ kind: 'thali', x: 1.15, y: 0.7 }, { kind: 'katori', x: 1.05, y: 0.3 }, { kind: 'spoon', x: 1.12, y: 1.12, cos: Math.sqrt(1 - turn * turn), sin: turn }] };
  },
  /** Two rooms with one door, and everything is in the wrong one. */
  swap(from) {
    const side = 1.4, middle = from(0.5, 0.9), left: Box = [0.05, 0.05, 0.55, 1.35], right: Box = [0.85, 0.05, 1.35, 1.35];
    return { side, walls: gate(0.7, side, middle, 0.38), things: [['thali', left], ['katori', left], ['katori', right], ['tumbler', right]], finger: left,
      outlines: [{ kind: 'thali', x: 1.12, y: 0.95 }, { kind: 'katori', x: 1.12, y: 0.4 }, { kind: 'tumbler', x: 0.28, y: 0.4 }, { kind: 'katori', x: 0.28, y: 0.95 }] };
  },
  /** A narrow shelf that is open at one end. Whatever goes in first is at the back, and stays there. */
  shelf(from) {
    const side = 1.4, x = from(0.45, 0.95), wide = 0.15, open: Box = [0.05, 0.7, 1.35, 1.35];
    return { side, walls: [wall(x - wide, 0, x - wide, 0.5), wall(x + wide, 0, x + wide, 0.5)], things: [['katori', open], ['katori', open], ['katori', open]], finger: open,
      outlines: [0.1, 0.24, 0.38].map((y) => ({ kind: 'katori', x, y })) };
  },
  /** Two long walls with a gap at either end, so the way is an S. */
  maze(from) {
    const side = 1.5, end = from(0.95, 1.1), begin = from(0.4, 0.55);
    return { side, walls: [wall(0, 0.5, end, 0.5), wall(begin, 1, side, 1)], things: [['thali', [0.1, 0.05, 0.7, 0.45]], ['katori', [0.1, 0.05, 0.8, 0.45]]], finger: [0.05, 0.05, 1, 0.45],
      outlines: [{ kind: 'thali', x: 1.2, y: 1.26 }, { kind: 'katori', x: 0.85, y: 1.26 }] };
  },
  /** A tumbler stands in the only door. It must be moved first, and gently. */
  glass(from) {
    const side = 1.4, middle = from(0.5, 0.9), left: Box = [0.05, 0.05, 0.5, 1.35], door: Box = [0.65, middle - 0.07, 0.75, middle + 0.07];
    return { side, walls: gate(0.7, side, middle, 0.36), things: [['tumbler', door], ['thali', left], ['thali', left]], finger: left,
      outlines: [{ kind: 'tumbler', x: 1.15, y: 0.7 }, { kind: 'thali', x: 1.1, y: 0.35 }, { kind: 'thali', x: 1.1, y: 1.05 }] };
  },
  /** A drawer with four corners, one for each kind, and everything in a heap. */
  drawer(from) {
    const side = 1.8, h = side / 2, open = from(0.22, 0.28), all: Box = [0.05, 0.05, 1.75, 1.75], at = (x: number, y: number) => ({ x, y });
    return { side, walls: [wall(h, 0, h, h - open), wall(h, h + open, h, side), wall(0, h, h - open, h), wall(h + open, h, side, h)], finger: all,
      things: (['thali', 'thali', 'katori', 'katori', 'katori', 'spoon', 'spoon', 'tumbler', 'tumbler'] as const).map((kind) => [kind, all] as const),
      outlines: [{ kind: 'thali', ...at(0.24, 0.55) }, { kind: 'thali', ...at(0.6, 0.24) }, { kind: 'katori', ...at(1.24, 0.24) }, { kind: 'katori', ...at(1.56, 0.24) }, { kind: 'katori', ...at(1.56, 0.56) }, { kind: 'spoon', ...at(0.28, 1.4) }, { kind: 'spoon', ...at(0.56, 1.5) }, { kind: 'tumbler', ...at(1.3, 1.5) }, { kind: 'tumbler', ...at(1.55, 1.25) }].map((o) => (o.kind === 'spoon' ? { ...o, cos: 0, sin: 1 } : o) as Piece) };
  },
} satisfies Record<string, Draw> as Record<'gate' | 'swap' | 'shelf' | 'maze' | 'glass' | 'drawer', Draw>;
export type PuzzleName = keyof typeof PUZZLES;
export const PUZZLE_NAMES = Object.keys(PUZZLES) as PuzzleName[];

/** How far apart things start, from each other, from walls and from the edge. */
const APART = { things: 0.05, wall: 0.045, edge: 0.07, journey: 0.16 };
export function drawPuzzle(name: PuzzleName, seed: number): Table {
  const next = stream(pcg((seed ^ 0x9a22) >>> 0)), from = (low: number, high: number) => low + (high - low) * next(), quarter = Math.floor(4 * next()), flip = next() < 0.5;
  for (;;) {
    const { side, walls, outlines, things, finger } = (PUZZLES[name] as Draw)(from), bare = lay({ side, finger: [0, 0], things: [], outlines: [], walls }), placed: Placed[] = [], pieces: Piece[] = [];
    let tries = 0;
    for (const [kind, box] of things) for (; tries < 3000; tries++) {
      const dx = from(-1, 1), dy = from(-1, 1), size = Math.sqrt(dx * dx + dy * dy); if (size > 1 || size < 0.1) continue;
      const cos = kind === 'spoon' ? dx / size : 1, sin = kind === 'spoon' ? dy / size : 0, x = from(box[0], box[2]), y = from(box[1], box[3]), p = shape(kind, x, y, cos, sin);
      if (edgeGap(side, p) < APART.edge || wallGap(bare, p) < APART.wall || placed.some((o) => gap(o, p) < APART.things) || outlines.some((o) => o.kind === kind && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < APART.journey * APART.journey)) continue;
      placed.push(p); pieces.push({ kind, x, y, cos, sin }); break;
    }
    if (pieces.length < things.length) continue;
    for (let i = 0; i < 200; i++) {
      const tip = disc(from(finger[0], finger[2]), from(finger[1], finger[3]), TIP); if (edgeGap(side, tip) < APART.edge || wallGap(bare, tip) < 0.03 || placed.some((o) => gap(o, tip) < 0.03)) continue;
      // Turned by quarters and perhaps mirrored, about the middle of the table.
      const point = (x: number, y: number): [number, number] => { let u = flip ? side - x : x, v = y; for (let q = 0; q < quarter; q++) [u, v] = [side - v, u]; return [u, v]; };
      const way = (c: number, s: number): [number, number] => { let u = flip ? -c : c, v = s; for (let q = 0; q < quarter; q++) [u, v] = [-v, u]; return [u, v]; };
      const turned = ({ kind, x, y, cos = 1, sin = 0 }: Piece): Piece => { const [u, v] = point(x, y), [c, s] = kind === 'spoon' ? way(cos, sin) : [1, 0]; return { kind, x: u, y: v, cos: c, sin: s }; };
      return lay({ side, finger: point(tip.x, tip.y), things: pieces.map(turned), outlines: outlines.map((o) => turned(o as Piece)), walls: walls.map((k) => { const [x1, y1] = point(k.x1, k.y1), [x2, y2] = point(k.x2, k.y2); return { x1, y1, x2, y2, thick: k.thick }; }) });
    }
  }
}
