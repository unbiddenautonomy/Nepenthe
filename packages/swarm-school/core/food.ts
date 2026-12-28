/**
 * Food and hunger, for a creature that has to eat. It gets two more senses, a store that nothing fills but food, and a
 * goal with hunger in it. Like the limits in world.ts, none of this is part of the spec: a creature that does not eat
 * is worked out as it always was, to the bit.
 */
import type { Frame } from './body.ts';
import { f32 } from './maths.ts';
import { pairKey, pcg } from './rng.ts';
import { SPEC, specText } from './spec.ts';

const { dt, tick } = SPEC.world, ticks = (seconds: number) => Math.round(seconds / (dt * tick));
export const FOOD = {
  /** How full the store is, then where the food lies. */
  senses: 2,
  /** What a store holds, how much of it is there at the start, what a piece of food gives, and what being alive costs in a second. All but the second in body lengths at an energy per distance of 1. */
  store: 12, starts: 0.4, meal: 6, alive: 0.2,
  /** How far a piece lies from the creature's middle, ahead or behind with an even chance, and how near the middle has to come to eat it, all in body lengths. */
  nearest: 0.6, within: 0.6, reach: 0.25,
  /** The ticks from a meal to the next piece, and those after which a piece that nobody takes is gone. */
  next: ticks(2), stays: ticks(6),
  /** The goal is the distance ahead, minus this many body lengths a second times the square of how empty the store is. */
  hunger: 2,
  /** A lesson in life, in generations and in steps to a run. */
  lesson: { generations: 200, steps: 3000 },
  /** Its first generations are practice: a full store, this much that comes back in a second, and food at once. What counts is the way toward the food, and this much for each piece. */
  practice: { generations: 80, steps: SPEC.world.episode, back: 1.5, next: ticks(0.2), piece: 0.5 },
  /** The steps in its exam, which a champion passes if it eats this share of the food behind it, and of the food ahead. */
  exam: { steps: 12_000, share: 0.5 },
} as const;

/**
 * The senses that keep a scale of their own. How full a store is and where food lies are between -1 and 1 already. On
 * the scale of what a champion has felt so far, a store that was full all through practice is a sense that never moved,
 * and the first hungry creature would feel it blown up a hundred times.
 */
export const ownOf = ({ eats }: Pick<Frame, 'eats'>): number => (eats ? FOOD.senses : 0);

/** The spec with all of this added, for the fingerprint of a record of creatures that eat. */
export const foodText = (): string => specText() + JSON.stringify(FOOD);

/** The food of one run. Everybody in a generation gets the same, so that a replay is exact. */
export interface Course { key: number; practice: boolean }
/** The key of a pair that no swarm has, and that the shoves do not have either. */
export const courseOf = (seed: number, generation: number): Course => ({ key: pairKey(seed, generation, 0xfffffffe), practice: generation <= FOOD.practice.generations });
/** The steps in a run of this generation. */
export const stepsIn = (eats: boolean | undefined, generation: number): number => (!eats ? SPEC.world.episode : generation <= FOOD.practice.generations ? FOOD.practice.steps : FOOD.lesson.steps);

/** On which side of the creature piece `n` falls, and how many body lengths from its middle. */
export function pieceOf(key: number, n: number): { side: 1 | -1; far: number } {
  const dice = pcg((key + n) >>> 0);
  return { side: dice & 1 ? -1 : 1, far: f32(f32(FOOD.nearest) + f32(f32(FOOD.within) * f32((dice >>> 8) / 16777216))) };
}

/** What the store comes to for one body, in 32 bits: what it holds, what comes back in a step, what a piece gives, what is gone from it at the start, and the ticks to the next piece. */
export interface Meals { store: number; back: number; meal: number; gone: number; next: number }
export function mealsOf({ points, length }: Frame, weight: number, practice: boolean): Meals {
  const one = points * weight * length, { store, starts, meal, alive, next } = FOOD;
  return { store: f32(store * one), back: f32(((practice ? FOOD.practice.back : 0) - alive) * dt * one), meal: f32(meal * one), gone: practice ? 0 : f32((1 - starts) * store * one), next: practice ? FOOD.practice.next : next };
}
/** What a tick of an empty store costs, and what a piece counts for in practice, in body lengths. */
export const PRICE = { tick: f32(FOOD.hunger * dt * tick), piece: FOOD.practice.piece, reach: FOOD.reach } as const;
