/**
 * The runs behind the bars: each house creature at the stops of one bar, while the other bars stand as they do for an
 * animal. The runs at four weights also settle which weight is each creature's own.
 */
import { SPEC } from '../core/spec.ts';
import { STOPS, type Limits } from '../core/world.ts';
import type { Gait } from '../core/gait.ts';
import { house, likeAnAnimal, type Settled } from '../zoo/house.ts';
import type { Group } from './plan.ts';

export const BARS = {
  /** These runs choose a setting, so they keep away from the Board's seeds, on which nothing is chosen. */
  firstSeed: 1, seeds: 10, n: 512, generations: 60,
  weights: [4.8, 12, 24, 48],
  /** A creature's own weight is the heaviest at which this many of its ten champions pass the walking mark, or else the one where most do. A tie goes to `ties.json`. */
  enough: 8,
} as const;

/** Limits in a few characters: energy, fragility, weight, the stops of air, joints and grip, then an s for shoves. */
export const limitsName = ({ energy, fragility, weight, air, joints, grip, shoves }: Limits): string => `${energy ?? 'endless'}-${fragility}-${weight}-${(STOPS.air as readonly number[]).indexOf(air)}${(STOPS.joints as readonly number[]).indexOf(joints)}${(STOPS.grip as readonly number[]).indexOf(grip)}${shoves ? '-s' : ''}`;
export const barGroup = (body: string, limits: Limits): string => `${body}_${limitsName(limits)}`;

const groups = (stops: (own: Limits) => Limits[]): Group[] => house.flatMap((body) =>
  [...new Map(stops(likeAnAnimal(body.id)).map((limits) => [barGroup(body.id, limits), limits]))].map(([id, limits]): Group => ({ id, body, limits, method: 'ars', brain: 'network', n: BARS.n, generations: BARS.generations, untilHalfWalks: false, floors: false })));
const weights = (own: Limits): Limits[] => BARS.weights.map((weight) => ({ ...own, weight }));
/** The runs that settle the weights. They come first, because the others are made at each creature's own weight. */
export const WEIGHT_GROUPS: readonly Group[] = groups(weights);
export const BAR_GROUPS: readonly Group[] = groups((own) => [...weights(own), ...(['energy', 'fragility', 'air', 'joints', 'grip'] as const).flatMap((bar) => STOPS[bar].map((stop) => ({ ...own, [bar]: stop })))]);
export const BAR_SEEDS: readonly number[] = Array.from({ length: BARS.seeds }, (_, i) => BARS.firstSeed + i);

/** What one run left behind: how the champion it ended with moves, alone. Each is a line of `board/bars/<group>.jsonl`. */
export interface BarRecord {
  v: number; spec: string; group: string; seed: number;
  gait: Omit<Gait, 'falls' | 'ended'>;
  /** As on the Board: a fingerprint of the numbers above and of the last brain's bits, then where it was made and how long it took. */
  hash: string; node: string; on: string; seconds: number;
}

/** How many of a group's champions passed the walking mark. */
export const walked = (records: readonly BarRecord[], id: string): number => records.filter((r) => r.group === id && r.gait.distance >= SPEC.walk).length;
/** Of weights that did as well as each other: the generation at which half of a swarm of 256 walked, or null if that took more than 150, for seeds 1 to 20. Made by `npm run learn`. */
export type Ties = Readonly<Record<string, Readonly<Record<string, readonly (number | null)[]>>>>;
/** A creature's own weight, by the rule above, and how many of its swarms walked with it. Of weights that do as well, the one where a swarm learns soonest, and the heaviest if that is not known. */
export function settle(records: readonly BarRecord[], body: string, ties: Ties = {}): Settled {
  const tried = BARS.weights.map((weight) => { const n = walked(records, barGroup(body, { ...likeAnAnimal(body), weight })); return { weight, walked: n, of: BARS.seeds, suits: n >= BARS.enough }; }).reverse();
  const soon = ({ weight }: Settled): number => { const all = (ties[body]?.[weight] ?? []).map((g) => g ?? Infinity).sort((a, b) => a - b); return all[all.length >> 1] ?? Infinity; };
  return tried.find((t) => t.suits) ?? tried.reduce((best, t) => (t.walked > best.walked || (t.walked === best.walked && soon(t) < soon(best)) ? t : best));
}
