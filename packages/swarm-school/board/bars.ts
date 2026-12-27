/**
 * The runs behind the bars: each house creature at the stops of one bar, while the other bars stand as they do for an
 * animal. The runs at four weights also settle which weight is each creature's own.
 */
import { STOPS, type Limits } from '../core/world.ts';
import type { Gait } from '../core/gait.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import type { Group } from './plan.ts';

export const BARS = {
  /** These runs choose a setting, so they keep away from the Board's seeds, on which nothing is chosen. */
  firstSeed: 1, seeds: 10, n: 512, generations: 60,
  weights: [4.8, 12, 24, 48],
  /** A creature's own weight is the heaviest at which this many of its ten champions pass the walking mark, or else the one where most do. */
  enough: 8,
} as const;

/** Limits in a few characters: food, fragility and weight, then an s for shoves. */
export const limitsName = ({ food, fragility, weight, shoves }: Limits): string => `${food ?? 'endless'}-${fragility}-${weight}${shoves ? '-s' : ''}`;
export const barGroup = (body: string, limits: Limits): string => `${body}_${limitsName(limits)}`;

export const BAR_GROUPS: readonly Group[] = house.flatMap((body) => {
  const own = likeAnAnimal(body.id), all = [...BARS.weights.map((weight) => ({ ...own, weight })), ...STOPS.food.map((food) => ({ ...own, food })), ...STOPS.fragility.map((fragility) => ({ ...own, fragility }))];
  return [...new Map(all.map((limits) => [barGroup(body.id, limits), limits]))].map(([id, limits]): Group => ({ id, body, limits, method: 'es', brain: 'network', n: BARS.n, generations: BARS.generations, untilHalfWalks: false, floors: false }));
});
export const BAR_SEEDS: readonly number[] = Array.from({ length: BARS.seeds }, (_, i) => BARS.firstSeed + i);

/** What one run left behind: how the champion it ended with moves, alone. Each is a line of `board/bars/<group>.jsonl`. */
export interface BarRecord {
  v: number; spec: string; group: string; seed: number;
  gait: Omit<Gait, 'falls'>;
  /** As on the Board: a fingerprint of the numbers above and of the last brain's bits, then where it was made and how long it took. */
  hash: string; node: string; on: string; seconds: number;
}
