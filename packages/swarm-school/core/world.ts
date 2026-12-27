/**
 * What a visitor may change while a swarm learns: the floor, the limits a creature lives under, and how strong each of
 * its muscles is. None of it is part of the spec, so none of it makes a recorded run out of date.
 */
import type { Frame } from './body.ts';
import type { Ground } from './ground.ts';
import { f32 } from './maths.ts';
import { pairKey, stream } from './rng.ts';
import { SPEC } from './spec.ts';

/** What a creature lives under. None of it says what a good gait looks like. */
export interface Limits {
  /**
   * How much energy comes back in a second, in body lengths at an energy per distance of 1, or null for energy without
   * end. A creature has a store of it, and one that spends more than comes back grows weak until it has rested.
   */
  energy: number | null;
  /** 0: unbreakable. 1: a fall ends the run, which is a point that is no foot touching the floor. 2: a hard landing ends it too. */
  fragility: 0 | 1 | 2;
  /** The world's gravity. A heavier world is the same thing to a muscle as a larger animal. */
  weight: number;
  /** Four shoves a walk, at moments that a creature cannot know. */
  shoves: boolean;
  /** What the air leaves of a speed after a step. 1 is no air at all. */
  air: number;
  /** How much the joints rub: the share of the speed between two joined points, along their spring, that each of them loses in a step. Points with many springs share it out among them. */
  joints: number;
  /** How much of the floor's grip is left: 1 is all of it. */
  grip: number;
}
/** As the room was built: nothing ends a run but its time. */
export const FREE: Limits = { energy: null, fragility: 0, weight: SPEC.world.gravity, shoves: false, air: SPEC.world.drag, joints: 0, grip: 1 };
export const LIMITS = Object.keys(FREE) as (keyof Limits)[];
export const alike = (a: Limits, b: Limits): boolean => LIMITS.every((k) => a[k] === b[k]);
export const isFree = (limits: Limits): boolean => alike(limits, FREE);
/** How strong a muscle can be made: whole, weak or slack. */
export const STRENGTH = { whole: 1, weak: f32(1 / 3), slack: 0 } as const;
/** Where each bar stops. */
export const STOPS = {
  energy: [null, 3, 1.5, 1, 0.5], weight: [SPEC.world.gravity, 7, 12, 17, 24, 34, 48], fragility: [0, 1, 2],
  /** As built, which takes speed at a rate of 5 a second, then at 2, 1 and 0.2 a second, and none. */
  air: [SPEC.world.drag, 0.9920319148370607, 0.9960079893439915, 0.9992003199146837, 1],
  joints: [0, 0.1, 0.2], grip: [1, 0.3, 0.1, 0.03],
} as const;
/** A full store of energy, in body lengths at an energy per distance of 1, and the share of it below which the muscles grow weak. */
export const STORE = { lasts: 2, weak: 0.25 } as const;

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
  /** The work that a full store of energy pays for, and what comes back in a step. */
  store: number; back: number;
  /** The square of the speed at which a landing is too hard: that of a drop of half the body's height. */
  hard: number;
  /** Whether each point is a foot. The other points may not touch the floor of a creature that can fall. */
  foot: Uint8Array;
}
/** What each spring rubs. Shared out by the point that holds the most springs, so that no body is shaken apart by it. */
export function rubOf({ a, b, springs, points }: Frame, joints: number): Float32Array {
  const load = new Uint8Array(points); for (let s = 0; s < springs; s++) { load[a[s]!]!++; load[b[s]!]!++; }
  return Float32Array.from(a, (_, s) => joints / Math.max(load[a[s]!]!, load[b[s]!]!));
}
export function endsOf(frame: Frame, { energy, fragility, weight }: Limits): Ends {
  const one = frame.points * weight * frame.length;
  return {
    store: energy === null ? Infinity : f32(STORE.lasts * one), back: energy === null ? Infinity : f32(energy * SPEC.world.dt * one), hard: fragility === 2 ? f32(weight * Math.max(...frame.y)) : Infinity,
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
