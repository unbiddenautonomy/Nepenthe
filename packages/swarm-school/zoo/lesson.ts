/** What a recorded lesson is. `tools/swarm/zoo.ts` writes one for each house creature, and the room plays it back. */
import type { Floor } from '../core/ground.ts';
import { groundOf } from '../core/ground.ts';
import { fingerprint } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';
import type { Body } from '../core/body.ts';
import type { Setup } from '../core/engine.ts';

export const LESSON = {
  /** The swarm that was trained, and the first creatures of it that are played back. */
  n: 1024, shown: 64, generations: 40, seed: 1,
  /** The generations that can be played back: close together while the swarm finds its feet, then further apart. */
  shows: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19, 21, 25, 29, 33, 37, 40],
} as const;
/** Every floor the room can lay, so that a lesson is proven on each one. */
export const EVERY_FLOOR: readonly Floor[] = [{ kind: 'flat' }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }, ...Array.from({ length: 2 * SPEC.floor.steepest + 1 }, (_, i) => ({ kind: 'tilt', degrees: i - SPEC.floor.steepest }) as const)];
/** A floor's name in a record. */
export const floorName = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `tilt${degrees}` : kind);

export interface StoredLesson {
  /** The format, 1. */
  v: number;
  /** The world it was recorded in, and the day. */
  spec: string; recorded: string;
  body: string; n: number; seed: number;
  /** One value a generation: the champion's score, the middle of the swarm, the best of it, and the share that walked. */
  champion: number[]; median: number[]; best: number[]; walking: number[];
  /** The first generation where half the swarm walked. */
  reached: number | null;
  /** The middle brain that made each generation in `LESSON.shows`, as 32-bit numbers in base64. */
  middles: string[];
  /** For every floor, a fingerprint of the shown creatures' scores in each of those generations. */
  proofs: Record<string, string[]>;
}
export const setupOf = (body: Body, seed: number, floor: Floor = { kind: 'flat' }): Setup => ({ body, ground: groundOf(floor), brain: 'network', method: 'es', n: LESSON.shown, seed });
/** The bits of a row of scores. Two devices that agree on it agree on every step. */
export const proofOf = (scores: Float32Array): string => fingerprint(scores);
