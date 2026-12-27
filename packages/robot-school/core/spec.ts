/**
 * Every constant of the table, the task and the policy's frame, in one place. Lengths are in table widths, so the
 * table is 1 by 1, with x to the right and y down. Times are in seconds, except where a name says moves.
 *
 * Python never repeats a number from here: it reads `train/spec.json`, which `scripts/spec-json.ts` writes.
 * Raise `edition` whenever the arithmetic changes and no number here does.
 */
import { fingerprint } from './rng.ts';

export const SPEC = {
  edition: 1,
  time: { dt: 0.01, stepsPerMove: 10, moves: 300 },
  /** The first two numbers of the drive are Push-T's own. */
  finger: { radius: 0.025, mass: 2, spring: 100, damper: 20, speed: 0.6 },
  thali: { radius: 0.09, mass: 1 },
  spoon: { length: 0.16, width: 0.024, bowl: 0.022, mass: 0.3 },
  tumbler: { radius: 0.035, mass: 0.5, tip: 0.06 },
  /** What an object keeps of its speed and of its spin, each step. */
  drag: 0.5,
  /** Rubbing between shapes, as a share of the push. */
  rub: 0.5,
  /** How often the contacts are solved in a step. Then the share of an overlap that is undone at once, how many times over at most, and how deep an overlap may stay. */
  solve: 8, part: 0.8, partings: 30, touch: 0.0005,
  success: { thali: 0.02, spoon: 0.025, hold: 5 },
  /** The tray: its size, where its middle may be, how far it may be turned (the tangent of half the angle), and where its outlines are on it. */
  tray: { width: 0.4, height: 0.25, fromX: 0.38, toX: 0.62, fromY: 0.36, toY: 0.64, turn: 0.1317, thali: -0.08, spoon: 0.12 },
  /** How far apart things start. An object starts far enough from a wall for the fingertip to get behind it. */
  layout: { clear: 0.03, wall: 0.08, tumbler: 0.055, journey: 0.16, aside: 0.045 },
  shove: { move: 40, far: [0.03, 0.06, 0.12] },
  /** The layouts, cut into three sets before anything was taught. From, and up to but not including. */
  sets: { teaching: [0, 100000], checking: [100000, 100400], test: [200000, 200500], end: 1000000 },
  policy: { sees: 2, seen: 41, plans: 16, carries: 8, candidates: 30, inputs: 96, hidden: 256, blocks: 4, outputs: 32, times: 16, finest: 8, levels: 100,
    /** How the policy's numbers are scaled: a distance, a change since the last move, and how far ahead a move usually is: the first, and more for each one after it. */
    scale: { reach: 3, step: 10, first: 0.08, more: 0.012 }, most: 4 },
} as const;

const { policy: _policy, ...rules } = SPEC;
/** Names the rules of the table and the task, which a recording and a set of demonstrations were made under. */
export const TABLE_HASH: string = fingerprint(JSON.stringify(rules));
/** Names the same rules and the policy's frame, which a weights file was made for. */
export const SPEC_HASH: string = fingerprint(JSON.stringify(SPEC));

export const LESSONS = ['A', 'B', 'C', 'D'] as const;
export type Lesson = (typeof LESSONS)[number];
export const METHODS = ['flow', 'diffusion', 'regression', 'planner'] as const;
export type Method = (typeof METHODS)[number];
/** The refinement steps each method can be asked for. Regression and the planner have none, and ignore the number. */
export const STEPS = { flow: [1, 2, 4, 8], diffusion: [2, 4, 8, 16, 100], regression: [1, 2, 4, 8, 16], planner: [1, 2, 4, 8, 16] } as const satisfies Record<Method, readonly number[]>;

export const has = (lesson: Lesson, body: 'thali' | 'spoon' | 'tumbler'): boolean => body === 'thali' || (body === 'spoon' ? lesson === 'C' || lesson === 'D' : lesson === 'B' || lesson === 'D');

export type SetName = 'teaching' | 'checking' | 'test';
export const setOf = (layout: number): SetName | null => (Object.keys(SPEC.sets) as (keyof typeof SPEC.sets)[]).filter((s): s is SetName => s !== 'end').find((s) => layout >= SPEC.sets[s][0] && layout < SPEC.sets[s][1]) ?? null;

/** Every command that teaches, tunes or chooses passes its layouts through here. The test layouts are for the Board alone. */
export function mayTune(layout: number): number {
  if (!Number.isInteger(layout) || layout < 0) throw new Error(`${layout} is not a layout number.`);
  if (layout >= SPEC.sets.test[0]) throw new Error(`Layout ${layout} belongs to the test. Nothing may be taught, tuned or chosen on it.`);
  return layout;
}

/** The checking layouts of one lesson: 100 each, in the lessons' order. */
export const checkingLayouts = (lesson: Lesson, many = 100): number[] => Array.from({ length: many }, (_, i) => SPEC.sets.checking[0] + 100 * LESSONS.indexOf(lesson) + i);
