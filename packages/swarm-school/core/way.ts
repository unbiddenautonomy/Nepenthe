/**
 * What the way to food costs: the energy that a creature spends for each body length toward a piece, once for those that
 * fell ahead of it and once for those behind. It is the energy per distance of a gait, measured only while there is
 * food to go to. A creature that does not get a tenth of a body length nearer to each piece has no price on that side.
 */
import type { Frame } from './body.ts';
import type { BrainKind } from './brain.ts';
import { courseIn, examSteps, examWorld } from './exam.ts';
import { MARK, marksAt, MEAL, mealsAt, rest, runnerFor, stateSize, STEP } from './sim.ts';
import { SPEC } from './spec.ts';
import type { World } from './world.ts';

export type Price = [ahead: number | null, behind: number | null];
/** In how many of the exam's places it is measured, and up to how many times the price of the way ahead a way back is cheap enough. */
export const WAY = { places: 8, fair: 1.5, least: 0.1 } as const;

export function priceOf(frame: Frame, world: World, kind: BrainKind, brain: Float32Array): Price {
  const { ground, limits, pull } = examWorld(world), { tick } = SPEC.world, weight = frame.points * limits.weight * frame.length, meals = mealsAt(frame), marks = marksAt(frame), at = (state: Float32Array, k: number) => state[meals + k]!;
  // Ahead, then behind: body lengths nearer, the energy they took, and the pieces.
  const sums = [[0, 0, 0], [0, 0, 0]];
  for (let place = 0; place < WAY.places; place++) {
    const state = new Float32Array(stateSize(frame, 1)), run = runnerFor(frame, ground, kind, {}, { ...STEP, limits, pull, course: courseIn(place) }); rest(frame, state, 0);
    for (let step = 0, spent = 0, near = 0, seen = 0; step < examSteps(frame); step += tick) {
      run(brain, state, 0, step, tick); if (state[marks + MARK.over]) break;
      const side = at(state, MEAL.side), count = at(state, MEAL.count), work = state[marks + MARK.work]!, toward = at(state, MEAL.toward);
      if (side) { const sum = sums[side > 0 ? 0 : 1]!; if (count === seen) { sum[0]! += toward - near; sum[1]! += work - spent; } else sum[2]!++; }
      spent = work; near = toward; seen = count;
    }
  }
  return sums.map(([nearer, energy, pieces]) => (pieces && nearer! >= WAY.least * pieces ? energy! / (weight * nearer!) : null)) as Price;
}
/** How many times as much a body length back costs as one ahead, or null for a creature that does not go to both. */
export const timesOf = ([ahead, behind]: Price): number | null => (ahead && behind ? behind / ahead : null);
