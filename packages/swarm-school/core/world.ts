/**
 * What a visitor may change while a swarm learns: the floor, the limits a creature lives under, how strong each of its
 * muscles is, what its walk is paid for, and how the swarm is taught. None of it is part of the spec, so none of it makes
 * a recorded run out of date.
 */
import type { Frame } from './body.ts';
import type { Ground } from './ground.ts';
import type { Level } from './hurdles.ts';
import { f32 } from './maths.ts';
import { pairKey, stream } from './rng.ts';
import { SPEC } from './spec.ts';

/**
 * The dials of the lesson itself. Each says how many times as much of something there is as in spec.ts, so that 1 is
 * the lesson as the room gives it.
 */
export interface Dials {
  /** The Froude number of the pace that is paid for. A run earns more than a walk only if it is paid for one. */
  pace: number;
  /** What each part of the costs counts for: work, holding on, hard landings, scuffed feet, shaking and haste. See `COSTS` in gait.ts. */
  work: number; hold: number; land: number; scuff: number; shake: number; rush: number;
  /** Strides in a second that the metronome beats. */
  beat: number;
  /** How far from rest the runs of a lesson start. */
  start: number;
  /** How much the brains of a swarm differ from its champion, and how large a step the champion takes after each generation. */
  noise: number; step: number;
}
/** What a creature lives under, which says nothing about what a good gait looks like, and the dials of its lesson. */
export interface Limits extends Dials {
  /**
   * How much energy comes back in a second, in body lengths at an energy per distance of 1, or null for energy without
   * end. A creature has a store of it, and one that spends more than comes back grows weak until it has rested.
   */
  energy: number | null;
  /** 0: unbreakable. 1: a fall ends the run, which is a point that is no foot touching the floor, and so does a broken frame, which is a triangle of bones that turns inside out. */
  fragility: 0 | 1;
  /** The world's gravity. A heavier world is the same thing to a muscle as a larger animal. */
  weight: number;
  /** Eight shoves a walk, at moments that a creature cannot know. */
  shoves: boolean;
  /** What the air leaves of a speed after a step. 1 is no air at all. */
  air: number;
  /** How much the joints rub: the share of the speed between two joined points, along their bone, that they lose in 0.004 seconds. Points with many springs share it out among them. */
  joints: number;
  /** How much of the floor's grip is left: 1 is all of it. */
  grip: number;
}
/** The world that a creature is met in: it can fall and break, its joints rub, and there is no air to hold it up. */
export const HOME: Limits = { energy: null, fragility: 1, weight: SPEC.world.gravity, shoves: false, air: 1, joints: 0.17, grip: 1, pace: 1, work: 1, hold: 1, land: 1, scuff: 1, shake: 1, rush: 1, beat: 1, start: 1, noise: 1, step: 1 };
export const LIMITS = Object.keys(HOME) as (keyof Limits)[];
export const alike = (a: Limits, b: Limits, of: readonly (keyof Limits)[] = LIMITS): boolean => of.every((k) => a[k] === b[k]);
export const isHome = (limits: Limits): boolean => alike(limits, HOME);
/** How strong a muscle can be made: whole, weak or slack. */
export const STRENGTH = { whole: 1, weak: f32(1 / 3), slack: 0 } as const;
/** Where each bar stops. */
export const STOPS = {
  energy: [null, 1.5, 0.8, 0.4, 0.2], weight: [7, SPEC.world.gravity, 17, 24, 34, 48], fragility: [0, 1],
  /** None, then air that takes speed at a rate of 0.2, 1, 2 and 5 a second. */
  air: [1, 0.99960008, 0.998001998667, 0.996007989344, 0.990049833749],
  joints: [0.17, 0.08, 0], grip: [1, 0.3, 0.1, 0.03],
} as const;
const PRICES = [0, 0.25, 0.5, 1, 2, 4, 8] as const;
/** And each dial. At 0.2 times these the paces are Froude numbers from a stroll to a gallop. */
export const DIALS = {
  pace: [0.25, 0.5, 1, 2.5, 5, 12.5], work: PRICES, hold: PRICES, land: PRICES, scuff: PRICES, shake: PRICES, rush: PRICES,
  beat: [0.5, 0.7, 1, 1.4, 2], start: [0, 0.5, 1, 1.5, 2], noise: [0.25, 0.5, 1, 2, 4], step: [0, 0.25, 0.5, 1, 2, 4],
} as const satisfies Record<keyof Dials, readonly number[]>;
export const TURNS = Object.keys(DIALS) as (keyof Dials)[];
/** A full store of energy, in body lengths at an energy per distance of 1, and the share of it below which the muscles grow weak. */
export const STORE = { lasts: 1, weak: 0.25 } as const;

export interface World {
  ground: Ground; limits: Limits;
  /** One strength for each muscle, from 0, slack, to 1, whole. Null when all of them are whole. */
  pull: Float32Array | null;
  /** How hard the hurdles and the bars are, which stand in place of the floor then. Null without any. */
  level?: Level | null;
}
export const worldOf = (ground: Ground, limits: Limits = HOME, pull: Float32Array | null = null, level: Level | null = null): World => ({ ground, limits, pull, level });
/** A world, and the first generation that lived in it. */
export interface Laid extends World { from: number }
export const worldAt = (worlds: readonly Laid[], generation: number): Laid | undefined => worlds.findLast((w) => w.from <= generation);

/** The numbers that the limits come down to for one body, in 32 bits. */
export interface Ends {
  /** The work that a full store of energy pays for, and what comes back in a step. */
  store: number; back: number;
  /** Whether each point is a foot. The other points may not touch the floor of a creature that can fall. */
  foot: Uint8Array;
}
/** What each spring rubs. Its lighter end decides, and a point shares its weight out among its springs, so that no light foot is shaken by it. */
export function rubOf({ a, b, springs, points, muscle, mass }: Frame, joints: number): Float32Array {
  const { dt, flesh } = SPEC.world, load = new Uint8Array(points); for (let s = 0; s < springs; s++) { load[a[s]!]!++; load[b[s]!]!++; }
  return Float32Array.from(a, (p, s) => (muscle[s]! < 0 ? joints : flesh) * (dt / 0.004) * Math.min(mass[p]! / load[p]!, mass[b[s]!]! / load[b[s]!]!));
}
export function endsOf(frame: Frame, { energy, fragility, weight }: Limits): Ends {
  const one = frame.points * weight * frame.length;
  return {
    store: energy === null ? Infinity : f32(STORE.lasts * one), back: energy === null ? Infinity : f32(energy * SPEC.world.dt * one),
    foot: Uint8Array.from(frame.y, (y) => (fragility === 0 || y === 0 ? 1 : 0)),
  };
}

/** Eight shoves: the step each one falls in, and the speed it gives. It tips the top of the body more than the bottom. */
export const SHOVE = { count: 8, first: 200, every: 440, within: 400, most: 0.6 } as const;
export interface Shoves { at: Uint32Array; push: Float32Array }
/** Everybody in a generation gets the same ones, so that a replay is exact. */
export function shovesOf(seed: number, generation: number): Shoves {
  // The key of a pair that no swarm has, so that a shove owes nothing to a brain's noise.
  const next = stream(pairKey(seed, generation, 0xffffffff)), { count, first, every, within, most } = SHOVE, { tick } = SPEC.world, at = new Uint32Array(count), push = new Float32Array(count);
  for (let i = 0; i < count; i++) { at[i] = tick * Math.floor((first + i * every + next() * within) / tick); push[i] = most * (next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * next()); }
  return { at, push };
}
