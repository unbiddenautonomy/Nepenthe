/** Random bodies that pass every check, for the tests and the golden scores. */
import { problemsWith, type Body } from '../core/body.ts';
import { stream } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';

export function randomBody(seed: number): Body {
  const next = stream(seed), below = (n: number) => Math.floor(next() * n), { grid, fewestPoints, mostPoints, mostSprings } = SPEC.body;
  for (;;) {
    const points = Array.from({ length: fewestPoints + below(mostPoints - fewestPoints + 1) }, () => [below(grid), below(grid)] as const), springs: [number, number, 0 | 1][] = [];
    // A chain through every point keeps it in one piece, and the rest falls where it may.
    points.forEach((_, i) => { if (i) springs.push([below(i), i, next() < 0.6 ? 1 : 0]); });
    for (let i = below(mostSprings - springs.length + 1); i > 0; i--) springs.push([below(points.length), below(points.length), next() < 0.6 ? 1 : 0]);
    const seen = new Set<string>(), kept = springs.filter(([a, b]) => { const pair = [a, b].sort((p, q) => p - q).join(); return a !== b && !seen.has(pair) && seen.add(pair); });
    const body: Body = { v: 1, id: `random-${seed}`, name: `Random ${seed}`, points, springs: kept };
    if (!problemsWith(body).length) return body;
  }
}

/**
 * A body such as a visitor might draw: a trunk of one to three braced boxes on two to four legs, some with a knee, a
 * bone and a muscle on each side of it, some that are muscle all through, some with a far twin beside each leg, and
 * often a head or a tail. The seed decides all of it.
 */
export function randomAnimal(seed: number): Body {
  const next = stream(seed), within = (from: number, to: number) => from + Math.floor(next() * (to - from + 1)), chance = (share: number) => next() < share, { grid } = SPEC.body;
  for (;;) {
    const boned = chance(0.6), boxes = within(1, 3), box = within(2, boxes > 1 ? 4 : 7), deep = within(2, 3), legs = within(2, Math.min(4, boxes + 1)), paired = boned && legs === 2 && chance(0.5), leg = within(3, 7), at = 2, m = boned ? 0 : 1;
    const points: [number, number][] = [], springs: [number, number, 0 | 1][] = [], put = (x: number, y: number) => points.push([x, y]) - 1, join = (a: number, b: number, muscle: 0 | 1) => { springs.push([a, b, muscle]); };
    // The trunk: a row below, a row above, and both diagonals of each box.
    const low = Array.from({ length: boxes + 1 }, (_, i) => put(at + i * box, leg)), high = Array.from({ length: boxes + 1 }, (_, i) => put(at + i * box + (chance(0.3) ? 1 : 0), leg + deep + (chance(0.3) ? 1 : 0)));
    low.forEach((p, i) => { join(p, high[i]!, m); if (i) { join(low[i - 1]!, p, m); join(high[i - 1]!, high[i]!, m); join(low[i - 1]!, high[i]!, m); join(high[i - 1]!, p, m); } });
    // The legs hang from the ends first, and then from the middle.
    const from = [0, boxes, 1, 2].slice(0, legs);
    for (const k of from) for (let side = 0; side < (paired ? 2 : 1); side++) {
      const x = points[low[k]!]![0], beside = low[k === boxes ? k - 1 : k + 1]!, bend = chance(0.5) ? 1 : -1;
      if (boned) { const knee = put(x + bend + side, leg >> 1), foot = put(x + side, 0); join(low[k]!, knee, 0); join(knee, foot, 0); join(beside, knee, 1); join(low[k]!, foot, 1); }
      else { const foot = put(x + (chance(0.5) ? within(-1, 1) : 0), 0); join(low[k]!, foot, 1); join(beside, foot, 1); if (chance(0.4)) join(high[k]!, foot, 1); }
    }
    if (chance(0.7)) { const head = put(points[high[boxes]!]![0] + within(1, 3), points[high[boxes]!]![1] + within(0, 2)); join(high[boxes]!, head, m); join(low[boxes]!, head, m); }
    if (chance(0.4)) { const tail = put(points[high[0]!]![0] - within(1, 2), points[high[0]!]![1] - within(0, 1)); join(high[0]!, tail, m); join(low[0]!, tail, m); }
    const body: Body = { v: 1, id: `animal-${seed}`, name: `Animal ${seed}`, points, springs };
    if (points.every(([x, y]) => x >= 0 && x < grid && y < grid) && !problemsWith(body).length) return body;
  }
}
