/** What a recorded lesson is. `tools/swarm/zoo.ts` writes one for each house creature, and the room plays it back. */
import { frameOf } from '../core/body.ts';
import { groundOf, type Floor, type Ground } from '../core/ground.ts';
import { fingerprint } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';
import type { Body } from '../core/body.ts';
import type { Setup } from '../core/engine.ts';
import { FREE, STRENGTH, type Laid, type Limits } from '../core/world.ts';
import { hasBones, likeAnAnimal } from './house.ts';

export const LESSON = {
  /** The swarm that was trained, and the first creatures of it that are played back. */
  n: 1024, shown: 64, generations: 40, seed: 1,
  /** The generations that can be played back: close together while the swarm finds its feet, then further apart. */
  shows: [1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17, 19, 21, 25, 29, 33, 37, 40],
} as const;
/** What a lesson was recorded in: the room as built, the limits of an animal, or those of an animal that goes lame halfway. */
export type Kind = 'free' | 'animal' | 'lame';
export const KINDS: readonly Kind[] = ['free', 'animal', 'lame'];
/** To live like an animal is harder, so that lesson is as long as the runs behind the bars. */
export const ANIMAL = { generations: 60, shows: [1, 2, 3, 5, 7, 10, 13, 16, 20, 24, 28, 32, 36, 40, 45, 50, 55, 60] } as const;
/** The one creature that goes lame, in a lesson of twice the length: from this generation on one hind foot pushes no more. */
export const LAME = { id: 'hound', from: LESSON.generations + 1, generations: 2 * LESSON.generations, shows: [...LESSON.shows, 41, 42, 43, 45, 47, 49, 53, 57, 61, 65, 69, 73, 77, 80] } as const;
/** The setting that a creature is met in. */
export const homeOf = (id: string): Kind => (hasBones(id) ? 'animal' : 'free');
/** The lessons that are recorded for a house creature. One with bones has none of the room as built. */
export const recordedOf = (id: string): Kind[] => KINDS.filter((kind) => (kind === 'lame' ? id === LAME.id : kind === 'animal' || !hasBones(id)));
/** The name of its file, and of its champion. */
export const lessonId = (id: string, kind: Kind): string => (kind === 'free' ? id : `${id}_${kind}`);
/** A world without its floor, as a lesson keeps it. */
export interface StoredWorld { from: number; limits: Limits; pull?: readonly number[] }
export function worldsOf(body: Body, kind: Kind): StoredWorld[] {
  const limits = kind === 'free' ? FREE : likeAnAnimal(body.id), frame = frameOf(body);
  // The hindmost foot. Slack are the muscles that end in it.
  const foot = frame.y.reduce((least, y, p) => (y === 0 && (least < 0 || frame.x[p]! < frame.x[least]!) ? p : least), -1), pull = new Array<number>(frame.muscles).fill(STRENGTH.whole);
  frame.muscle.forEach((m, s) => { if (m >= 0 && (frame.a[s] === foot || frame.b[s] === foot)) pull[m] = STRENGTH.slack; });
  return kind === 'lame' ? [{ from: 1, limits }, { from: LAME.from, limits, pull }] : [{ from: 1, limits }];
}
/** The same on a floor, as an engine takes it. */
export const laid = (worlds: readonly StoredWorld[], ground: Ground): Laid[] => worlds.map(({ from, limits, pull }) => ({ from, ground, limits, pull: pull ? Float32Array.from(pull) : null }));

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
  /** Only in a lesson with limits: the worlds it learned in. Only in one of another length: the generations that can be played back. */
  worlds?: StoredWorld[]; shows?: number[];
  /** The middle brain that made each generation in `LESSON.shows`, as 32-bit numbers in base64. */
  middles: string[];
  /** For every floor, a fingerprint of the shown creatures' scores in each of those generations. */
  proofs: Record<string, string[]>;
}
export const setupOf = (body: Body, seed: number, floor: Floor = { kind: 'flat' }): Setup => ({ body, ground: groundOf(floor), brain: 'network', method: 'ars', n: LESSON.shown, seed });
/** The bits of a row of scores. Two devices that agree on it agree on every step. */
export const proofOf = (scores: Float32Array): string => fingerprint(scores);
