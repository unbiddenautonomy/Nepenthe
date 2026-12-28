/** One training run, against either engine. The recorder, the tests, the tools and the page all call this. */
import { worldIn, type Engine, type Setup } from './engine.ts';
import { passes, type Exam } from './exam.ts';
import { stepsIn } from './food.ts';
import { noMemory, weighPairs } from './learners.ts';
import { SPEC } from './spec.ts';
import { worldAt, type Laid, type World } from './world.ts';

/** What one generation came to. Generations count from 1. */
export interface Generation {
  generation: number;
  /** The champion's score: the middle brain's, or for blind guessing the best brain so far. */
  champion: number;
  median: number; best: number;
  /** The share of the swarm that walked. */
  walking: number;
  /** What the middle brain came to in the exam once this generation had moved it, if anybody held one. */
  exam?: Exam;
}

export function sumUp(scores: Float32Array, generation: number, champion: number): Generation {
  const sorted = scores.slice().sort(), half = sorted.length / 2;
  let walked = 0;
  for (const s of scores) if (s >= SPEC.walk) walked++;
  return { generation, champion, median: (sorted[half - 1]! + sorted[half]!) / 2, best: sorted[sorted.length - 1]!, walking: walked / scores.length };
}

/** A checkpoint g is the middle brain after g generations. With the seed it is enough to rebuild generation g + 1. */
export const keepsCheckpoint = (g: number): boolean => g % 8 === 0 || g === 1 || g === 2 || g === 4;

export interface Options {
  generations: number;
  /** Holds the exam for the champion after each generation. */
  examine?: (brain: Float32Array, world: World) => Exam;
  /** Stop at the first generation that leaves a good walker. */
  untilPassed?: boolean;
  /** Steps to a call. The twin has no need of it, and a GPU must never be given a whole episode at once. */
  slice?: number;
  /** Goes on from another run's middle brain. The first generation is the one after `generation`, so its noise is new. */
  from?: { generation: number; middle: Float32Array };
  /** Changes in the middle of the run. The setup's world holds until the first of them. */
  changes?: readonly Laid[];
  /** Called after each generation. Return false to stop. */
  each?: (g: Generation) => boolean | void;
  /** Called with each checkpoint's middle brain. `keeps` picks other checkpoints than the usual ones. */
  checkpoint?: (g: number, middle: Float32Array) => void;
  keeps?: (g: number) => boolean;
}
export interface Result {
  generations: Generation[];
  /** The first generation that left a good walker, or null. */
  reached: number | null;
  middle: Float32Array;
}

export async function train(engine: Engine, setup: Setup, { generations, examine, untilPassed, slice = Infinity, from, changes = [], each, checkpoint, keeps = keepsCheckpoint }: Options): Promise<Result> {
  const memory = noMemory(), done: Generation[] = [];
  let reached: number | null = null;
  await engine.setup(setup);
  if (from) engine.setMiddle(from.middle); else checkpoint?.(0, await engine.middle());
  for (let g = (from?.generation ?? 0) + 1; g <= generations; g++) {
    const world = worldAt(changes, g);
    if (world && (world.from === g || g === (from?.generation ?? 0) + 1)) engine.setWorld(world);
    engine.perturb(g); engine.reset();
    for (let left = stepsIn(setup.eats, g); left > 0; left -= slice) engine.step(Math.min(slice, left));
    const scores = await engine.scores(), weights = weighPairs(setup.method, scores, memory);
    engine.update(weights);
    const now = sumUp(scores, g, setup.method === 'random' ? memory.best : scores[0]!);
    done.push(now);
    if (examine) { now.exam = examine(await engine.middle(), world ?? worldIn(setup)); if (reached === null && passes(now.exam)) reached = g; }
    if (checkpoint && keeps(g)) checkpoint(g, await engine.middle());
    if (each?.(now) === false || (untilPassed && reached !== null)) break;
  }
  return { generations: done, reached, middle: await engine.middle() };
}
