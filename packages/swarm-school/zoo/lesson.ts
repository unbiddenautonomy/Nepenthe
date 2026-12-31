/** What a recorded lesson is. `tools/swarm/zoo.ts` writes one for each house creature, and the room plays it back. */
import { frameOf } from '../core/body.ts';
import { HURDLES, type Level } from '../core/hurdles.ts';
import { groundOf, type Floor, type Ground } from '../core/ground.ts';
import { fingerprint } from '../core/rng.ts';
import { SPEC } from '../core/spec.ts';
import type { Body } from '../core/body.ts';
import type { Setup } from '../core/engine.ts';
import { HOME, STRENGTH, worldAt, type Laid, type Limits } from '../core/world.ts';

export const LESSON = {
  /** The swarm that was trained, and the first creatures of it that are played back. */
  n: 512, shown: 64, generations: 220,
  /** The generations that can be played back: close together while the swarm finds its feet, then further apart. */
  shows: [1, 2, 3, 5, 7, 10, 14, 20, 28, 40, 55, 75, 100, 130, 170, 220],
} as const;
/** What a lesson was recorded in: the world that every creature is met in, the same for one that goes lame on the way, or a course of hurdles and bars. */
export type Kind = 'home' | 'lame' | 'course';
export const KINDS: readonly Kind[] = ['home', 'lame', 'course'];
/** The one creature that goes lame, in a longer lesson: from this generation on one hind foot pushes no more. */
export const LAME = { id: 'hound', from: LESSON.generations + 1, generations: LESSON.generations + 100, shows: [...LESSON.shows, ...[1, 2, 3, 5, 8, 13, 20, 35, 65, 100].map((g) => LESSON.generations + g)] } as const;
/** The one with a recorded lesson on a course: it walks first, and then things stand in its way. */
export const HURDLED = { id: 'hound', generations: HURDLES.lesson.generations, shows: [1, 3, 6, 12, 25, 45, 60, 61, 64, 70, 80, 95, 115, 140, 170, 210, 260, 340] } as const;
/** The creatures with a lesson that not every creature has. */
const ONLY: Partial<Record<Kind, string>> = { lame: LAME.id, course: 'nobody, until the hurdles are taught again on the new walk' };
/** The lessons that are recorded for a house creature. */
export const recordedOf = (id: string): Kind[] => KINDS.filter((kind) => !ONLY[kind] || id === ONLY[kind]);
/** The name of its file, and of its champion. */
export const lessonId = (id: string, kind: Kind): string => (kind === 'home' ? id : `${id}_${kind}`);
/** A world without its floor, as a lesson keeps it: only what is not as at home. */
export interface StoredWorld { from: number; limits: Partial<Limits>; pull?: readonly number[] }
/** From which generation on hurdles were how high and bars how low. */
export interface StoredLevel extends Level { from: number }
export function worldsOf(body: Body, kind: Kind): StoredWorld[] {
  const limits = {}, frame = frameOf(body);
  // The hindmost foot. Slack are the muscles that end in it.
  const foot = frame.y.reduce((least, y, p) => (y === 0 && (least < 0 || frame.x[p]! < frame.x[least]!) ? p : least), -1), pull = new Array<number>(frame.muscles).fill(STRENGTH.whole);
  frame.muscle.forEach((m, s) => { if (m >= 0 && (frame.a[s] === foot || frame.b[s] === foot)) pull[m] = STRENGTH.slack; });
  return kind === 'lame' ? [{ from: 1, limits }, { from: LAME.from, limits, pull }] : [{ from: 1, limits }];
}
/** The same on a floor, as an engine takes it. */
export function laid(worlds: readonly StoredWorld[], ground: Ground, levels: readonly StoredLevel[] = []): Laid[] {
  const all: Laid[] = worlds.map(({ from, limits, pull }) => ({ from, ground, limits: { ...HOME, ...limits }, pull: pull ? Float32Array.from(pull) : null }));
  return [...all, ...levels.map(({ from, up, under }) => ({ ...worldAt(all, from)!, from, level: { up, under } }))];
}

/** Every floor the room can lay, so that a lesson is proven on each one. */
export const EVERY_FLOOR: readonly Floor[] = [{ kind: 'flat' }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }, ...Array.from({ length: 2 * SPEC.floor.steepest + 1 }, (_, i) => ({ kind: 'tilt', degrees: i - SPEC.floor.steepest }) as const)];
/** A floor's name in a record. */
export const floorName = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `tilt${degrees}` : kind);

export interface StoredLesson {
  /** The format, 3. */
  v: number;
  /** The world it was recorded in, and the day. */
  spec: string; recorded: string;
  body: string; n: number; seed: number;
  /** One value a generation: the pace that the champion kept up, the middle one of the swarm and the best, the share that walked, what the champion's walk cost, and how much such costs counted. */
  champion: number[]; median: number[]; best: number[]; walking: number[]; cost: number[]; price: number[];
  /** How far the champion came in the exam after each generation, and on how many starts it stayed up. */
  lengths: number[]; upright: number[];
  /** Only for one on a course: how high it climbed and how low it ducked in that exam, in its own heights, and how hard the course was. */
  climbs?: number[]; ducks?: number[]; levels?: StoredLevel[];
  /** The first generation that left a good walker. */
  reached: number | null;
  /** The worlds that it learned in, and the generations that can be played back. */
  worlds: StoredWorld[]; shows: number[];
  /** The middle brain that made each of those generations, as 32-bit numbers in base64. */
  middles: string[];
  /** For every floor, a fingerprint of the shown creatures' scores in each of those generations. */
  proofs: Record<string, string[]>;
}
export const setupOf = (body: Body, seed: number, floor: Floor = { kind: 'flat' }): Setup => ({ body, ground: groundOf(floor), brain: 'network', method: 'ars', n: LESSON.shown, seed });
/** The bits of what each creature came to, how far and at what cost. Two devices that agree on it agree on every step. */
export const proofOf = (tallies: Float32Array): string => fingerprint(tallies);
