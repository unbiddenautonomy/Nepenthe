/** One training run, against either engine. The recorder, the tests, the tools and the page all call this. */
import { frameOf, type Frame } from './body.ts';
import { stepsIn, worldIn, type Engine, type Setup } from './engine.ts';
import { passes, type Exam } from './exam.ts';
import { eyesShut, HURDLES, isDue, nextLevel, type Level, type Tries } from './hurdles.ts';
import { noMemory, weighPairs, type Memory } from './learners.ts';
import { costsOf, earned, priceOf, worthOf } from './pay.ts';
import { SPEC } from './spec.ts';
import { worldAt, type Laid, type World } from './world.ts';

/** What one generation came to. Generations count from 1. */
export interface Generation {
  generation: number;
  /** How much of the pace of an unhurried walk the champion kept up, from 0 to 1: the middle brain, or for blind guessing the best one so far. Then the middle one of the swarm, and the best. */
  champion: number;
  median: number; best: number;
  /** The share of the swarm that walked. */
  walking: number;
  /** What the champion's walk cost its body, and how much of such costs counted. See pay.ts. */
  cost: number; price: number;
  /** What the middle brain came to in the exam once this generation had moved it, if anybody held one. */
  exam?: Exam;
  /** How hard the course was that it learned on, if there was one. */
  level?: Level;
}

/** `paces` has what each creature earned, costs left out. */
export function sumUp(paces: Float32Array, generation: number, champion: number, cost = 0, price = 0): Generation {
  const sorted = paces.slice().sort(), half = sorted.length / 2;
  let walked = 0;
  for (const s of paces) if (s >= SPEC.walk) walked++;
  return { generation, champion, median: (sorted[half - 1]! + sorted[half]!) / 2, best: sorted[sorted.length - 1]!, walking: walked / paces.length, cost, price };
}

/** What a generation came to, and one weight for each pair to move the middle brain by. */
export function assess(setup: Setup, frame: Frame, { limits, level }: Pick<World, 'limits' | 'level'>, generation: number, tallies: Float32Array, memory: Memory): { now: Generation; weights: Float32Array } {
  // Blind guessing keeps its best guess from one generation to the next. So for that one the price never changes: it is told nothing of costs.
  const { method } = setup, blind = method === 'random', steps = stepsIn(setup), costs = costsOf(frame, tallies, limits), price = blind ? 0 : priceOf(costs, generation), weights = weighPairs(method, worthOf(tallies, costs, price, steps), memory, limits.step);
  const paces = Float32Array.from(costs, (_, i) => earned(tallies, i, steps) || 0), now = sumUp(paces, generation, blind ? memory.best : paces[0]!, costs[0]!, price);
  if (level) now.level = level;
  return { now, weights };
}

/** A checkpoint g is the middle brain after g generations. With the seed it is enough to rebuild generation g + 1. */
export const keepsCheckpoint = (g: number): boolean => g % 8 === 0 || g === 1 || g === 2 || g === 4;

export interface Options {
  generations: number;
  /** Holds the exam for the champion after each generation, or after each that `examines` picks. */
  examine?: (brain: Float32Array, world: World) => Exam;
  examines?: (g: number) => boolean;
  /** Walks the champion over a few courses that nobody practised, at the level of the world. A lesson with hurdles needs it. */
  tries?: (brain: Float32Array, world: World, seed: number, generation: number) => Tries;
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

export async function train(engine: Engine, setup: Setup, { generations, examine, examines = () => true, tries, untilPassed, slice = Infinity, from, changes = [], each, checkpoint, keeps = keepsCheckpoint }: Options): Promise<Result> {
  const memory = noMemory(), done: Generation[] = [], frame = frameOf(setup.body, [], setup.sees);
  let reached: number | null = null, level = setup.level ?? null;
  await engine.setup(setup);
  if (from) engine.setMiddle(from.middle); else checkpoint?.(0, await engine.middle());
  for (let g = (from?.generation ?? 0) + 1; g <= generations; g++) {
    const first = g === (from?.generation ?? 0) + 1, laid = worldAt(changes, g), world = { ...(laid ?? worldIn(setup)), level };
    if ((laid && (laid.from === g || first)) || (setup.sees && (first || isDue(g - 1)))) engine.setWorld(world);
    engine.perturb(g); engine.reset();
    for (let left = stepsIn(setup); left > 0; left -= slice) engine.step(Math.min(slice, left));
    const { now, weights } = assess(setup, frame, world, g, await engine.tallies(), memory);
    engine.update(weights);
    if (setup.sees && isDue(g)) {
      const brain = await engine.middle();
      if (g === HURDLES.lesson.walks) { engine.setMiddle(eyesShut(brain, setup.brain, frame)); level = HURDLES.begins; } else if (level) level = nextLevel(level, tries!(brain, world, setup.seed, g));
    }
    done.push(now);
    if (examine && examines(g)) { now.exam = examine(await engine.middle(), world); if (reached === null && passes(now.exam)) reached = g; }
    if (checkpoint && keeps(g)) checkpoint(g, await engine.middle());
    if (each?.(now) === false || (untilPassed && reached !== null)) break;
  }
  return { generations: done, reached, middle: await engine.middle() };
}
