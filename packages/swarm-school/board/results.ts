/** What the page shows of the Board. `tools/swarm/board-results.ts` works it out from the records, and nothing in it is typed by hand. */

/** An interquartile mean and its 95% interval. Null means that too many runs never got there for the number to exist. */
export interface Middle { mean: number | null; low: number | null; high: number | null }
/** The same for each generation of the runs. */
export interface Band { mean: number[]; low: number[]; high: number[] }
/** Several runs of one creature. `ends` has one value a seed, in the order of the seeds. */
export interface Runs { band: Band; ends: number[]; middle: Middle }
/** Two measures of the same runs, seed by seed, and the middle of each. */
export interface Two { values: [number[], number[]]; middles: [Middle, Middle] }
/** How long swarms took until half of them walked. `reached` has one generation a seed, or null for a run that never got there. */
export interface Reached { reached: (number | null)[]; generations: Middle }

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
  /** Until half the swarm walks, and the middle of the swarm at every generation. */
  learning: Record<string, Reached & { band: Band }>;
  /** The champion's score at the same number of creature-steps: all creatures together, then each. */
  rivals: Record<string, { all: Middle; each: Record<string, Runs> }>;
  brains: Record<string, { all: Middle; each: Record<string, Runs> }>;
  /** Millions of creature-steps until half the swarm walks, by creature and then by swarm. */
  sizes: Record<string, Record<string, Reached & { steps: Middle; most: number }>>;
  /** The flat champion on each other floor, and after learning on there. A band starts with its first score on that floor. */
  floors: { flat: Middle; each: Record<string, { before: Middle; after: Middle; each: Record<string, Two & { band: Band }> }> };
  /** At the end of training: the champion beside the middle of its swarm. */
  champion: { champion: Middle; median: Middle; each: Record<string, Two> };
  shrink: { full: Middle; eight: Middle; change: Middle; each: Record<string, Two> };
  /** The most that any champion of any run touched the world's speed limit, as a share of its points and steps. */
  mostClamped: { share: number; group: string; seed: number };
}
