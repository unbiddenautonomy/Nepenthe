/**
 * What a run is worth. While a creature walks it earns its pace, up to that of an unhurried walk, and its engine adds up
 * what that costs its body. Here the two become the one number that a swarm learns from. No engine needs it, so it is
 * worked out in full precision, once for each generation.
 */
import type { Frame } from './body.ts';
import { f32, leftAfter } from './maths.ts';
import { SPEC } from './spec.ts';
import { HOME, type Limits } from './world.ts';

const { pay: PAY, world: { dt, tick, episode, gravity } } = SPEC;
/** What an engine tells about each creature: body lengths moved, the pace it earned and what that cost it, both added up over its ticks, and the ticks until its run ended. */
export const TALLY = { lengths: 0, paid: 1, cost: 2, alive: 3, size: 4 } as const;
/** The speed of an unhurried walk, whose square is a fifth of gravity times the height of the hip, or that of another Froude number, so many times as high. */
export const paceOf = ({ hip }: Pick<Frame, 'hip'>, weight: number = gravity, times = 1): number => Math.sqrt(PAY.pace * times * weight * hip);

/** What a tick adds up with, in 32 bits. The shaders and the fast lanes get the same numbers. */
export interface Rates {
  /** One over the pace. The share of the evened-out speed that a tick keeps, and the share that is new. One over the seconds in a tick. */
  pace: number; keeps: number; adds: number; often: number;
  /** One over the body's weight, for the force of a muscle, and over its weight times the seconds in a tick, for a foot. */
  force: number; load: number;
  energy: number; effort: number; landing: number; shake: number; haste: number; scuff: number; bears: number;
}
/**
 * A creature that is paid for a run pays for its way as a walker does. What comes of hard pushes and quick turns is held
 * against that pace instead, for it grows with the square of the speed, as the Froude number does.
 */
export function ratesOf(frame: Pick<Frame, 'hip' | 'points'>, { weight, pace: times, work, hold, land, scuff, shake, rush }: Limits = HOME): Rates {
  const pace = paceOf(frame, weight, times), seconds = dt * tick, heavy = frame.points * weight, keeps = f32(leftAfter(seconds / PAY.even)), used = 1 / (heavy * paceOf(frame, weight, Math.min(1, times)) * seconds);
  const eased = 1 / Math.max(1, times);
  return {
    pace: f32(1 / pace), keeps, adds: f32(1 - keeps), often: f32(1 / seconds), force: f32(1 / heavy), load: f32(1 / (heavy * seconds)), energy: f32(work * PAY.energy * used), effort: f32((eased * hold * PAY.effort) / tick), landing: f32(eased * land * PAY.landing), shake: f32(eased * shake * PAY.shake),
    haste: f32((eased * rush * PAY.haste * frame.hip) / (weight * seconds * seconds)), scuff: f32(scuff * PAY.scuff * used), bears: f32(PAY.bears),
  };
}

/** What each run cost, for a walk as far as it should have been: a creature that is slow pays the same costs over less way. */
export function costsOf(frame: Pick<Frame, 'hip' | 'length'>, tallies: Float32Array, limits: Pick<Limits, 'weight' | 'pace'> = HOME): Float32Array {
  const pace = paceOf(frame, limits.weight, Math.min(1, limits.pace)), most = Math.sqrt(Math.max(1, limits.pace)), costs = new Float32Array(tallies.length / TALLY.size);
  for (let i = 0; i < costs.length; i++) {
    const at = i * TALLY.size, ticks = Math.max(1, tallies[at + TALLY.alive]!), speed = (tallies[at + TALLY.lengths]! * frame.length) / (ticks * dt * tick), cost = tallies[at + TALLY.cost]! / ticks / Math.max(PAY.least, Math.min(most, speed / pace));
    costs[i] = cost >= 0 ? cost : 0;
  }
  return costs;
}
const middleOf = (numbers: Float32Array): number => { const sorted = numbers.slice().sort(), half = sorted.length >> 1; return (sorted[half - 1]! + sorted[half]!) / 2; };
/**
 * How much of the costs counts in a generation. They grow with the walk: nothing while the swarm lies still, and in full
 * once its middle one keeps the pace that the exam asks for. So a swarm that has yet to learn is not taught to lie still,
 * one that creeps is not taught to creep softly, and one that learns to walk learns to walk softly from its first steps.
 * A gait that is rough by then stays rough. Nor do they ever count so much that the middle one would better lie still.
 */
export function priceOf(costs: Float32Array, paces: Float32Array): number {
  const walks = Math.max(0, Math.min(1, middleOf(paces) / SPEC.exam.pace)), middle = middleOf(costs);
  return walks * (middle > 0 ? Math.min(1, PAY.most / middle) : 1);
}
/** What is left of a run's pay: close to e to the power of minus its costs. */
const left = (cost: number): number => { let share = 1 / (1 + cost / 8); share *= share; share *= share; return share * share; };
/** The share of all it could have earned that a creature earned, costs left out. */
export const earned = (tallies: Float32Array, creature: number, steps: number = episode): number => (tallies[creature * TALLY.size + TALLY.paid]! * tick) / steps;
/** What every run is worth. The number is what a swarm learns from, and nobody else needs it. */
export function worthOf(tallies: Float32Array, costs: Float32Array, price: number, steps: number = episode): Float32Array {
  return Float32Array.from(costs, (cost, i) => { const pay = earned(tallies, i, steps); return Number.isFinite(pay) ? pay * left(price * cost) : 0; });
}
