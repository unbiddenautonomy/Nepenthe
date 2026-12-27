/**
 * How the Board reports a handful of runs, after Agarwal and others, "Deep reinforcement learning at the edge of the
 * statistical precipice" (2021): the interquartile mean, an interval from resampled runs, and the share of runs above
 * each mark. Checked against the authors' own library, rliable, in tests/board.test.ts.
 *
 * Scores come as one row of runs for each creature. A run that never got there may be given as Infinity.
 */
import { stream } from '../core/rng.ts';

/** The mean of the middle half. A quarter of the values is cut off at each end. */
export function interquartileMean(values: readonly number[] | Float64Array): number {
  const sorted = Float64Array.from(values).sort(), cut = Math.floor(sorted.length / 4), kept = sorted.subarray(cut, sorted.length - cut);
  let sum = 0;
  for (const v of kept) sum += v;
  return sum / kept.length;
}
/** The value below which a share of the sorted list lies, with a straight line between neighbours. */
export function quantile(sorted: Float64Array, share: number): number {
  const at = share * (sorted.length - 1), low = Math.floor(at), a = sorted[low]!, b = sorted[Math.min(sorted.length - 1, low + 1)]!;
  return at === low || a === b ? a : a + (b - a) * (at - low);
}
export interface Estimate { mean: number; low: number; high: number }
/** The interquartile mean of every run together, and its 95% interval. Runs are drawn again within each creature, so that each keeps its share. */
export function estimate(rows: readonly (readonly number[])[], times: number, seed = 1): Estimate {
  const next = stream(seed), all = new Float64Array(rows.reduce((n, r) => n + r.length, 0)), means = new Float64Array(times);
  for (let t = 0; t < times; t++) {
    let at = 0;
    for (const row of rows) for (let i = 0; i < row.length; i++) all[at++] = row[Math.floor(next() * row.length)]!;
    means[t] = interquartileMean(all);
  }
  means.sort();
  return { mean: interquartileMean(rows.flat()), low: quantile(means, 0.025), high: quantile(means, 0.975) };
}
/** For each mark, the share of runs above it, each creature counting alike. */
export const profile = (rows: readonly (readonly number[])[], marks: readonly number[]): number[] => marks.map((m) => rows.reduce((sum, row) => sum + row.filter((v) => v > m).length / row.length, 0) / rows.length);
/** Resamples for a headline and for each point of a band. */
export const TIMES = { headline: 50_000, band: 2_000 } as const;
