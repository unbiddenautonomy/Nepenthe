/** What the page shows of the Board. `tools/swarm/board-results.ts` works it out from the records, and nothing in it is typed by hand. */
import type { Life, LifeMeasure } from './life.ts';

/** An interquartile mean and its 95% interval. Null means that too many runs never got there for the number to exist. */
export interface Middle { mean: number | null; low: number | null; high: number | null }
/** The same for each generation of the runs. */
export interface Band { mean: number[]; low: number[]; high: number[] }
/** Several runs of one creature, by the exam. `ends` has one value a seed, in the order of the seeds, and `good` counts the runs that ended with a good walker. */
export interface Runs { band: Band; ends: number[]; middle: Middle; good: number }
/** One method or one brain: all creatures together, then each. */
export interface Side { all: Middle; good: number; each: Record<string, Runs> }
/** Two measures of the same runs, seed by seed, and the middle of each. */
export interface Two { values: [number[], number[]]; middles: [Middle, Middle] }
/** How long swarms took to make a good walker. `reached` has one generation a seed, or null for a run that never got there. */
export interface Reached { reached: (number | null)[]; generations: Middle }

/** The share of some food that each run's champion took, or how high it climbed or how low it ducked, in %. Then how many of them came to enough. */
export interface Fed { values: number[]; middle: Middle; good: number }
/** What each run pays for a body length toward food, or null for one that does not go there. The middle is that of the others. */
export interface Paid { values: (number | null)[]; middle: Middle }

export interface Results {
  v: number; spec: string;
  /** A fingerprint of the records that this was worked out from. */
  from: string;
  /** The day the results were put together, how many runs are behind them, how many of those were made on GitHub, and the hours of one core they took. */
  recorded: string; runs: number; onGithub: number; hours: number; node: string[];
  /** Creature-steps a second of the twin on one core of GitHub's machines, for each creature. Null where none of its runs were made there. */
  twin: Record<string, number | null>;
  seeds: number[]; n: number; generations: number; relearn: number;
  creatures: { id: string; name: string }[];
  /** Until the champion is a good walker. */
  learning: Record<string, Reached>;
  /** The last champion's exam, after the same number of creature-steps. */
  rivals: Record<string, Side>;
  brains: Record<string, Side>;
  /** Millions of creature-steps until the champion is a good walker, by creature and then by swarm. */
  sizes: Record<string, Record<string, Reached & { steps: Middle; most: number }>>;
  /** The flat champion's exam on each other floor, and after learning on there. A band starts with its first one on that floor. */
  floors: { flat: Middle; each: Record<string, { before: Middle; after: Middle; each: Record<string, Two & { band: Band }> }> };
  /** In the test of the last generation: the champion beside the middle of its swarm. */
  champion: { champion: Middle; median: Middle; each: Record<string, Two & { bands: [Band, Band] }> };
  /** The last champion's exam with its brain in 32 bits and in 8. */
  shrink: { full: Middle; eight: Middle; change: Middle; each: Record<string, Two> };
  /** Creatures that eat, by their last champion's exam. `good` counts the runs that found their food, and `blind` those that still did with a blindfold on. */
  food: { generations: number; practice: number; good: number; blind: number; each: Record<string, { good: number; blind: number; reached: (number | null)[]; bands: [ahead: Band, behind: Band]; lines: [ahead: Fed, behind: Fed, aheadBlind: Fed, behindBlind: Fed]; prices: [ahead: Paid, behind: Paid]; times: number | null; fair: number }> };
  /** Creatures on a course, by their last champion's exam. `good` counts the runs that ended with one good at it. `gain` is what the course adds to the same swarm without one, and `eyes` what open eyes add to the same champion with its eyes shut: to how high it climbs, and to how low it ducks. The last two lines are the swarms without a course. */
  course: { generations: number; walks: number; good: number; gain: [climbs: Middle, ducks: Middle]; eyes: [climbs: Middle, ducks: Middle]; each: Record<string, { good: number; reached: (number | null)[]; bands: [climbs: Band, ducks: Band]; lines: [climbs: Fed, ducks: Fed, climbsWalked: Fed, ducksWalked: Fed] }> };
  /** Creatures as built and like an animal, by their last champion: how far it goes in the exam, its time in the air in %, its energy per distance and its jolts. */
  lives: { good: Record<Life, number>; all: Record<Life, Record<LifeMeasure, Middle>>; each: Record<string, Record<Life, { good: number; of: Record<LifeMeasure, { values: (number | null)[]; middle: Middle }> }>> };
  /** The most that any champion of any run touched the world's speed limit, as a share of its points and steps. */
  mostClamped: { share: number; group: string; seed: number };
}
