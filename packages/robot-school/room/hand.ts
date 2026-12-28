/** A visitor's hand on the table: what is under it, what it carries, and where that is put down. */
import type { Episode } from '../core/link.ts';
import { MOST_CHANGES } from '../core/link.ts';
import { behind } from '../core/layout.ts';
import { disc, gap, RADIUS, shapeOf } from '../core/shapes.ts';
import { settle, type Change } from '../core/task.ts';
import { AT, PART, present, put, snapshot, type Body, type World } from '../core/world.ts';

export interface Held { body: Body; x: number; y: number; cos: number; sin: number; /** From the hand to the middle of the thing. */ dx: number; dy: number }
const BODIES = ['tumbler', 'spoon', 'thali'] as const;

/** The nearest thing within reach of a place, or null. A finger reaches further than a mouse. */
export function under(w: World, x: number, y: number, reach: number): Held | null {
  let best: Body | null = null, least = 0;
  for (const body of BODIES) { if (!present(w, body)) continue; const far = gap(disc(x, y, reach), shapeOf(w, body)); if (far < least) { least = far; best = body; } }
  return best && lift(w, best, x, y);
}
export function lift(w: World, body: Body, x?: number, y?: number): Held {
  const at = AT[body], bx = w[at + PART.x]!, by = w[at + PART.y]!, hx = x ?? bx, hy = y ?? by;
  return { body, x: hx, y: hy, cos: w[at + PART.cos]!, sin: w[at + PART.sin]!, dx: bx - hx, dy: by - hy };
}
/** The table as it looks while something is in the hand. Nothing is moved yet. */
export function withHeld(w: World, held: Held): World {
  const shown = snapshot(w), inside = (v: number) => Math.min(1, Math.max(0, v));
  put(shown, held.body, inside(held.x + held.dx), inside(held.y + held.dy), held.cos, held.sin);
  return shown;
}
export const putDown = (w: World, move: number, held: Held): Change | null => settle(w, move, held.body, held.x + held.dx, held.y + held.dy, held.cos, held.sin);

/** Writes a change into an episode. What a link had planned for later is dropped, because the visitor has taken over. False when the episode is full. */
export function write(episode: Episode, change: Change | null, now: number): boolean {
  episode.changes = episode.changes.filter((c) => c.move <= now); episode.switches = episode.switches.filter((s) => s.move <= now);
  if (!change || episode.changes.length + episode.switches.length >= MOST_CHANGES) return false;
  episode.changes.push(change);
  return true;
}

/** Where a tumbler is most in the way: halfway along the fingertip's walk to the thali, or halfway along the thali's own way when the fingertip is already there. */
export function inTheWay(w: World): [number, number] {
  const fx = w[AT.finger]!, fy = w[AT.finger + 1]!, thali = shapeOf(w, 'thali'), goal = disc(w[AT.thaliGoal]!, w[AT.thaliGoal + 1]!, RADIUS.thali), [tx, ty] = behind(thali, goal);
  return Math.hypot(tx - fx, ty - fy) > 0.25 ? [(fx + tx) / 2, (fy + ty) / 2] : [(thali.x + goal.x) / 2, (thali.y + goal.y) / 2];
}
