/**
 * The whole table as 42 numbers in one array. Copying the array is a snapshot, which is how the planner looks ahead,
 * how a visitor winds back, and how two devices are compared: the fingerprint is a hash of its exact bits.
 */
import { fingerprint } from './rng.ts';

export type World = Float64Array;
export type Body = 'thali' | 'spoon' | 'tumbler';

/** Where each number is. */
export const AT = {
  step: 0,
  /** How many moves in a row everything has been in its outline. */
  held: 1,
  finger: 2, fingerSpeed: 4, target: 6,
  thali: 8, spoon: 16, tumbler: 24,
  tipped: 32,
  /** The largest push the tumbler took in the last step. */
  push: 33,
  /** The outlines: the thali's x and y, then the spoon's x, y, cosine and sine. */
  thaliGoal: 34, spoonGoal: 36,
  /** How far each object was from its outline when the episode began. */
  thaliFar: 40, spoonFar: 41,
} as const;
export const SIZE = 42;

/** The numbers of one object, counted from its place above. The bowl of the spoon is at the end that its cosine and sine point to. */
export const PART = { present: 0, x: 1, y: 2, cos: 3, sin: 4, vx: 5, vy: 6, spin: 7 } as const;

/** The bodies in the order the engine counts them. The fingertip is 0. */
export const BODIES = ['finger', 'thali', 'spoon', 'tumbler'] as const;
export const placeOf = (body: Body): number => AT[body];

export const blank = (): World => new Float64Array(SIZE);
export const snapshot = (world: World): World => world.slice();
export const restore = (world: World, from: World): void => world.set(from);
export const fingerprintOf = (world: World): string => fingerprint(world);

export const present = (w: World, body: Body): boolean => w[AT[body]] === 1;
export function put(w: World, body: Body, x: number, y: number, cos = 1, sin = 0): void {
  const at = AT[body];
  w[at] = 1; w[at + PART.x] = x; w[at + PART.y] = y; w[at + PART.cos] = cos; w[at + PART.sin] = sin;
  w[at + PART.vx] = 0; w[at + PART.vy] = 0; w[at + PART.spin] = 0;
}
