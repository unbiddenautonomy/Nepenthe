/**
 * Everything the Board needs, as one list: which networks are trained, on what, and which questions each is asked.
 * The recorder makes whatever is missing from it, and the page's file is worked out from its answers.
 */
import type { Method } from '../../packages/robot-school/core/spec.ts';
import { LESSONS, SPEC, STEPS, type Lesson } from '../../packages/robot-school/core/spec.ts';
import { OPENING } from '../../packages/robot-school/core/episode.ts';

export interface Question { set: 'test' | 'checking'; lesson: Lesson; steps: number; carries: number; shove: number }
/** What a network learned from: so many of the planner's demonstrations, or the room's own whole lesson. */
export type Taught = number | 'the lesson';
/** Flow matching can name the way to the finished plan, and diffusion the noise in it, as their papers do. Here both name the finished plan, and one row of the Board asks what that is worth. */
export type Rule = 'direction' | 'diffusion' | 'diffusion-plan';
export interface Run {
  name: string; method: Method; seed: number; taught: Taught | null;
  /** The rule it was trained by, when it is not the method's own. */
  rule?: Rule;
  /** The same network as the run without `-full`, with every weight at 32 bits, to see what the shrinking costs. */
  full?: boolean;
  questions: Question[];
}

/** The room's own lesson: what the planner showed, and then what it put right in the learners' hands. */
export const LESSON = { shown: 4800, corrected: [{ learner: 'first', many: 1600, from: 5400 }, { learner: 'second', many: 1600, from: 7600 }] } as const;
/** Steps of training, for the room's own lesson and for the row that counts demonstrations, and how many rows each step sees. */
export const TRAINING = { lesson: 20000, count: 10000, batch: 1024 } as const;
export const SEEDS = 5, COUNTS = [50, 100, 200, 400, 800, 1600, 3200] as const, COMMITS = [1, 2, 4, 8, 16] as const;

const ask = (some: Partial<Question> = {}): Question => ({ set: 'test', lesson: 'D', ...OPENING, shove: 0, ...some }), seeds = (many: number) => Array.from({ length: many }, (_, i) => i);
const success = LESSONS.map((lesson) => ask({ lesson })), shoves = SPEC.shove.far.map((shove) => ask({ shove })), others = <T,>(all: readonly T[], but: T) => all.filter((x) => x !== but);

const TWIN = { flow: [...others(STEPS.flow, OPENING.steps).map((steps) => ask({ steps })), ...others(COMMITS, OPENING.carries).map((carries) => ask({ carries }))], diffusion: others(STEPS.diffusion, OPENING.steps).map((steps) => ask({ steps })), regression: [], planner: [] } as const satisfies Record<Method, readonly Question[]>;
const checking = LESSONS.map((lesson) => ask({ set: 'checking', lesson }));

export const RUNS: readonly Run[] = [
  ...(['flow', 'diffusion', 'regression', 'planner'] as const).flatMap((method) => seeds(SEEDS).map((seed): Run => ({ name: `${method}-${seed}`, method, seed, taught: method === 'planner' ? null : 'the lesson', ...(method === 'diffusion' ? { rule: 'diffusion-plan' } : {}), questions: [...success, ...shoves, ...TWIN[method], ...(seed === 0 && method !== 'planner' ? checking : [])] }))),
  ...COUNTS.flatMap((taught) => seeds(3).map((seed): Run => ({ name: `taught-${taught}-${seed}`, method: 'flow', seed, taught, questions: [ask()] }))),
  ...seeds(3).flatMap((seed): Run[] => [{ name: `direction-${seed}`, method: 'flow', rule: 'direction', seed, taught: 'the lesson', questions: [ask()] }, { name: `noise-${seed}`, method: 'diffusion', rule: 'diffusion', seed, taught: 'the lesson', questions: [ask(), ask({ steps: 100 }), ...(seed ? [] : checking)] }]),
  ...(['flow', 'diffusion', 'regression', 'noise'] as const).map((name): Run => ({ name: `${name}-0-full`, method: name === 'noise' ? 'diffusion' : name, seed: 0, taught: 'the lesson', full: true, questions: checking })),
];
/** The networks that the page ships. Seed 0, settled before anything was trained. */
export const SHIPPED = ['flow-0', 'diffusion-0', 'regression-0'] as const;
