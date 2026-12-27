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
