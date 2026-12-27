/** How fast this device runs a swarm. The bench page prints it, and the room sets its opening swarm by it. */
import { SPEC } from '../core/spec.ts';
import { BUDGET } from './budget.ts';
import type { GpuEngine } from './engine.ts';

const { tick, episode } = SPEC.world;

export interface Speed {
  creatures: number;
  /** One step of one creature is a creature-step. */
  stepsASecond: number;
  /** The same by the GPU's own clock, in the middle slice, so that nothing else on the page can slow it down. Where a GPU keeps no clock it is stepsASecond. */
  own: number;
  /** Steps to a slice, and the longest that one took. */
  slice: number; longest: number;
}

/** The slice that fills `aim` milliseconds for a swarm of n, from a known speed. Null if even the shortest slice is planned too long. */
export function sliceFor(stepsASecond: number, n: number, aim: number = BUDGET.frame): number | null {
  if ((1000 * n * tick) / stepsASecond > BUDGET.most) return null;
  return Math.max(tick, Math.min(episode, tick * Math.floor((aim * stepsASecond) / (1000 * n * tick))));
}

/** How long an answer takes to come back when there was nothing to do. */
async function echo(device: GPUDevice): Promise<number> {
  let least = Infinity;
  for (let i = 0; i < 4; i++) { const from = performance.now(); device.queue.submit([]); await device.queue.onSubmittedWorkDone(); least = Math.min(least, performance.now() - from); }
  return least;
}

/** Runs a swarm that is set up already for about this many milliseconds, with enough slices waiting that the GPU is never idle. */
export async function speedOf(engine: GpuEngine, creatures: number, first: number, milliseconds: number): Promise<Speed> {
  const late = await echo(engine.device), timed = async (steps: number) => Math.max(0.05, (await engine.timed(steps)) - (engine.clock.exact ? 0 : late));
  // A program's first run is slow, so it is not counted. The slice after it is a guess, and each one after that may at most double, until a slice fills half of its time.
  await timed(first); let slice = first, took = await timed(slice);
  while (took < BUDGET.frame / 2 && slice < episode) {
    const fuller = tick * Math.floor((BUDGET.frame * slice) / (took * tick));
    slice = Math.min(episode, 2 * slice, Math.max(slice + tick, fuller)); took = await timed(slice);
  }
  let steps = 0; const spent: number[] = [];
  const began = performance.now(), lane = async () => {
    while (performance.now() - began < milliseconds) {
      if (engine.at >= episode) engine.reset();
      spent.push(await engine.timed(slice)); steps += slice;
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, 2 + Math.floor(late / BUDGET.frame)) }, lane));
  const stepsASecond = (1000 * steps * creatures) / (performance.now() - began); spent.sort((a, b) => a - b);
  return { creatures, stepsASecond, own: engine.clock.exact ? (1000 * slice * creatures) / Math.max(0.05, spent[spent.length >> 1]!) : stepsASecond, slice, longest: spent.at(-1)! };
}
