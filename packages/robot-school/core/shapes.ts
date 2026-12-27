/** How far apart the shapes on the table are. A distance under zero is an overlap. */
import { SPEC } from './spec.ts';
import { AT, present, type Body, type World } from './world.ts';

const { finger, thali, spoon, tumbler } = SPEC;
/** Half the length of the spoon's straight middle, its half width, and how far the bowl's centre is from the spoon's. */
export const SPOON = { half: spoon.length / 2 - spoon.width / 2, thick: spoon.width / 2, bowl: spoon.bowl, bowlAt: spoon.length / 2 - spoon.bowl, end: spoon.length / 2 } as const;
export const RADIUS = { finger: finger.radius, thali: thali.radius, tumbler: tumbler.radius } as const;

export interface Placed { shape: 'disc' | 'spoon'; r: number; x: number; y: number; cos: number; sin: number }
export const disc = (x: number, y: number, r: number): Placed => ({ shape: 'disc', r, x, y, cos: 1, sin: 0 });
export const spoonAt = (x: number, y: number, cos: number, sin: number): Placed => ({ shape: 'spoon', r: 0, x, y, cos, sin });
export function shapeOf(w: World, body: Body | 'finger'): Placed {
  if (body === 'finger') return disc(w[AT.finger]!, w[AT.finger + 1]!, RADIUS.finger);
  const at = AT[body];
  return body === 'spoon' ? spoonAt(w[at + 1]!, w[at + 2]!, w[at + 3]!, w[at + 4]!) : disc(w[at + 1]!, w[at + 2]!, RADIUS[body]);
}
export const shapesOn = (w: World, but?: Body): [Body | 'finger', Placed][] => (['finger', 'thali', 'spoon', 'tumbler'] as const).filter((b) => b !== but && (b === 'finger' || present(w, b))).map((b) => [b, shapeOf(w, b)]);

const clamp = (v: number, low: number, high: number) => (v < low ? low : v > high ? high : v);
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** From a point to the straight middle of a spoon. */
const toMiddle = (s: Placed, px: number, py: number): number => {
  const dx = px - s.x, dy = py - s.y, along = clamp(dx * s.cos + dy * s.sin, -SPOON.half, SPOON.half);
  return length(dx - along * s.cos, dy - along * s.sin);
};
const discToSpoon = (d: Placed, s: Placed): number => Math.min(toMiddle(s, d.x, d.y) - SPOON.thick, length(d.x - s.x - SPOON.bowlAt * s.cos, d.y - s.y - SPOON.bowlAt * s.sin) - SPOON.bowl) - d.r;

/** Between the straight middles of two spoons. Two that do not cross are nearest at one of the four ends. */
function middles(a: Placed, b: Placed): number {
  const cross = a.cos * b.sin - a.sin * b.cos, dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(cross) > 1e-9) {
    const s = (dx * b.sin - dy * b.cos) / cross, t = (dx * a.sin - dy * a.cos) / cross;
    if (Math.abs(s) <= SPOON.half && Math.abs(t) <= SPOON.half) return 0;
  }
  const h = SPOON.half;
  return Math.min(toMiddle(b, a.x + h * a.cos, a.y + h * a.sin), toMiddle(b, a.x - h * a.cos, a.y - h * a.sin), toMiddle(a, b.x + h * b.cos, b.y + h * b.sin), toMiddle(a, b.x - h * b.cos, b.y - h * b.sin));
}
const bowlOf = (s: Placed): Placed => disc(s.x + SPOON.bowlAt * s.cos, s.y + SPOON.bowlAt * s.sin, SPOON.bowl);

export function gap(a: Placed, b: Placed): number {
  if (a.shape === 'disc') return b.shape === 'disc' ? length(a.x - b.x, a.y - b.y) - a.r - b.r : discToSpoon(a, b);
  if (b.shape === 'disc') return discToSpoon(b, a);
  return Math.min(middles(a, b) - 2 * SPOON.thick, discToSpoon(bowlOf(a), b), discToSpoon(bowlOf(b), a));
}

/** From a shape to the nearest edge of the table. */
export function wallGap(a: Placed): number {
  const edge = (x: number, y: number, r: number) => Math.min(x, y, 1 - x, 1 - y) - r;
  if (a.shape === 'disc') return edge(a.x, a.y, a.r);
  const bowl = bowlOf(a), h = SPOON.half;
  return Math.min(edge(a.x + h * a.cos, a.y + h * a.sin, SPOON.thick), edge(a.x - h * a.cos, a.y - h * a.sin, SPOON.thick), edge(bowl.x, bowl.y, bowl.r));
}
