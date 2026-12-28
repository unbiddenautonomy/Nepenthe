/**
 * A body while it is being drawn. Every change gives a new draft and leaves the old one alone, so undo is a list. A
 * draft may break the rules of a finished body, and `problemsWith` says how.
 */
import type { Body } from './body.ts';
import { SPEC } from './spec.ts';

export type Draft = Pick<Body, 'points' | 'springs'>;
export const BLANK: Draft = { points: [], springs: [] };
const { grid, mostPoints, mostSprings, mostOnAPoint } = SPEC.body;
/** A new point is joined to this many of its nearest neighbours. Three make a shape that holds, and it learns better than a loose chain. */
const JOINS = 3;

const loadOf = ({ springs }: Draft, point: number) => springs.filter(([a, b]) => a === point || b === point).length;
export const springBetween = ({ springs }: Draft, a: number, b: number): number => springs.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
export const pointAt = ({ points }: Draft, x: number, y: number): number => points.findIndex(([px, py]) => px === x && py === y);
const onGrid = (x: number, y: number) => x >= 0 && y >= 0 && x < grid && y < grid;

/** A point, joined by muscles to its nearest neighbours that have room. The draft comes back unchanged if there is no room for it. */
export function addPoint(draft: Draft, x: number, y: number): Draft {
  if (!onGrid(x, y) || pointAt(draft, x, y) >= 0 || draft.points.length >= mostPoints) return draft;
  const far = ([px, py]: readonly [number, number]) => (px - x) * (px - x) + (py - y) * (py - y), fresh = draft.points.length;
  const near = draft.points.map((p, i) => ({ i, far: far(p) })).filter(({ i }) => loadOf(draft, i) < mostOnAPoint).sort((p, q) => p.far - q.far || p.i - q.i).slice(0, Math.min(JOINS, mostSprings - draft.springs.length));
  return { points: [...draft.points, [x, y]], springs: [...draft.springs, ...near.map(({ i }) => [i, fresh, 1] as const)] };
}
export function movePoint(draft: Draft, point: number, x: number, y: number): Draft {
  if (!onGrid(x, y) || pointAt(draft, x, y) >= 0) return draft;
  return { ...draft, points: draft.points.map((p, i) => (i === point ? [x, y] : p)) };
}
export function removePoint(draft: Draft, point: number): Draft {
  const down = (i: number) => (i > point ? i - 1 : i);
  return { points: draft.points.filter((_, i) => i !== point), springs: draft.springs.filter(([a, b]) => a !== point && b !== point).map(([a, b, m]) => [down(a), down(b), m] as const) };
}
/** Two points in turn: not joined, joined by a muscle, joined by a plain spring. */
export function cycleJoin(draft: Draft, a: number, b: number): Draft {
  const at = springBetween(draft, a, b);
  if (a === b) return draft;
  if (at < 0) return draft.springs.length >= mostSprings || [a, b].some((p) => loadOf(draft, p) >= mostOnAPoint) ? draft : { ...draft, springs: [...draft.springs, [Math.min(a, b), Math.max(a, b), 1]] };
  return draft.springs[at]![2] ? toggleMuscle(draft, at) : removeSpring(draft, at);
}
export const toggleMuscle = (draft: Draft, spring: number): Draft => ({ ...draft, springs: draft.springs.map(([a, b, m], i) => (i === spring ? [a, b, m ? 0 : 1] as const : [a, b, m] as const)) });
export const removeSpring = (draft: Draft, spring: number): Draft => ({ ...draft, springs: draft.springs.filter((_, i) => i !== spring) });

export type Hit = { on: 'point'; point: number } | { on: 'spring'; spring: number } | { on: 'cell'; x: number; y: number };
/** What a finger at this place means, in cells. A point wins over a spring, and a spring over an empty cell. `reach` is how far off a finger may be. */
export function hitAt(draft: Draft, x: number, y: number, reach: number): Hit {
  let best = -1, least = reach * reach;
  draft.points.forEach(([px, py], i) => { const d = (px - x) * (px - x) + (py - y) * (py - y); if (d <= least) { least = d; best = i; } });
  if (best >= 0) return { on: 'point', point: best };
  least = (reach * reach) / 4;
  draft.springs.forEach(([a, b], i) => {
    const [ax, ay] = draft.points[a]!, [bx, by] = draft.points[b]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))), ex = ax + t * dx - x, ey = ay + t * dy - y;
    if (ex * ex + ey * ey <= least) { least = ex * ex + ey * ey; best = i; }
  });
  return best >= 0 ? { on: 'spring', spring: best } : { on: 'cell', x: Math.max(0, Math.min(grid - 1, Math.round(x))), y: Math.max(0, Math.min(grid - 1, Math.round(y))) };
}

/** The points that the body stands on: its lowest ones, from hind to fore. */
export function standsOn({ points }: Pick<Draft, 'points'>): number[] { const low = Math.min(...points.map(([, y]) => y)); return [...points.keys()].filter((p) => points[p]![1] === low).sort((a, b) => points[a]![0] - points[b]![0]); }
/**
 * A body more than this many times as tall as its feet are apart is slender. Of the slender bodies in the recorded runs
 * behind the wall this share learned to walk well, and of the others that one. A test works both out from the records again.
 */
export const SLENDER = { over: 1.5, good: 0.12, others: 0.45, of: 12_000 } as const;
export function isSlender({ points }: Pick<Draft, 'points'>): boolean {
  const feet = standsOn({ points }), apart = feet.length ? points[feet.at(-1)!]![0] - points[feet[0]!]![0] : 0, tall = Math.max(...points.map(([, y]) => y)) - Math.min(...points.map(([, y]) => y));
  return feet.length > 0 && tall > SLENDER.over * apart;
}
