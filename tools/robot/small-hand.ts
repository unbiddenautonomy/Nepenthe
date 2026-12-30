/** Putting things down by hand on the small table, for the tools that teach and score there. The room's own hand is `room/hand.ts`, and works on every table. */
import type { Episode } from '../../packages/robot-school/core/link.ts';
import { deeds, MOST_CHANGES } from '../../packages/robot-school/core/link.ts';
import { behind } from '../../packages/robot-school/core/layout.ts';
import { disc, gap, RADIUS, shapeOf } from '../../packages/robot-school/core/shapes.ts';
import { freePlace, settle, type Change } from '../../packages/robot-school/core/task.ts';
import { AT, PART, present, put, snapshot, type Body, type World } from '../../packages/robot-school/core/world.ts';

export interface Held { body: Body; x: number; y: number; cos: number; sin: number; /** From the hand to the middle of the thing. */ dx: number; dy: number; /** The hand has let go, and the thing is put down before the next move. */ go?: boolean }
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
/** The table as it looks while something is in the hand: the thing is where the hand is, or beside whatever is there already. */
export function withHeld(w: World, held: Held): World {
  const shown = snapshot(w), place = freePlace(w, held.body, { ...shapeOf(w, held.body), x: held.x + held.dx, y: held.y + held.dy });
  if (place) put(shown, held.body, ...place, held.cos, held.sin);
  return shown;
}
export const putDown = (w: World, move: number, held: Held): Change | null => settle(w, move, held.body, held.x + held.dx, held.y + held.dy, held.cos, held.sin);

/** Writes a change into an episode. What a link had planned for later is dropped, because the visitor has taken over. False when the episode is full. */
export function write(episode: Episode, change: Change | null, now: number): boolean {
  episode.changes = episode.changes.filter((c) => c.move <= now); episode.switches = episode.switches.filter((s) => s.move <= now);
  if (!change) return false;
  // Twice at one move is once: only where the thing ends up counts.
  const last = episode.changes.at(-1), again = !!last && change.present && last.present && last.move === change.move && last.body === change.body, changes = [...(again ? episode.changes.slice(0, -1) : episode.changes), change];
  if (deeds(changes).length + episode.switches.length > MOST_CHANGES) return false;
  episode.changes = changes;
  return true;
}
export const full = (episode: Episode): boolean => deeds(episode.changes).length + episode.switches.length >= MOST_CHANGES;

/** Where a tumbler is most in the way: halfway along the fingertip's walk to the thali, or halfway along the thali's own way when the fingertip is already there. */
export function inTheWay(w: World): [number, number] {
  const fx = w[AT.finger]!, fy = w[AT.finger + 1]!, thali = shapeOf(w, 'thali'), goal = disc(w[AT.thaliGoal]!, w[AT.thaliGoal + 1]!, RADIUS.thali), [tx, ty] = behind(thali, goal);
  return Math.hypot(tx - fx, ty - fy) > 0.25 ? [(fx + tx) / 2, (fy + ty) / 2] : [(thali.x + goal.x) / 2, (thali.y + goal.y) / 2];
}
