/**
 * The shortest way round a few things on the table, for the planner. The corners it may turn at are twelve points
 * around each thing. When the straight way is blocked, a coin for each thing leans the choice of side: a side that is
 * clearly shorter wins, and two that are nearly equal are settled by the coin.
 */
import { angleOf } from './maths.ts';

/** Something to keep clear of: a disc, or a rod with round ends when `half` is over zero. `reach` is measured from its middle line. */
export interface Block { x: number; y: number; ux: number; uy: number; half: number; reach: number; coin: number; /** A rod with corners straight out from both its ends. The small table's planner does with those of one end. */ both?: boolean }
export interface Way { x: number; y: number; far: number; straight: boolean; /** There is no way that keeps clear of everything. */ lost?: boolean }

const ROUND = 12, WIDER = 1.04, LEAN = 0.14 / 6.283185307179586;
const COS30 = 0.8660254037844386, RING: readonly (readonly [number, number])[] = [[1, 0], [COS30, 0.5], [0.5, COS30], [0, 1], [-0.5, COS30], [-COS30, 0.5], [-1, 0], [-COS30, -0.5], [-0.5, -COS30], [0, -1], [0.5, -COS30], [COS30, -0.5]];
const MOST = 72 * (ROUND + 4) + 2;
const X = new Float64Array(MOST), Y = new Float64Array(MOST), cost = new Float64Array(MOST), from = new Int16Array(MOST), done = new Uint8Array(MOST);

/** The square of the distance from the middle line of a block to a point. */
export function awayFrom(b: Block, x: number, y: number): number {
  const dx = x - b.x, dy = y - b.y;
  let t = dx * b.ux + dy * b.uy; t = t < -b.half ? -b.half : t > b.half ? b.half : t;
  const ex = dx - t * b.ux, ey = dy - t * b.uy;
  return ex * ex + ey * ey;
}
/** The square of the distance between the middle line of a block and a straight step from p to q. */
export function awayFromStep(b: Block, px: number, py: number, qx: number, qy: number): number {
  const dx = qx - px, dy = qy - py, size = dx * dx + dy * dy;
  const to = (x: number, y: number) => { let t = size > 0 ? ((x - px) * dx + (y - py) * dy) / size : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px + t * dx - x, ey = py + t * dy - y; return ex * ex + ey * ey; };
  if (b.half === 0) return to(b.x, b.y);
  const ax = b.x - b.half * b.ux, ay = b.y - b.half * b.uy, bx = b.x + b.half * b.ux, by = b.y + b.half * b.uy, side = (x: number, y: number, ux: number, uy: number, ox: number, oy: number) => ux * (y - oy) - uy * (x - ox);
  if (side(px, py, b.ux, b.uy, b.x, b.y) * side(qx, qy, b.ux, b.uy, b.x, b.y) < 0 && side(ax, ay, dx, dy, px, py) * side(bx, by, dx, dy, px, py) < 0) return 0;
  return Math.min(to(ax, ay), to(bx, by), awayFrom(b, px, py), awayFrom(b, qx, qy));
}

/** The next place to head for on the way from p to q, and how long the whole way is. Everything stays `edge` from the walls of a table with sides this long. `path` is given every place on the way. */
export function route(px: number, py: number, qx: number, qy: number, blocks: readonly Block[], edge: number, side = 1, path?: number[]): Way {
  // A start or an end that is already closer to a thing than it should be may stay as close as it is.
  const reachFor = (b: Block, x: number, y: number) => { const d = awayFrom(b, x, y) * 0.998; return d < b.reach * b.reach ? d : b.reach * b.reach; };
  const near = blocks.map((b) => reachFor(b, px, py)), last = blocks.map((b) => reachFor(b, qx, qy)), dx = qx - px, dy = qy - py;
  if (blocks.every((b, i) => awayFromStep(b, px, py, qx, qy) >= Math.min(near[i]!, last[i]!))) return { x: qx, y: qy, far: Math.sqrt(dx * dx + dy * dy), straight: true };
  X[0] = px; Y[0] = py; X[1] = qx; Y[1] = qy;
  let n = 2;
  const corner = (b: Block, end: number, rx: number, ry: number): void => {
    const x = b.x + end * b.ux + rx * b.reach * WIDER, y = b.y + end * b.uy + ry * b.reach * WIDER;
    if (x < edge || y < edge || x > side - edge || y > side - edge || blocks.some((o) => o !== b && awayFrom(o, x, y) < o.reach * o.reach)) return;
    X[n] = x; Y[n] = y; n++;
  };
  for (const b of blocks) {
    for (const [rx, ry] of RING) corner(b, rx * b.ux + ry * b.uy >= 0 ? b.half : -b.half, rx, ry);
    if (b.both) for (const end of [b.half, -b.half]) { corner(b, end, -b.uy, b.ux); corner(b, end, b.uy, -b.ux); }
  }
  cost.fill(Infinity, 0, n); done.fill(0, 0, n); cost[0] = 0; from[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!done[k] && cost[k]! < Infinity && (i < 0 || cost[k]! < cost[i]!)) i = k;
    if (i < 0) break;
    done[i] = 1;
    if (i === 1) break;
    for (let k = 1; k < n; k++) {
      if (done[k]) continue;
      const ex = X[k]! - X[i]!, ey = Y[k]! - Y[i]!;
      let c = cost[i]! + Math.sqrt(ex * ex + ey * ey);
      if (c >= cost[k]! + 0.2) continue;
      let clear = true;
      for (let o = 0; clear && o < blocks.length; o++) {
        const b = blocks[o]!, reach = i === 0 ? (k === 1 ? Math.min(near[o]!, last[o]!) : near[o]!) : k === 1 ? last[o]! : b.reach * b.reach;
        if (awayFromStep(b, X[i]!, Y[i]!, X[k]!, Y[k]!) < reach) { clear = false; break; }
        const ax = X[i]! - b.x, ay = Y[i]! - b.y, bx = X[k]! - b.x, by = Y[k]! - b.y;
        // The two ways round a thing differ by one whole turn about it, however they wind, so the lean is the same from anywhere along the way.
        c += LEAN * (2 * b.coin - 1) * angleOf(ax * bx + ay * by, ax * by - ay * bx);
      }
      if (clear && c < cost[k]!) { cost[k] = c; from[k] = i; }
    }
  }
  if (cost[1] === Infinity) return { x: qx, y: qy, far: 2 + Math.sqrt(dx * dx + dy * dy), straight: false, lost: true };
  let k = 1; path?.unshift(qx, qy);
  while (from[k] !== 0) { k = from[k]!; path?.unshift(X[k]!, Y[k]!); }
  return { x: X[k]!, y: Y[k]!, far: cost[1]!, straight: false };
}

/** The least way ahead that a turn is taken at. A corner nearer than that is cut. */
const AHEAD = 0.06;
/** The same on a table full of things. Only those that turn out to be in the way are looked at closely, which is what makes it quick. */
export function routeAmong(px: number, py: number, qx: number, qy: number, blocks: readonly Block[], edge: number, side: number): Way {
  const start = blocks.map((b) => awayFrom(b, px, py) * 0.998), end = blocks.map((b) => awayFrom(b, qx, qy) * 0.998);
  for (let looked: Block[] = [], left = blocks.map((_, i) => i); ;) {
    const path: number[] = [], way = route(px, py, qx, qy, looked, edge, side, path);
    if (!way.straight && !path.length) {
      // No way round these few. The corners of the others may still offer one.
      if (!left.length) return way;
      looked = [...blocks]; left = []; continue;
    }
    const places = [px, py, ...(path.length ? path : [qx, qy])], still: number[] = [], last = places.length - 4;
    for (const i of left) {
      const b = blocks[i]!; let hit = false;
      for (let k = 0; k <= last && !hit; k += 2) hit = awayFromStep(b, places[k]!, places[k + 1]!, places[k + 2]!, places[k + 3]!) < Math.min(b.reach * b.reach, k === 0 ? start[i]! : Infinity, k === last ? end[i]! : Infinity);
      if (hit) looked.push(b); else still.push(i);
    }
    if (still.length < left.length) { left = still; continue; }
    if (way.straight) return way;
    for (let k = 0, gone = 0; k <= last; k += 2) {
      const dx = places[k + 2]! - places[k]!, dy = places[k + 3]! - places[k + 1]!, d = Math.sqrt(dx * dx + dy * dy);
      if (gone + d >= AHEAD || k === last) { const share = gone > 0 && d > 0 ? Math.min(1, (AHEAD - gone) / d) : 1; return { ...way, x: places[k]! + dx * share, y: places[k + 1]! + dy * share }; }
      gone += d;
    }
  }
}
