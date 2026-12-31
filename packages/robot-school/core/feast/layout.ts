/** A big table with places to lay, and everything that belongs there somewhere else on it. */
import { pcg, stream } from '../rng.ts';
import { FEAST, KINDS, type Kind } from './spec.ts';
import { corner, girth, order } from './order.ts';
import { disc, edgeGap, gap, shape, TIP, wallGap, type Placed } from './shapes.ts';
import { HEAD, kindOf, lay, outlineAt, PART, thingAt, type Piece, type Table, type Wall } from './world.ts';

const { place, layout: apart } = FEAST;
/** One place, as the person sitting there sees it. `across` and `up` point to the right and toward the middle of the table. */
function placeAt(x: number, y: number, ux: number, uy: number, kinds: readonly Kind[]): Piece[] {
  const rx = -uy, ry = ux, at = ([right, up]: readonly [number, number]) => ({ x: x + rx * right + ux * up, y: y + ry * right + uy * up });
  return kinds.map((kind) => (kind === 'thali' ? { kind, ...at([0, 0]) } : kind === 'spoon' ? { kind, ...at(place.spoon), cos: ux, sin: uy } : { kind, ...at(place[kind]) }));
}
/** Where the places are, round the table, for this many people: the side of the table, and for each one the thali's middle and the way in. */
export function seats(side: number, people: number): [number, number, number, number][] {
  const e = place.edge, perSide = Math.ceil(people / 4), all: [number, number, number, number][] = [];
  // Opposite sides fill up first, so two people face each other.
  for (let k = 0; k < perSide; k++) { const t = (side * (k + 1)) / (perSide + 1), r = side - t; all.push([t, side - e, 0, -1], [r, e, 0, 1], [e, t, 1, 0], [side - e, r, -1, 0]); }
  return all.slice(0, people);
}

export interface Wanted { side: number; people: number; kinds?: readonly Kind[] }
export function drawFeast({ side, people, kinds = KINDS }: Wanted, seed: number): Table {
  const next = stream(pcg(seed >>> 0)), from = (low: number, high: number) => low + (high - low) * next();
  const outlines = seats(side, people).flatMap(([x, y, ux, uy]) => placeAt(x, y, ux, uy, kinds));
  for (;;) {
    const placed: { kind: Kind; p: Placed }[] = [], things: Piece[] = [];
    let tries = 0;
    for (const { kind } of outlines) for (; tries < 4000; tries++) {
      let cos = 1, sin = 0;
      if (kind === 'spoon') { const dx = from(-1, 1), dy = from(-1, 1), size = Math.sqrt(dx * dx + dy * dy); if (size > 1 || size < 0.1) continue; cos = dx / size; sin = dy / size; }
      const x = from(0, side), y = from(0, side), p = shape(kind, x, y, cos, sin), clear = (other: Kind) => (kind === 'tumbler' || other === 'tumbler' ? apart.tumbler : apart.clear);
      if (edgeGap(side, p) < apart.edge || placed.some((o) => gap(p, o.p) < clear(o.kind))) continue;
      if (outlines.some((o) => o.kind === kind && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < apart.journey * apart.journey)) continue;
      placed.push({ kind, p }); things.push({ kind, x, y, cos, sin }); break;
    }
    if (things.length < outlines.length) continue;
    for (let i = 0; i < 200; i++) { const tip = disc(from(0, side), from(0, side), TIP); if (edgeGap(side, tip) >= apart.clear && placed.every((o) => gap(tip, o.p) >= apart.clear)) return lay({ side, finger: [tip.x, tip.y], things, outlines }); }
  }
}

/** A table with outlines anywhere at all, for teaching: whatever a visitor may lay out, or a puzzle ask for, looks something like it. */
export function drawAnywhere(side: number, kinds: readonly Kind[], seed: number, walled = false): Table | null {
  const next = stream(pcg((seed ^ 0xa11) >>> 0)), from = (low: number, high: number) => low + (high - low) * next();
  const walls = walled ? someWalls(side, from) : [], bare = lay({ side, finger: [0, 0], things: [], outlines: [], walls });
  const spread = (clear: number, edge: number, journey: readonly Piece[]): Piece[] | null => {
    const placed: Placed[] = [], pieces: Piece[] = [];
    for (const kind of kinds) for (let tries = 0; ; tries++) {
      if (tries > 300) return null;
      const dx = from(-1, 1), dy = from(-1, 1), size = Math.sqrt(dx * dx + dy * dy); if (size > 1 || size < 0.1) continue;
      const x = from(0, side), y = from(0, side), cos = kind === 'spoon' ? dx / size : 1, sin = kind === 'spoon' ? dy / size : 0, p = shape(kind, x, y, cos, sin);
      if (edgeGap(side, p) < edge || (walled && wallGap(bare, p) < edge * 0.75) || placed.some((o) => gap(p, o) < clear) || journey.some((o) => o.kind === kind && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < apart.journey * apart.journey)) continue;
      placed.push(p); pieces.push({ kind, x, y, cos, sin }); break;
    }
    return pieces;
  };
  const outlines = spread(0.06, 0.1, []), things = outlines && spread(apart.clear, apart.edge, outlines); if (!things) return null;
  for (let i = 0; i < 200; i++) { const tip = disc(from(0, side), from(0, side), TIP); if (edgeGap(side, tip) < apart.clear || (walled && wallGap(bare, tip) < apart.clear) || things.some((o) => gap(tip, shape(o.kind, o.x, o.y, o.cos, o.sin)) < apart.clear)) continue; const table = lay({ side, finger: [tip.x, tip.y], things, outlines, walls }); return !walled || canBeDone(table) ? table : null; }
  return null;
}
/** From one to three walls: across the table with a gap, out from an edge, or standing free. */
function someWalls(side: number, from: (low: number, high: number) => number): Wall[] {
  const walls: Wall[] = [], thick = from(0.01, 0.02), add = (x1: number, y1: number, x2: number, y2: number) => { const turn = from(0, 1) < 0.5; walls.push(turn ? { x1: y1, y1: x1, x2: y2, y2: x2, thick } : { x1, y1, x2, y2, thick }); };
  for (let k = 1 + Math.floor(from(0, 3)); k > 0; k--) {
    const kind = from(0, 1), x = from(0.3, side - 0.3);
    if (kind < 0.4) { const middle = from(0.25, side - 0.25), wide = from(0.32, 0.5), turn = from(0, 1) < 0.5; for (const [a, b] of [[0, middle - wide / 2], [middle + wide / 2, side]] as const) if (b - a > 0.05) walls.push(turn ? { x1: a, y1: x, x2: b, y2: x, thick } : { x1: x, y1: a, x2: x, y2: b, thick }); }
    else if (kind < 0.7) { const long = from(0.25, side * 0.7); if (from(0, 1) < 0.5) add(x, 0, x, long); else add(x, side - long, x, side); }
    else { const long = from(0.2, 0.7), y = from(0.3, side - 0.3), dx = from(-1, 1), dy = from(-1, 1), d = Math.sqrt(dx * dx + dy * dy) || 1, end = (v: number) => (v < 0.02 ? 0.02 : v > side - 0.02 ? side - 0.02 : v); walls.push({ x1: x, y1: y, x2: end(x + (dx / d) * long), y2: end(y + (dy / d) * long), thick }); }
  }
  return walls;
}
/** Whether there is a way round the walls for everything to its outline, and for the fingertip to everything. */
function canBeDone(w: Table): boolean {
  const { belongs } = order(w);
  return belongs.every((j, i) => { if (j < 0) return true; const t = thingAt(i), o = outlineAt(w, j), x = w[t + PART.x]!, y = w[t + PART.y]!; return !corner(w, girth(kindOf(w, i)), x, y, w[o + 1]!, w[o + 2]!).lost && !corner(w, TIP, w[HEAD.finger]!, w[HEAD.finger + 1]!, x, y).lost; });
}
