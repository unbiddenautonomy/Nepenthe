/**
 * The big tables: every constant of theirs in one place. The fingertip and the rubbing are the small table's own, and
 * so are the sizes of the thali, the spoon and the tumbler. A length of 1 is still the small table's width, so a table
 * for four is 2 by 2. A katori is a small bowl.
 */
import { SPEC } from '../spec.ts';

export const KINDS = ['thali', 'katori', 'spoon', 'tumbler'] as const;
export type Kind = (typeof KINDS)[number];

export const FEAST = {
  edition: 1,
  /** The most things, outlines and walls that a table can hold. */
  most: { things: 40, outlines: 40, walls: 24 },
  thali: { radius: SPEC.thali.radius, mass: SPEC.thali.mass, done: 0.02 },
  katori: { radius: 0.05, mass: 0.4, done: 0.02 },
  spoon: { ...SPEC.spoon, done: SPEC.success.spoon },
  tumbler: { radius: SPEC.tumbler.radius, mass: SPEC.tumbler.mass, tip: SPEC.tumbler.tip, done: 0.02 },
  /** Close enough to leave a thing alone: while the fingertip is still beside it, and once it has gone. The planner goes by this, and the policy is told. It is a little stricter than what counts as in place. */
  enough: { thali: [0.009, 0.017], katori: [0.009, 0.017], tumbler: [0.01, 0.017], spoon: [0.018, 0.021], beside: 0.015 },
  /** How many moves in a row everything has to stay in place. */
  hold: SPEC.success.hold,
  /** A place at the table, as the person sitting there sees it: the thali's middle is this far in from the edge, and the others are to its side and further in. */
  place: { edge: 0.3, katori: [-0.17, 0.15], tumbler: [0.13, 0.2], spoon: [0.185, -0.01] },
  /** How far apart things start, and how far from the edge. And how far each has to go at least. */
  layout: { clear: 0.035, tumbler: 0.055, edge: 0.08, journey: 0.16 },
} as const;
