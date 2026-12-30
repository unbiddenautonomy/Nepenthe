/** A visitor's hand on the table: what is under it, what it carries, and where that is put down. */
import { apply, freePlace, settle, spareOf, type Change } from '../core/feast/game.ts';
import { deeds, MOST_CHANGES } from '../core/feast/link.ts';
import { look } from '../core/feast/observe.ts';
import type { Episode } from '../core/feast/run.ts';
import { disc, gap, reachOf, thing, TIP } from '../core/feast/shapes.ts';
import { HEAD, here, outlineAt, PART, snapshot, thingAt, type Table } from '../core/feast/world.ts';

export interface Held { thing: number; x: number; y: number; cos: number; sin: number; /** From the hand to the middle of the thing. */ dx: number; dy: number; /** The hand has let go, and the thing is put down before the next move. */ go?: boolean }

/** The nearest thing within reach of a place, or null. A finger reaches further than a mouse. */
export function under(w: Table, x: number, y: number, reach: number): Held | null {
  let best = -1, least = 0;
  for (let i = w[HEAD.things]! - 1; i >= 0; i--) { if (!here(w, i)) continue; const far = gap(disc(x, y, reach), thing(w, i)); if (far < least) { least = far; best = i; } }
  return best < 0 ? null : lift(w, best, x, y);
}
export function lift(w: Table, i: number, x?: number, y?: number): Held {
  const at = thingAt(i), bx = w[at + PART.x]!, by = w[at + PART.y]!, hx = x ?? bx, hy = y ?? by;
  return { thing: i, x: hx, y: hy, cos: w[at + PART.cos]!, sin: w[at + PART.sin]!, dx: bx - hx, dy: by - hy };
}
/** The table as it looks while something is in the hand: the thing is where the hand is, or beside whatever is there already. */
export function withHeld(w: Table, held: Held): Table {
  const shown = snapshot(w), at = thingAt(held.thing), place = freePlace(w, held.thing, { ...thing(w, held.thing), x: held.x + held.dx, y: held.y + held.dy });
  if (place) shown.set([place[0], place[1], held.cos, held.sin], at + PART.x);
  return shown;
}
export const putDown = (w: Table, move: number, held: Held): Change | null => settle(w, move, held.thing, held.x + held.dx, held.y + held.dy, held.cos, held.sin);

/** Writes a change into an episode. What a link had planned for later is dropped, because the visitor has taken over. False when the episode is full. */
export function write(episode: Episode, change: Change | null, now: number): boolean {
  episode.changes = episode.changes.filter((c) => c.move <= now); episode.switches = episode.switches.filter((s) => s.move <= now);
  if (!change) return false;
  // Twice at one move is once: only where the thing ends up counts.
  const last = episode.changes.at(-1), again = !!last && change.present && last.present && last.move === change.move && last.thing === change.thing, changes = [...(again ? episode.changes.slice(0, -1) : episode.changes), change];
  if (deeds(changes).length + episode.switches.length > MOST_CHANGES) return false;
  episode.changes = changes;
  return true;
}
export const full = (episode: Episode): boolean => deeds(episode.changes).length + episode.switches.length >= MOST_CHANGES;

/** Where a tumbler is most in the way: halfway along the fingertip's walk to what it goes for, or halfway along that thing's own way when the fingertip is already there. */
export function inTheWay(w: Table): Held {
  const { slots, belongs, ready, gaps } = look(w), fx = w[HEAD.finger]!, fy = w[HEAD.finger + 1]!, i = slots.find((s) => s >= 0 && ready[s]) ?? slots.find((s) => s >= 0 && belongs[s]! >= 0) ?? 0, p = thing(w, i), j = belongs[i]!, spare = { thing: spareOf(w), cos: 1, sin: 0, dx: 0, dy: 0 };
  if (j < 0) return { ...spare, x: w[HEAD.side]! / 2, y: w[HEAD.side]! / 2 };
  const o = outlineAt(w, j), gx = w[o + 1]!, gy = w[o + 2]!, d = Math.hypot(gx - p.x, gy - p.y) || 1, back = reachOf(p) + TIP, tx = p.x - ((gx - p.x) / d) * back, ty = p.y - ((gy - p.y) / d) * back;
  return gaps[i]! > 0.05 && Math.hypot(tx - fx, ty - fy) > 0.25 ? { ...spare, x: (fx + tx) / 2, y: (fy + ty) / 2 } : { ...spare, x: (p.x + gx) / 2, y: (p.y + gy) / 2 };
}
export { apply };
