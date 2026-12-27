/** How sure a number on the Board is. Everything here is drawn from a seeded stream, so the same records give the same interval. */
import { stream } from './rng.ts';

export interface Interval { mean: number; low: number; high: number }

/** The part of a sorted list below which a share of it lies. */
const at = (sorted: Float64Array, share: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(share * (sorted.length - 1))))]!;

/**
 * The mean of a table with a row for each training seed and a column for each layout, and its 95% interval. Each of
 * 2,000 resamples draws the seeds again and the layouts again, both with replacement, so it holds the luck of the
 * training and the luck of the layouts. Agarwal and others (2021) ask for no less when there are only a few seeds.
 */
export function interval(rows: readonly ArrayLike<number>[], resamples = 2000): Interval {
  const seeds = rows.length, layouts = rows[0]?.length ?? 0, next = stream(20260112), means = new Float64Array(resamples), picks = new Uint32Array(layouts);
  if (!seeds || !layouts || rows.some((r) => r.length !== layouts)) throw new Error('An interval needs the same layouts from every seed.');
  let whole = 0; for (const row of rows) for (let i = 0; i < layouts; i++) whole += row[i]!;
  for (let n = 0; n < resamples; n++) {
    let sum = 0;
    for (let i = 0; i < layouts; i++) picks[i] = Math.floor(next() * layouts);
    for (let s = 0; s < seeds; s++) { const row = rows[Math.floor(next() * seeds)]!; for (let i = 0; i < layouts; i++) sum += row[picks[i]!]!; }
    means[n] = sum / (seeds * layouts);
  }
  means.sort();
  return { mean: whole / (seeds * layouts), low: at(means, 0.025), high: at(means, 0.975) };
}
