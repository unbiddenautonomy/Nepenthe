/** How far apart the shapes on a big table are. A distance under zero is an overlap. */
import { disc, gap, SPOON, spoonAt, type Placed } from '../shapes.ts';
import { SPEC } from '../spec.ts';
import { FEAST, type Kind } from './spec.ts';
import { HEAD, here, kindOf, PART, thingAt, wallAt, type Table } from './world.ts';

export const TIP = SPEC.finger.radius;
export const shape = (kind: Kind, x: number, y: number, cos = 1, sin = 0): Placed => (kind === 'spoon' ? spoonAt(x, y, cos, sin) : disc(x, y, FEAST[kind].radius));
export function thing(w: Table, i: number): Placed { const at = thingAt(i); return shape(kindOf(w, i), w[at + PART.x]!, w[at + PART.y]!, w[at + PART.cos]!, w[at + PART.sin]!); }
export const fingertip = (w: Table): Placed => disc(w[HEAD.finger]!, w[HEAD.finger + 1]!, TIP);
/** How far a shape reaches from its middle, whichever way it lies. */
export const reachOf = (p: Placed): number => (p.shape === 'disc' ? p.r : SPOON.end);
/** Every thing on the table but this one. */
export function others(w: Table, but = -1): Placed[] { const list: Placed[] = []; for (let i = 0; i < w[HEAD.things]!; i++) if (i !== but && here(w, i)) list.push(thing(w, i)); return list; }

const knobs = (p: Placed): readonly (readonly [number, number, number])[] => (p.shape === 'disc' ? [[p.x, p.y, p.r]] : ([[SPOON.bowlAt, SPOON.bowl], [SPOON.half, SPOON.thick], [-SPOON.half, SPOON.thick]] as const).map(([at, r]) => [p.x + at * p.cos, p.y + at * p.sin, r] as const));
/** From a shape to the nearest edge of the table. */
export function edgeGap(side: number, p: Placed): number {
  let least = Infinity;
  for (const [x, y, r] of knobs(p)) least = Math.min(least, x - r, y - r, side - x - r, side - y - r);
  return least;
}
/** From a shape to the nearest fixed wall. A wall is thicker than a spoon is, so the spoon's three discs and the wall's two ends settle it. */
export function wallGap(w: Table, p: Placed): number {
  let least = Infinity;
  for (let k = 0; k < w[HEAD.walls]!; k++) {
    const at = wallAt(w, k), x1 = w[at]!, y1 = w[at + 1]!, x2 = w[at + 2]!, y2 = w[at + 3]!, thick = w[at + 4]!, dx = x2 - x1, dy = y2 - y1, size = dx * dx + dy * dy;
    for (const [x, y, r] of knobs(p)) { let t = size > 0 ? ((x - x1) * dx + (y - y1) * dy) / size : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x1 + t * dx - x, ey = y1 + t * dy - y; least = Math.min(least, Math.sqrt(ex * ex + ey * ey) - r - thick); }
    if (p.shape === 'spoon') least = Math.min(least, gap(p, disc(x1, y1, thick)), gap(p, disc(x2, y2, thick)));
  }
  return least;
}
export { disc, gap, SPOON, spoonAt, type Placed };
