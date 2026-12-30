/** What the four panels show. Each panel is given one of these and nothing else, so the site's own panels can take over. */
import type { Problem } from '../../core/feast/game.ts';
import type { Lesson, Method } from '../../core/spec.ts';
import type { Interval } from '../../core/stats.ts';

/** One bar on the Board: a mean with its interval, and a dot for each training seed. All are shares from 0 to 1. */
export interface Bar extends Interval { dots: number[] }
export interface Row extends Bar { method: Method; tipped: number; placement: Bar }
/** How every test layout ended for one shipped network, so that a visitor's own device can be held against it: base64 of a byte, two bytes and four bytes for each layout. */
export interface Recorded { ends: string; moves: string; prints: string; /** On the big tables and the puzzles: how many outlines were filled, a byte for each layout. */ done?: string }
/** The big tables and the puzzles, each played by one network of each method and by the planner: how often everything was in place, the share of the things that were, and the tumblers that fell for each table. */
export interface BigBoard { recorded: string; problems: { problem: Problem; layouts: number; of: number; rows: { method: Method; whole: Bar; things: Bar; tipped: number }[] }[]; replay: Partial<Record<Problem, Record<Method, Recorded>>> }
export interface Kept { link: string; layout: number; says: string }

/** The methods that were taught, as against the planner. */
export type Learned = Exclude<Method, 'planner'>;
export interface BoardFile {
  v: 1; spec: string; recorded: string; layouts: number; seeds: number;
  success: Record<Lesson, Row[]>;
  /** The planner's success plus ten points, on each lesson. */
  bar: Record<Lesson, number>;
  /** Flow matching less each of the others, on the full tray and with the same layouts drawn for both. */
  ahead: { lesson: Lesson; than: Method; by: Interval }[];
  shoved: { far: number; rows: Row[] }[];
  /** A tumbler comes down in the way, on a table without one. */
  dropped: { move: number; rows: Row[] };
  steps: { method: 'flow' | 'diffusion'; steps: number; bar: Bar }[];
  teaching: { demos: number; bar: Bar }[];
  /** How many moves of a plan are carried out before the next. */
  commits: { carries: number; method: Learned; bar: Bar }[];
  /** The same two rules, asked for the finished plan or for what their papers ask for. */
  naming: { method: 'flow' | 'diffusion'; names: 'the plan' | 'the direction' | 'the noise'; steps: number; bar: Bar }[];
  shrink: { method: Method; small: number; full: number; layouts: number }[];
  pusht: { rows: { method: Method; steps: number; success: Bar; coverage: Bar }[]; episodes: number; training: number; minutes: number; networks: number } | null;
  big: BigBoard | null;
  replay: Partial<Record<Method, Partial<Record<Lesson, Recorded>>>>;
  misses: { method: Method; kept: Kept[] }[];
  /** A tumbler stands exactly in the way. `kept` are layouts where the three end differently, at the longer commitment. */
  forks: { layouts: number; split: number; tipped: { method: Learned; often: number; long: number }[]; carries: number; kept: Kept[] };
}

export interface CardFile {
  v: 1; hidden: number; blocks: number; weights: number; bytes: Record<string, number>;
  demos: { planner: number; human: number }; steps: number; batch: number;
  /** The networks for the big tables and the puzzles. */
  big: { inputs: number; seen: number; weights: number; bytes: number; tables: number; steps: number } | null;
}
/** What the room is doing now. */
export interface TraceNow { move: number; most: number; why: string; ms: number; steps: number; carries: number; candidates: number; fast: boolean; layout: string; seed: number }
/** `training` adds up what each network took by its own clock, and `recording` the time of processor cores, both in minutes. `person` is what somebody spent teaching by hand. */
export interface LedgerFile { v: 1; gpu: 0; training: number; recording: number; person: number; dollars: 0; machines: string[] }
