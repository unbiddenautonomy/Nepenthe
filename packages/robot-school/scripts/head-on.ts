/**
 * The head-on layouts: lesson B from the checking range, with the tumbler moved to the middle of the straight line from
 * the fingertip to where it has to be to push the thali. Neither side is nearer, so there are two right answers.
 */
import { behind, start } from '../core/layout.ts';
import type { Episode } from '../core/link.ts';
import { gap, RADIUS, disc, shapeOf, wallGap } from '../core/shapes.ts';
import { OPENING } from '../core/episode.ts';
import { mayTune, SPEC } from '../core/spec.ts';
import { apply, settle, type Change } from '../core/task.ts';
import { AT, type World } from '../core/world.ts';

export interface HeadOn { layout: number; world: World; change: Change; from: [number, number]; to: [number, number]; block: [number, number] }
/** The layouts that leave room: a line long enough, a tumbler that is clear of the thali, the walls and the outline. */
function placed(layout: number): HeadOn | null {
  const world = start('B', mayTune(layout)), from: [number, number] = [world[AT.finger]!, world[AT.finger + 1]!], thali = shapeOf(world, 'thali'), goal = disc(world[AT.thaliGoal]!, world[AT.thaliGoal + 1]!, RADIUS.thali), to = behind(thali, goal);
  const x = (from[0] + to[0]) / 2, y = (from[1] + to[1]) / 2, tumbler = disc(x, y, RADIUS.tumbler), dx = to[0] - from[0], dy = to[1] - from[1];
  const toThali = ((thali.x - from[0]) * dx + (thali.y - from[1]) * dy) / (dx * dx + dy * dy), off = Math.abs((thali.x - from[0]) * dy - (thali.y - from[1]) * dx) / Math.hypot(dx, dy);
  // The thali itself must not be in the way, or the way round it settles the side.
  if (Math.hypot(dx, dy) < 0.28 || gap(tumbler, thali) < SPEC.layout.tumbler || gap(tumbler, goal) < 0 || wallGap(tumbler) < 0.1 || (toThali < 1 && off < RADIUS.thali + RADIUS.finger)) return null;
  const change = settle(world, 0, 'tumbler', x, y); if (!change || !apply(world, change)) return null;
  return { layout, world, change, from, to, block: [world[AT.tumbler + 1]!, world[AT.tumbler + 2]!] };
}
/** Teaching layouts from here up to 49,999 are for this alone: the planner teaches below them and a person above. The checking range holds too few that have room. */
const FIRST = 10000, found: HeadOn[] = [];
/** The n-th of them, on a table of its own. */
export function headOn(n: number): HeadOn {
  for (let layout = found.length ? found.at(-1)!.layout + 1 : FIRST; found.length <= n; layout++) { const one = placed(layout); if (one) found.push(one); }
  const one = found[n]!; return { ...one, world: one.world.slice() };
}
/** The same thing as an episode, for the policies and for links. */
export const headOnEpisode = (n: number, some: Pick<Episode, 'method'> & Partial<Episode>): Episode => { const { layout, change } = headOn(n); return { lesson: 'B', layout, ...OPENING, seed: layout, switches: [], ...some, changes: [change] }; };
