/**
 * What the policy sees of a big table, as 270 numbers. However many things there are, it looks at seven: the five that
 * are nearest to the fingertip, and the two nearest that can go to their outlines now. So a table for eight looks the
 * same to it as a table for two. Everything is told from the fingertip and turned to face the nearest thing, as on the
 * small table, and nothing says where on the table that is, but for how near its edges are. It sees the three nearest
 * walls as well, and is told which way round them leads to a thing or to an outline, as a map in a car would.
 */
import { SPEC } from '../spec.ts';
import { corner, girth, order as whatFirst } from './order.ts';
import { edgeGap, fingertip, gap, shape, thing, TIP, wallGap, type Placed } from './shapes.ts';
import { KINDS } from './spec.ts';
import { filled } from './task.ts';
import { HEAD, here, kindOf, outlineAt, PART, thingAt, wallAt, type Table } from './world.ts';

const { reach, step: quick, first, more } = SPEC.policy.scale;
export const NEAREST = 5, READY = 2, EACH = 32, ABOUT = 16, WALLS = 3, A_WALL = 10, BEFORE = ABOUT + (NEAREST + READY) * EACH, SEEN = BEFORE + WALLS * A_WALL;
/** The network's row is filled up with zeros to a multiple of sixteen, which its arithmetic goes by. */
export const FIRST = SPEC.policy.outputs + SPEC.policy.times, INPUTS = Math.ceil((FIRST + SEEN) / 16) * 16;
/** Which of them are the x of an x and a y, and which other ones change sign when the table is mirrored. */
const EACH_PAIRS = [6, 8, 11, 13, 15, 18, 20, 22, 29] as const, ABOUT_PAIRS = [0, 2, 4] as const, WALL_PAIRS = [1, 3, 6, 8] as const, SLOTS = Array.from({ length: NEAREST + READY }, (_, k) => ABOUT + k * EACH);
export const PAIRS: readonly number[] = [...ABOUT_PAIRS, ...SLOTS.flatMap((at) => EACH_PAIRS.map((p) => at + p)), ...Array.from({ length: WALLS }, (_, k) => BEFORE + k * A_WALL).flatMap((at) => WALL_PAIRS.map((p) => at + p))], MIRRORED: readonly number[] = SLOTS.map((at) => at + 25);

/** What there is to know about a table before anything is written down: which things the policy looks at, and the way it faces. */
export interface Look { slots: number[]; way: readonly [number, number]; belongs: Int8Array; shapes: (Placed | null)[]; gaps: Float64Array; ready: Uint8Array; done: Uint8Array }
export function look(now: Table): Look {
  const n = now[HEAD.things]!, { belongs, waits } = whatFirst(now), full = filled(now, belongs), finger = fingertip(now), shapes = Array.from({ length: n }, (_, i) => (here(now, i) ? thing(now, i) : null)), gaps = new Float64Array(n).fill(Infinity), ready = new Uint8Array(n), done = new Uint8Array(n), order: number[] = [];
  shapes.forEach((p, i) => { if (p) { gaps[i] = gap(finger, p); order.push(i); } });
  order.sort((a, b) => gaps[a]! - gaps[b]! || a - b);
  belongs.forEach((j, i) => {
    if (j < 0) return;
    if (full[j]) { done[i] = 1; return; }
    const o = outlineAt(now, j), goal = shape(kindOf(now, i), now[o + 1]!, now[o + 2]!, now[o + 3]!, now[o + 4]!);
    ready[i] = !waits[i] && shapes.every((p, k) => !p || k === i || gap(p, goal) >= 0) ? 1 : 0;
  });
  const near = order.slice(0, NEAREST), next = order.filter((i) => ready[i]).slice(0, READY), slots = Array.from({ length: NEAREST + READY }, (_, k) => (k < NEAREST ? near[k] : next[k - NEAREST]) ?? -1), one = near[0];
  let way: readonly [number, number] = [1, 0];
  if (one !== undefined) { const p = shapes[one]!, x = p.x - finger.x, y = p.y - finger.y, d = Math.sqrt(x * x + y * y); way = p.shape === 'spoon' ? [p.cos, p.sin] : d > 0 ? [x / d, y / d] : way; }
  return { slots, way, belongs, shapes, gaps, ready, done };
}

const close = (v: number) => (2 * v) / ((v < 0 ? -v : v) + 0.05);
export function observe(before: Table, now: Table, into: Float32Array, at = 0, seen = look(now)): void {
  const { slots, way: [c, s], belongs, shapes, gaps, ready, done } = seen, fx = now[HEAD.finger]!, fy = now[HEAD.finger + 1]!, side = now[HEAD.side]!;
  const pair = (i: number, x: number, y: number, times: number) => { into[i] = (x * c + y * s) * times; into[i + 1] = (y * c - x * s) * times; };
  /** A way of any length: as it is up to a length of one, and no longer than that however far it leads. And then the direction to set out in. */
  const capped = (i: number, x: number, y: number) => { const d = Math.sqrt(x * x + y * y); pair(i, x, y, d > 1 ? reach / d : reach); };
  const toward = (i: number, x: number, y: number, first = { x, y }) => { capped(i, x, y); pair(i + 2, first.x, first.y, 1 / (Math.sqrt(first.x * first.x + first.y * first.y) + 0.01)); };
  const round = (size: number, x: number, y: number, toX: number, toY: number) => { const c = corner(now, size, x, y, toX, toY); return { x: c.x - x, y: c.y - y }; };
  into.fill(0, at, at + SEEN);
  pair(at, fx - before[HEAD.finger]!, fy - before[HEAD.finger + 1]!, quick);
  // The nearer edge to its left or right, and the nearer one above or below: the way there, longer the nearer it is.
  const edge = (i: number, x: number, y: number, far: number) => { const near = 1 - far / 0.3; if (near > 0) pair(at + i, x, y, near); };
  const flat = Math.min(fx, side - fx), tall = Math.min(fy, side - fy), acrossX = fx * 2 < side ? -1 : 1, acrossY = fy * 2 < side ? -1 : 1;
  if (flat <= tall) { edge(2, acrossX, 0, flat); edge(4, 0, acrossY, tall); } else { edge(2, 0, acrossY, tall); edge(4, acrossX, 0, flat); }
  let left = 0, wait = 0;
  belongs.forEach((j, i) => { if (j >= 0 && !done[i]) { left++; if (!ready[i]) wait++; } });
  into[at + 6] = left ? 1 : 0; into[at + 7] = left / 16; into[at + 8] = left > wait ? 1 : 0;
  slots.forEach((i, k) => {
    if (i < 0) return;
    const o = at + ABOUT + k * EACH, t = thingAt(i), p = shapes[i]!, spoon = p.shape === 'spoon', j = belongs[i]!;
    into[o + KINDS.indexOf(kindOf(now, i))] = 1;
    into[o + 4] = j >= 0 && !done[i] ? 1 : 0; into[o + 5] = ready[i]!;
    toward(o + 6, p.x - fx, p.y - fy, round(TIP, fx, fy, p.x, p.y)); into[o + 10] = close(gaps[i]!);
    pair(o + 11, p.x - before[t + PART.x]!, p.y - before[t + PART.y]!, quick);
    if (j >= 0) { const q = outlineAt(now, j), dx = now[q + 1]! - p.x, dy = now[q + 2]! - p.y; toward(o + 13, dx, dy, round(girth(kindOf(now, i)), p.x, p.y, now[q + 1]!, now[q + 2]!)); into[o + 17] = close(Math.sqrt(dx * dx + dy * dy)); if (spoon) pair(o + 20, now[q + 3]!, now[q + 4]!, 1); }
    if (spoon) {
      const rx = fx - p.x, ry = fy - p.y;
      pair(o + 18, p.cos, p.sin, 1); pair(o + 22, p.cos - before[t + PART.cos]!, p.sin - before[t + PART.sin]!, quick / 10);
      into[o + 24] = close(rx * p.cos + ry * p.sin); into[o + 25] = close(ry * p.cos - rx * p.sin);
    }
    const wall = Math.min(edgeGap(side, p), wallGap(now, p)); into[o + 26] = wall < 0.2 ? 1 - wall / 0.2 : 0; into[o + 27] = now[t + PART.tipped]!;
    // The nearest thing to its outline that does not belong there, and how near.
    if (j >= 0 && !ready[i] && !done[i]) { const q = outlineAt(now, j), goal = shape(kindOf(now, i), now[q + 1]!, now[q + 2]!, now[q + 3]!, now[q + 4]!); let least = Infinity, who: Placed | null = null; shapes.forEach((r, m) => { if (r && m !== i) { const g = gap(r, goal); if (g < least) { least = g; who = r; } } }); if (who) { const r = who as Placed; into[o + 28] = 1; capped(o + 29, r.x - fx, r.y - fy); } }
  });
  if (now[HEAD.walls]) seeWalls(now, fx, fy, (k, near, ends) => { const o = at + BEFORE + k * A_WALL; into[o] = 1; toward(o + 1, near[0], near[1]); into[o + 5] = close(near[2]); capped(o + 6, ends[0], ends[1]); capped(o + 8, ends[2], ends[3]); });
}

/** The nearest walls: the way to the nearest place on each, how near its side is, and the ways to its two ends, the nearer one first. */
function seeWalls(w: Table, fx: number, fy: number, tell: (k: number, near: [number, number, number], ends: [number, number, number, number]) => void): void {
  const all = Array.from({ length: w[HEAD.walls]! }, (_, k) => {
    const at = wallAt(w, k), x1 = w[at]! - fx, y1 = w[at + 1]! - fy, x2 = w[at + 2]! - fx, y2 = w[at + 3]! - fy, dx = x2 - x1, dy = y2 - y1, size = dx * dx + dy * dy; let t = size > 0 ? -(x1 * dx + y1 * dy) / size : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = x1 + t * dx, y = y1 + t * dy, one = x1 * x1 + y1 * y1 <= x2 * x2 + y2 * y2;
    return { k, near: [x, y, Math.max(0, Math.sqrt(x * x + y * y) - w[at + 4]! - TIP)] as [number, number, number], ends: (one ? [x1, y1, x2, y2] : [x2, y2, x1, y1]) as [number, number, number, number] };
  }).sort((a, b) => a.near[2] - b.near[2] || a.k - b.k);
  all.slice(0, WALLS).forEach(({ near, ends }, k) => tell(k, near, ends));
}

const SPREAD = Float32Array.from({ length: SPEC.policy.plans }, (_, k) => first + more * k);
/** A plan's targets as the network writes them: from the fingertip, along the policy's own axes. */
export function toNet(now: Table, moves: ArrayLike<number>, into: Float32Array, at = 0, [c, s] = look(now).way): void {
  const fx = now[HEAD.finger]!, fy = now[HEAD.finger + 1]!;
  for (let k = 0; k < SPEC.policy.plans; k++) { const x = moves[2 * k]! - fx, y = moves[2 * k + 1]! - fy, far = SPREAD[k]!; into[at + 2 * k] = (x * c + y * s) / far; into[at + 2 * k + 1] = (y * c - x * s) / far; }
}
/** And back, as places on the table. */
export function fromNet(now: Table, written: Float32Array, into: Float32Array, at = 0, [c, s] = look(now).way): void {
  const fx = now[HEAD.finger]!, fy = now[HEAD.finger + 1]!;
  for (let k = 0; k < SPEC.policy.plans; k++) { const x = written[2 * k]! * SPREAD[k]!, y = written[2 * k + 1]! * SPREAD[k]!; into[at + 2 * k] = fx + (x * c - y * s); into[at + 2 * k + 1] = fy + (x * s + y * c); }
}
