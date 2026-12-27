/** What a demonstration did: which side of the tumbler it went round, and which object it took first. */
import { replay, type Demo } from './demo.ts';
import { behind, draw } from './layout.ts';
import { AT } from './world.ts';

export type Side = 'left' | 'right';
export type Point = readonly [number, number];
/**
 * The side of `block` that a path passed on, for somebody looking from `from` to `to` with y pointing down. It is read
 * where the path comes level with the block for the first time. Null when it never does.
 */
export function sideOf(path: readonly Point[], from: Point, to: Point, block: Point): Side | null {
  const dx = to[0] - from[0], dy = to[1] - from[1], level = ([x, y]: Point) => (x - block[0]) * dx + (y - block[1]) * dy;
  for (let i = 1; i < path.length; i++) {
    const before = level(path[i - 1]!), now = level(path[i]!);
    if (before < 0 && now >= 0) {
      const share = before / (before - now), x = path[i - 1]![0] + (path[i]![0] - path[i - 1]![0]) * share, y = path[i - 1]![1] + (path[i]![1] - path[i - 1]![1]) * share;
      return (x - block[0]) * dy - (y - block[1]) * dx > 0 ? 'left' : 'right';
    }
  }
  return null;
}

export interface Told { side: Side | null; first: 'thali' | 'spoon' | null; still: number; stretched: number }
/** How far the pointer may lead the fingertip before the thread between them says so. */
export const LEAD = 0.15;
/** Plays a demonstration again and tells what it did. `still` and `stretched` count moves. */
export function told({ lesson, layout, moves }: Pick<Demo, 'lesson' | 'layout' | 'moves'>): Told {
  const { world: w, tumbler: way } = draw(lesson, layout), at = (i: number): Point => [w[i]!, w[i + 1]!];
  const thali = at(AT.thali + 1), spoon = at(AT.spoon + 1), block = at(AT.tumbler + 1), finger = at(AT.finger), goal = at(AT.thaliGoal), two = w[AT.spoon] === 1, path: Point[] = [];
  let first: Told['first'] = null, still = 0, stretched = 0, was: Point | null = null;
  replay({ lesson, layout, moves }, (now, m) => {
    const here: Point = [now[AT.finger]!, now[AT.finger + 1]!], far = (i: number, p: Point) => Math.sqrt((now[i]! - p[0]) * (now[i]! - p[0]) + (now[i + 1]! - p[1]) * (now[i + 1]! - p[1]));
    if (two && !first) first = far(AT.thali + 1, thali) > 0.02 ? 'thali' : far(AT.spoon + 1, spoon) > 0.02 ? 'spoon' : null;
    if (was && Math.abs(here[0] - was[0]) + Math.abs(here[1] - was[1]) < 0.0005) still++;
    const [x, y] = moves[m]!; if ((x - here[0]) * (x - here[0]) + (y - here[1]) * (y - here[1]) > LEAD * LEAD) stretched++;
    was = here; path.push(way === 'finger' ? here : [now[AT.thali + 1]!, now[AT.thali + 2]!]);
  });
  const side = way === 'finger' ? sideOf(path, finger, behind({ x: thali[0], y: thali[1] }, { x: goal[0], y: goal[1] }), block) : way === 'thali' ? sideOf(path, thali, goal, block) : null;
  return { side, first, still, stretched };
}
