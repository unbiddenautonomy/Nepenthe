/**
 * The runs behind the bars: each house creature at the stops of one bar, while the other bars stand as they do
 * when a creature is met.
 */
import { MAIN } from '../core/engine.ts';
import { passes, type Exam } from '../core/exam.ts';
import type { Gait } from '../core/gait.ts';
import { HOME, STOPS, TURNS, type Limits } from '../core/world.ts';
import { house } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import type { Group } from './plan.ts';

export const BARS = {
  /** These runs choose a setting, so they keep away from the Board's seeds, on which nothing is chosen. */
  firstSeed: 1, seeds: 20, n: LESSON.n, generations: LESSON.generations,
} as const;

/** Limits in a few characters: energy, fragility, weight, the stops of air, joints and grip, then an s for shoves, and each dial of the lesson that was turned. */
export const limitsName = ({ energy, fragility, weight, air, joints, grip, shoves, ...dials }: Limits): string => `${energy ?? 'endless'}-${fragility}-${weight}-${(STOPS.air as readonly number[]).indexOf(air)}${(STOPS.joints as readonly number[]).indexOf(joints)}${(STOPS.grip as readonly number[]).indexOf(grip)}${shoves ? '-s' : ''}${TURNS.filter((dial) => dials[dial] !== 1).map((dial) => `-${dial}${dials[dial]}`).join('')}`;
export const barGroup = (body: string, limits: Limits): string => `${body}_${limitsName(limits)}`;

/** Every stop of every bar, with all the other bars as they are when a creature is met. */
export const BAR_GROUPS: readonly Group[] = house.flatMap((body) =>
  [...new Map((Object.keys(STOPS) as (keyof typeof STOPS)[]).flatMap((bar) => STOPS[bar].map((stop): Limits => ({ ...HOME, [bar]: stop }))).map((limits) => [barGroup(body.id, limits), limits]))].map(([id, limits]): Group => ({ id, body, limits, method: MAIN, brain: 'network', n: BARS.n, generations: BARS.generations, untilPassed: false, floors: false })));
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
