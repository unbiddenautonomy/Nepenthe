/** What a recorded lesson is. `tools/swarm/zoo.ts` writes one for each house creature, and the room plays it back. */
import { frameOf } from '../core/body.ts';
import { FOOD } from '../core/food.ts';
import { HURDLES, type Level } from '../core/hurdles.ts';
import { groundOf, type Floor, type Ground } from '../core/ground.ts';
import { fingerprint } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';
import type { Body } from '../core/body.ts';
import type { Setup } from '../core/engine.ts';
import { FREE, STRENGTH, worldAt, type Laid, type Limits } from '../core/world.ts';
import { hasBones, likeAnAnimal } from './house.ts';

export const LESSON = {
  /** The swarm that was trained, and the first creatures of it that are played back. */
  n: 512, shown: 64, generations: 60,
  /** The generations that can be played back: close together while the swarm finds its feet, then further apart. */
  shows: [1, 2, 3, 5, 7, 10, 14, 19, 26, 35, 46, 60],
} as const;
/** What a lesson was recorded in: the room as built, the limits of an animal, those of an animal that goes lame halfway, those of one that has to eat, or a course of hurdles and bars. */
export type Kind = 'free' | 'animal' | 'lame' | 'food' | 'course';
export const KINDS: readonly Kind[] = ['free', 'animal', 'lame', 'food', 'course'];
/** The one creature that goes lame, in a longer lesson: from this generation on one hind foot pushes no more. */
export const LAME = { id: 'hound', from: LESSON.generations + 1, generations: 100, shows: [...LESSON.shows, 61, 62, 63, 65, 68, 72, 78, 88, 100] } as const;
/** The one creature with a recorded lesson in finding food, and the generations of it that can be played back: in practice, and then in life. */
export const HUNGRY = { id: 'hound', generations: FOOD.lesson.generations, shows: [1, 3, 6, 10, 16, 26, 40, 60, 80, 81, 84, 90, 100, 120, 150, 200, 260, 320] } as const;
/** The one with a recorded lesson on a course: it walks first, and then things stand in its way. */
export const HURDLED = { id: 'hound', generations: HURDLES.lesson.generations, shows: [1, 3, 6, 12, 25, 45, 60, 61, 64, 70, 80, 95, 115, 140, 170, 210, 260, 340] } as const;
/** The creatures with a lesson that not every creature has. */
const ONLY: Partial<Record<Kind, string>> = { lame: LAME.id, food: HUNGRY.id, course: HURDLED.id };
/** The setting that a creature is met in. */
export const homeOf = (id: string): Kind => (hasBones(id) ? 'animal' : 'free');
/** The lessons that are recorded for a house creature. One with bones has none of the room as built. */
export const recordedOf = (id: string): Kind[] => KINDS.filter((kind) => (ONLY[kind] ? id === ONLY[kind] : kind === 'animal' || !hasBones(id)));
/** The name of its file, and of its champion. */
export const lessonId = (id: string, kind: Kind): string => (kind === 'free' ? id : `${id}_${kind}`);
/** A world without its floor, as a lesson keeps it. */
export interface StoredWorld { from: number; limits: Limits; pull?: readonly number[] }
/** From which generation on hurdles were how high and bars how low. */
export interface StoredLevel extends Level { from: number }
export function worldsOf(body: Body, kind: Kind): StoredWorld[] {
  const limits = kind === 'free' ? FREE : likeAnAnimal(body.id), frame = frameOf(body);
  // The hindmost foot. Slack are the muscles that end in it.
  const foot = frame.y.reduce((least, y, p) => (y === 0 && (least < 0 || frame.x[p]! < frame.x[least]!) ? p : least), -1), pull = new Array<number>(frame.muscles).fill(STRENGTH.whole);
  frame.muscle.forEach((m, s) => { if (m >= 0 && (frame.a[s] === foot || frame.b[s] === foot)) pull[m] = STRENGTH.slack; });
  return kind === 'lame' ? [{ from: 1, limits }, { from: LAME.from, limits, pull }] : [{ from: 1, limits }];
}
/** The same on a floor, as an engine takes it. */
export function laid(worlds: readonly StoredWorld[], ground: Ground, levels: readonly StoredLevel[] = []): Laid[] {
  const all: Laid[] = worlds.map(({ from, limits, pull }) => ({ from, ground, limits, pull: pull ? Float32Array.from(pull) : null }));
  return [...all, ...levels.map(({ from, up, under }) => ({ ...worldAt(all, from)!, from, level: { up, under } }))];
}

/** Every floor the room can lay, so that a lesson is proven on each one. */
export const EVERY_FLOOR: readonly Floor[] = [{ kind: 'flat' }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }, ...Array.from({ length: 2 * SPEC.floor.steepest + 1 }, (_, i) => ({ kind: 'tilt', degrees: i - SPEC.floor.steepest }) as const)];
/** A floor's name in a record. */
export const floorName = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `tilt${degrees}` : kind);

export interface StoredLesson {
  /** The format, 2. */
  v: number;
  /** The world it was recorded in, and the day. */
  spec: string; recorded: string;
  body: string; n: number; seed: number;
  /** One value a generation: the champion's score, the middle of the swarm, the best of it, and the share that walked. */
  champion: number[]; median: number[]; best: number[]; walking: number[];
  /** How far the champion came in the exam after each generation, and on how many starts it stayed up. */
  lengths: number[]; upright: number[];
  /** Only for a creature that eats: the shares of the food ahead of it and behind it that the champion took in that exam. */
  ahead?: number[]; behind?: number[];
  /** Only for one on a course: how high it climbed and how low it ducked in that exam, in its own heights, and how hard the course was. */
  climbs?: number[]; ducks?: number[]; levels?: StoredLevel[];
  /** The first generation that left a good walker. */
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
