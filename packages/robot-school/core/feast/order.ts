/**
 * What goes where, and what may go now. On an open table that is `match.ts`, and an outline is free when nothing lies
 * on it. Between walls there is more to it: a way is as long as it is round the walls, and what goes in first at the
 * back of a narrow place goes first. The planner and the policy are both told this, so what is learned is the pushing.
 */
import { awayFromStep, route, routeAmong, type Block } from '../route.ts';
import { match } from './match.ts';
import { FEAST, KINDS, type Kind } from './spec.ts';
import { SPOON } from './shapes.ts';
import { HEAD, here, kindOf, outlineAt, PART, thingAt, wallAt, type Table } from './world.ts';

/** The room that a thing leaves to each kind of the others as it is pushed by, and to a wall. */
export const PUSH_BY: Record<Kind, number> = { thali: 0.012, katori: 0.012, spoon: 0.016, tumbler: 0.04 }, BY_WALL = 0.01;
/** How near another thing may come to an outline before that is not free. */
export const FREE = 0.004;
const EVEN = () => 0.5;
/** The fixed walls as blocks for something of this radius. */
export function wallBlocks(w: Table, radius: number, coin: (k: number) => number = EVEN, by = BY_WALL): Block[] {
  return Array.from({ length: w[HEAD.walls]! }, (_, k) => {
    const at = wallAt(w, k), dx = w[at + 2]! - w[at]!, dy = w[at + 3]! - w[at + 1]!, d = Math.sqrt(dx * dx + dy * dy);
    return { x: w[at]! + dx / 2, y: w[at + 1]! + dy / 2, ux: d > 0 ? dx / d : 1, uy: d > 0 ? dy / d : 0, half: d / 2, reach: w[at + 4]! + radius + by, coin: coin(k), both: true };
  });
}
const block = (kind: Kind, x: number, y: number, ux: number, uy: number, more: number, coin: number): Block => ({ x, y, ux, uy, half: kind === 'spoon' ? SPOON.half : 0, reach: (kind === 'spoon' ? SPOON.bowl : FEAST[kind].radius) + more, coin, both: kind === 'spoon' });
/** Everything on the table but one thing, and the walls, as blocks for something of this radius that wants to pass. */
export function blocksOn(w: Table, radius: number, spare: Record<Kind, number>, coin: (k: number) => number = EVEN, but = -1, by = BY_WALL): Block[] {
  const list: Block[] = [];
  for (let i = 0; i < w[HEAD.things]!; i++) if (i !== but && here(w, i)) { const at = thingAt(i), kind = kindOf(w, i); list.push(block(kind, w[at + PART.x]!, w[at + PART.y]!, w[at + PART.cos]!, w[at + PART.sin]!, radius + spare[kind], coin(i))); }
  return [...list, ...wallBlocks(w, radius, (k) => coin(40 + k), by)];
}
/** How far the middle of a thing keeps from everything as it is pushed: a spoon swings round, so it needs its whole length. */
export const girth = (kind: Kind): number => (kind === 'spoon' ? SPOON.end : FEAST[kind].radius);

export interface Order { /** For each thing the number of its outline, or -1. */ belongs: Int8Array; /** A 1 for each thing that has to wait for another. */ waits: Uint8Array }
export function order(w: Table): Order {
  const n = w[HEAD.things]!, side = w[HEAD.side]!, waits = new Uint8Array(n);
  if (!w[HEAD.walls]) return { belongs: match(w), waits };
  const walls = KINDS.map((k) => wallBlocks(w, girth(k))), go = (kind: number, x: number, y: number, j: number, blocks: readonly Block[]) => { const o = outlineAt(w, j); return routeAmong(x, y, w[o + 1]!, w[o + 2]!, blocks, girth(KINDS[kind]!) + BY_WALL, side); };
  const from = (i: number, j: number, blocks: readonly Block[]) => { const t = thingAt(i); return go(w[t]! - 1, w[t + PART.x]!, w[t + PART.y]!, j, blocks); };
  const belongs = match(w, (i, j) => from(i, j, walls[w[thingAt(i)]! - 1]!).far), done = (i: number) => { const t = thingAt(i), o = outlineAt(w, belongs[i]!), dx = w[t + PART.x]! - w[o + 1]!, dy = w[t + PART.y]! - w[o + 2]!; return dx * dx + dy * dy < 0.0009; };
  const all = Array.from({ length: n }, (_, i) => i).filter((i) => belongs[i]! >= 0), still = all.filter((i) => !done(i));
  // What would shut another one's way to its outline, once it is in its own, goes after it. Only what would lie on that way is looked at closely.
  const ways = still.map((m) => { const t = thingAt(m), o = outlineAt(w, belongs[m]!), path: number[] = [], g = girth(kindOf(w, m)), way = route(w[t + PART.x]!, w[t + PART.y]!, w[o + 1]!, w[o + 2]!, walls[w[t]! - 1]!, g + BY_WALL, side, path); return { m, g, lost: way.lost, places: [w[t + PART.x]!, w[t + PART.y]!, ...(path.length ? path : [w[o + 1]!, w[o + 2]!])] }; });
  const shuts = (j: number, but: number) => { const o = outlineAt(w, j), kind = KINDS[w[o]! - 1]!; return ways.some(({ m, g, lost, places }) => {
    if (lost || m === but || belongs[m] === j) return false;
    const ghost = block(kind, w[o + 1]!, w[o + 2]!, w[o + 3]!, w[o + 4]!, g + PUSH_BY[kind], 0.5); let hit = false;
    for (let k = 0; k + 3 < places.length && !hit; k += 2) hit = awayFromStep(ghost, places[k]!, places[k + 1]!, places[k + 2]!, places[k + 3]!) < ghost.reach * ghost.reach;
    return hit && !!from(m, belongs[m]!, [...walls[w[thingAt(m)]! - 1]!, ghost]).lost;
  }); };
  for (const i of all) if (shuts(belongs[i]!, i)) waits[i] = 1;
  // One that lies in an outline on its way further in is not there yet.
  const left = all.filter((i) => waits[i] || !done(i));
  // The outlines whose turn it is get the thing of their kind that has the shortest way. So a thing that is on its way there stays the one.
  const given = new Set<number>();
  for (const i of left.filter((k) => !waits[k])) {
    const j = belongs[i]!, kind = w[thingAt(i)]!; let best = i, least = Infinity;
    for (const k of left) if (w[thingAt(k)] === kind && !given.has(k) && (waits[k] || k === i)) { const { far } = from(k, j, walls[kind - 1]!); if (far < least) { least = far; best = k; } }
    given.add(best); if (best !== i) { belongs[i] = belongs[best]!; belongs[best] = j; waits[i] = 1; waits[best] = 0; }
  }
  // And what cannot get there now because of the others waits too, unless that is all of them.
  const could = left.filter((i) => !waits[i]), shut = could.filter((i) => { const kind = kindOf(w, i); return from(i, belongs[i]!, blocksOn(w, girth(kind), PUSH_BY, EVEN, i)).lost; });
  if (shut.length < could.length) for (const i of shut) waits[i] = 1;
  return { belongs, waits };
}
/** The next place to head for on the way round the walls, for the middle of something of this size. On a table without walls, and wherever the way is clear, that is where it is going. */
export function corner(w: Table, size: number, x: number, y: number, toX: number, toY: number): { x: number; y: number; lost?: boolean } {
  return w[HEAD.walls] ? routeAmong(x, y, toX, toY, wallBlocks(w, size), size + BY_WALL / 2, w[HEAD.side]!) : { x: toX, y: toY };
}
