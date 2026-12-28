/** What each bar does to each house creature, from the runs behind the bars. `tools/swarm/board-results.ts` works it out from the records, and nothing in it is typed by hand. */
import { FREE, STOPS, type Limits } from '../core/world.ts';
import { likeAnAnimal } from '../zoo/house.ts';
import type { Middle } from './results.ts';

/** What is measured of a run's last champion: how far it goes in the exam, in body lengths, its energy per distance, and its time with every foot off the ground, in %. */
export const MEASURES = ['lengths', 'cost', 'air'] as const;
export type Measure = (typeof MEASURES)[number];
export type Bar = keyof typeof STOPS;
/** One stop of one bar: how many runs ended with a good walker, then a value a run and their middle. A champion that went nowhere has no energy per distance. */
export interface Stop extends Record<Measure, { values: (number | null)[]; middle: Middle }> { good: number }
export interface Effects { v: number; spec: string; from: string; runs: number; seeds: number; each: Record<string, Record<Bar, Stop[]>> }

/** Whether a world differs in no more than this one bar from the one that the runs were made in. Only then can a creature stand beside them. */
export const besides = (id: string, bar: Bar, { limits, pull }: { limits: Limits; pull: Float32Array | null }): boolean => {
  const own = likeAnAnimal(id); return !pull && (Object.keys(FREE) as (keyof Limits)[]).every((k) => k === bar || limits[k] === own[k]);
};
