/**
 * The runs behind the bars: each house creature at the stops of one bar, while the other bars stand as they do for an
 * animal. The runs at every weight also settle which one is each creature's own.
 */
import { MAIN } from '../core/engine.ts';
import { passes, type Exam } from '../core/exam.ts';
import type { Gait } from '../core/gait.ts';
import { STOPS, type Limits } from '../core/world.ts';
import { house, likeAnAnimal, type Settled } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import type { Group } from './plan.ts';

export const BARS = {
  /** These runs choose a setting, so they keep away from the Board's seeds, on which nothing is chosen. */
  firstSeed: 1, seeds: 20, n: LESSON.n, generations: LESSON.generations,
  /** A creature's own weight is the heaviest at which this many of its swarms make a good walker, or else the one where most do. */
  sure: 18,
  /** A creature stays in the room only if this many of its swarms make a good walker at its own weight. */
  enough: 16,
} as const;

/** Limits in a few characters: energy, fragility, weight, the stops of air, joints and grip, then an s for shoves. */
export const limitsName = ({ energy, fragility, weight, air, joints, grip, shoves }: Limits): string => `${energy ?? 'endless'}-${fragility}-${weight}-${(STOPS.air as readonly number[]).indexOf(air)}${(STOPS.joints as readonly number[]).indexOf(joints)}${(STOPS.grip as readonly number[]).indexOf(grip)}${shoves ? '-s' : ''}`;
export const barGroup = (body: string, limits: Limits): string => `${body}_${limitsName(limits)}`;

const groups = (stops: (own: Limits) => Limits[]): Group[] => house.flatMap((body) =>
  [...new Map(stops(likeAnAnimal(body.id)).map((limits) => [barGroup(body.id, limits), limits]))].map(([id, limits]): Group => ({ id, body, limits, method: MAIN, brain: 'network', n: BARS.n, generations: BARS.generations, untilPassed: false, floors: false })));
const weights = (own: Limits): Limits[] => STOPS.weight.map((weight) => ({ ...own, weight }));
/** The runs that settle the weights. They come first, because the others are made at each creature's own weight. */
export const WEIGHT_GROUPS: readonly Group[] = groups(weights);
export const BAR_GROUPS: readonly Group[] = groups((own) => [...weights(own), ...(['energy', 'fragility', 'air', 'joints', 'grip'] as const).flatMap((bar) => STOPS[bar].map((stop) => ({ ...own, [bar]: stop })))]);
export const BAR_SEEDS: readonly number[] = Array.from({ length: BARS.seeds }, (_, i) => BARS.firstSeed + i);

/** What one run left behind. Each is a line of `board/bars/<group>.jsonl`. */
export interface BarRecord {
  v: number; spec: string; group: string; seed: number;
  /** The first generation that left a good walker, the exam of the champion that the run ended with, and how that one moves in one test. */
  reached: number | null; exam: Exam; gait: Omit<Gait, 'falls' | 'ended'>;
  /** As on the Board: a fingerprint of the numbers above and of the last brain's bits, then where it was made and how long it took. */
  hash: string; node: string; on: string; seconds: number;
}

/** How many of a group's swarms ended with a good walker. */
export const good = (records: readonly BarRecord[], id: string): number => records.filter((r) => r.group === id && passes(r.exam)).length;
/** A creature's own weight, by the rule above, and how many of its swarms made a good walker there. Of weights that do as well as each other, the heaviest. */
export function settle(records: readonly BarRecord[], body: string): Settled {
  const tried = STOPS.weight.map((weight): Settled => { const n = good(records, barGroup(body, { ...likeAnAnimal(body), weight })); return { weight, good: n, of: BARS.seeds, suits: n >= BARS.enough }; }).reverse();
  return tried.find((t) => t.good >= BARS.sure) ?? tried.reduce((best, t) => (t.good > best.good ? t : best));
}
