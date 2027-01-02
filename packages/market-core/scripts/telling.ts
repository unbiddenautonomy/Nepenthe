import { mean } from './workers.ts';

/** One thing to tell: what it looks like, whether it was really traded, and the group it is learned or asked with. */
export interface Seen { readonly x: Record<string, number>; readonly traded: boolean; readonly group: number }

export const spread = (x: number[]): number => { const m = mean(x); return Math.sqrt(mean(x.map((v) => (v - m) ** 2))); };
export const link = (x: number[], y: number[]): number => { const a = mean(x), b = mean(y); return mean(x.map((v, i) => (v - a) * (y[i]! - b))) / (spread(x) * spread(y) || 1); };
export const later = (x: number[], by: number): number => link(x.slice(0, -by), x.slice(by));

const ROUNDS = 600, PACE = 0.5, FADES = 0.0005, FAR = 4;
/** How often a logistic regression on every property and its square is right about the groups it has not seen, each group in its turn. */
export function tellApart(all: readonly Seen[]): number[] {
  const names = Object.keys(all[0]!.x), groups = [...new Set(all.map((s) => s.group))];
  return groups.map((group) => {
    const learn = all.filter((s) => s.group !== group), middle = names.map((n) => mean(learn.map((s) => s.x[n]!))), wide = names.map((n) => spread(learn.map((s) => s.x[n]!)) || 1);
    const seen = (x: Record<string, number>): number[] => { const z = names.map((n, j) => Math.max(-FAR, Math.min(FAR, (x[n]! - middle[j]!) / wide[j]!))); return [1, ...z, ...z.map((v) => v * v - 1)]; };
    const xs = learn.map((s) => seen(s.x)), w = new Array<number>(2 * names.length + 1).fill(0), score = (x: number[]): number => x.reduce((a, v, j) => a + v * w[j]!, 0);
    for (let round = 0; round < ROUNDS; round++) {
      const step = new Array<number>(w.length).fill(0);
      xs.forEach((x, i) => { const miss = Number(learn[i]!.traded) - 1 / (1 + Math.exp(-score(x))); x.forEach((v, j) => { step[j]! += miss * v; }); });
      for (let j = 0; j < w.length; j++) w[j]! += PACE * step[j]! / xs.length - FADES * w[j]!;
    }
    return mean(all.filter((s) => s.group === group).map((s) => Number(score(seen(s.x)) > 0 === s.traded)));
  });
}
