/**
 * What a visitor may change while a swarm learns: the floor, the limits a creature lives under, and how strong each of
 * its muscles is. None of it is part of the spec, so none of it makes a recorded run out of date.
 */
import type { Frame } from './body.ts';
import type { Ground } from './ground.ts';
import { f32 } from './maths.ts';
import { pairKey, stream } from './rng.ts';
import { SPEC } from './spec.ts';

/** A limit ends a creature's run, and its score is how far it had got. A limit never says what a good gait looks like. */
export interface Limits {
  /** How many body lengths the food lasts at an energy per distance of 1, or null for food without end. */
  food: number | null;
  /** 0: unbreakable. 1: a fall ends the run, which is a point that is no foot touching the floor. 2: a hard landing ends it too. */
  fragility: 0 | 1 | 2;
  /** The world's gravity. A heavier world is the same thing to a muscle as a larger animal. */
  weight: number;
  /** Four shoves a walk, at moments that a creature cannot know. */
  shoves: boolean;
}
/** As the room was built: nothing ends a run but its time. */
export const FREE: Limits = { food: null, fragility: 0, weight: SPEC.world.gravity, shoves: false };
export const isFree = ({ food, fragility, weight, shoves }: Limits): boolean => food === null && fragility === 0 && weight === SPEC.world.gravity && !shoves;
/** How strong a muscle can be made: whole, weak or slack. */
export const STRENGTH = { whole: 1, weak: f32(1 / 3), slack: 0 } as const;
/** Where each bar stops. */
export const STOPS = { food: [null, 32, 16, 8, 4], weight: [SPEC.world.gravity, 7, 12, 17, 24, 34, 48], fragility: [0, 1, 2] } as const;

export interface World {
  ground: Ground; limits: Limits;
  /** One strength for each muscle, from 0, slack, to 1, whole. Null when all of them are whole. */
  pull: Float32Array | null;
}
export const worldOf = (ground: Ground, limits: Limits = FREE, pull: Float32Array | null = null): World => ({ ground, limits, pull });
/** A world, and the first generation that lived in it. */
export interface Laid extends World { from: number }
export const worldAt = (worlds: readonly Laid[], generation: number): Laid | undefined => worlds.findLast((w) => w.from <= generation);

/** The numbers that the limits come down to for one body, in 32 bits. */
export interface Ends {
  /** The work after which the food is gone, and the square of the speed at which a landing is too hard: that of a drop of half the body's height. */
  tank: number; hard: number;
  /** Whether each point is a foot. The other points may not touch the floor of a creature that can fall. */
  foot: Uint8Array;
}
export function endsOf(frame: Frame, { food, fragility, weight }: Limits): Ends {
  return {
    tank: food === null ? Infinity : f32(food * frame.points * weight * frame.length), hard: fragility === 2 ? f32(weight * Math.max(...frame.y)) : Infinity,
    foot: Uint8Array.from(frame.y, (y) => (fragility === 0 || y === 0 ? 1 : 0)),
  };
}

/** Four shoves: the step each one falls in, and the speed it gives. It tips the top of the body more than the bottom. */
export const SHOVE = { count: 4, first: 100, every: 220, within: 200, most: 0.6 } as const;
export interface Shoves { at: Uint32Array; push: Float32Array }
/** Everybody in a generation gets the same four, so that a replay is exact. */
export function shovesOf(seed: number, generation: number): Shoves {
  // The key of a pair that no swarm has, so that a shove owes nothing to a brain's noise.
  const next = stream(pairKey(seed, generation, 0xffffffff)), { count, first, every, within, most } = SHOVE, { tick } = SPEC.world, at = new Uint32Array(count), push = new Float32Array(count);
  for (let i = 0; i < count; i++) { at[i] = tick * Math.floor((first + i * every + next() * within) / tick); push[i] = most * (next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * next()); }
  return { at, push };
}
