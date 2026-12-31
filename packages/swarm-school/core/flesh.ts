/**
 * What each part of a body weighs, and which parts are a pair. A body that nobody weighed has the same flesh all over
 * and is round: its trunk is as deep as it is high, and a limb is as deep as it is thick. That puts 15% of the dog's
 * weight into its legs below the hip, where six dogs that were weighed have 16%.
 */
import type { Body } from './body.ts';
import { SPEC } from './spec.ts';

type Shape = Pick<Body, 'points' | 'springs'>;
const { limb: LIMB, sampled: SAMPLED } = SPEC.body;
const far = ([ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]): number => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));

/** The weight of each point, whose sum is 1. A body without bones is flesh wherever it has a muscle, and so is a point that no bone holds. */
export function fleshOf(shape: Shape): number[] {
  let share = known.get(shape); if (!share) known.set(shape, (share = measured(shape))); return share;
}
const known = new WeakMap<Shape, number[]>();
function measured({ points, springs }: Shape): number[] {
  const held = new Set(springs.filter(([, , muscle]) => !muscle).flatMap(([a, b]) => [a, b])), joins = springs.filter(([a, b, muscle]) => !muscle || !held.has(a) || !held.has(b)).map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const), tied = new Set(joins.map(([a, b]) => a * 256 + b)), has = (a: number, b: number) => tied.has(a * 256 + b);
  const all = points.map((_, i) => i), three = all.flatMap((a) => all.flatMap((b) => all.filter((c) => a < b && b < c && has(a, b) && has(b, c) && has(a, c)).map((c) => [a, b, c] as const)));
  const size = Math.max(...([0, 1] as const).map((k) => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k])))), weight = points.map(() => 0);
  const cross = (a: number, b: number, x: number, y: number) => (points[b]![0] - points[a]![0]) * (y - points[a]![1]) - (points[b]![1] - points[a]![1]) * (x - points[a]![0]);
  const area = ([a, b, c]: (typeof three)[number]) => Math.abs(cross(a, b, points[c]![0], points[c]![1])) / 2;
  const holds = ([a, b, c]: (typeof three)[number], x: number, y: number) => { const p = cross(a, b, x, y), q = cross(b, c, x, y), r = cross(c, a, x, y); return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0); };
  // Triangles that share an edge are one lump of flesh. It weighs its area times its depth, which is its area over its longest way across.
  for (const left = new Set(three.filter((t) => area(t) > 0)); left.size; ) {
    const [first] = left, lump = [first!]; left.delete(first!);
    for (let i = 0; i < lump.length; i++) for (const t of left) if (t.filter((p) => lump[i]!.includes(p)).length === 2) { lump.push(t); left.delete(t); }
    const on = [...new Set(lump.flat())], xs = on.map((p) => points[p]![0]), ys = on.map((p) => points[p]![1]), step = size / SAMPLED; let cells = 0;
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) cells += Number(lump.some((t) => holds(t, x, y)));
    const flat = cells * step * step, across = Math.max(...on.flatMap((a) => on.map((b) => far(points[a]!, points[b]!)))), whole = (flat * flat) / across, sum = lump.reduce((n, t) => n + area(t), 0);
    for (const t of lump) for (const p of t) weight[p]! += (whole * area(t)) / sum / 3;
  }
  // What is in no triangle is a limb.
  for (const [a, b] of joins) if (!three.some((t) => t.includes(a) && t.includes(b))) for (const p of [a, b]) weight[p]! += (far(points[a]!, points[b]!) * (LIMB * size) * (LIMB * size)) / 2;
  const sum = weight.reduce((n, w) => n + w, 0); return weight.map((w) => w / sum);
}

/**
 * The other one of each point's pair, or the point itself: the near leg and the far one. Two points are a pair if they
 * stand at the same height and next to each other or in one place, are not tied together, and whatever one of them is
 * tied to, and by what, is on both sides or has its own pair there.
 */
export function twinsOf({ points, springs }: Shape): number[] {
  const n = points.length, tie = Array.from({ length: n }, () => new Uint8Array(n)); for (const [a, b, muscle] of springs) tie[a]![b] = tie[b]![a] = 1 + muscle;
  const may = points.map(([x, y], p) => points.map(([u, v], q) => p === q || (!tie[p]![q] && y === v && Math.abs(x - u) <= 1))), every = points.map((_, i) => i);
  const fits = (p: number, q: number) => every.every((k) => !tie[p]![k] || every.some((j) => tie[q]![j] === tie[p]![k] && may[k]![j]));
  for (let more = true; more; ) { more = false; for (const p of every) for (const q of every) if (p !== q && may[p]![q] && !(fits(p, q) && fits(q, p))) { may[p]![q] = may[q]![p] = false; more = true; } }
  return every.map((p) => { const q = every.filter((i) => i !== p && may[p]![i]); return q.length === 1 ? q[0]! : p; });
}

/** What each point weighs in the world, where 1 is an even share. `share` says how they compare, and one that would be too light for its springs takes from the others. */
export function weighed(share: readonly number[], springs: Shape['springs']): number[] {
  const least = share.map((_, p) => SPEC.body.lightest * springs.filter(([a, b]) => a === p || b === p).length), light = new Set<number>();
  for (;;) {
    const sum = share.reduce((n, w, p) => (light.has(p) ? n : n + w), 0), room = least.reduce((n, w, p) => (light.has(p) ? n - w : n), share.length), mass = share.map((w, p) => (light.has(p) ? least[p]! : (w * room) / sum)), more = mass.flatMap((w, p) => (w < least[p]! ? [p] : []));
    if (!more.length) return mass;
    more.forEach((p) => light.add(p));
  }
}
