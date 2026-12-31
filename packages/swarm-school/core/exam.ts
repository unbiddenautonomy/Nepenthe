/**
 * The exam that shows whether a champion is a good walker. It gets starts that no swarm ever had, and walks for
 * longer than any test lasts: a brain that only knows the starts it learned from falls over here. The starts are the
 * same for everybody.
 */
import type { Frame } from './body.ts';
import { HURDLES, type Kind, type Thing, type Tries } from './hurdles.ts';
import { pairKey } from './rng.ts';
import { paceOf } from './pay.ts';
import { MARK, marksAt, score, stride } from './sim.ts';
import { SPEC } from './spec.ts';
import { setOut } from './start.ts';
import type { Limits, World } from './world.ts';

export const { exam: EXAM } = SPEC;
/** The seed of the starts. No lesson uses it. */
const STARTS = 0x5ca1e;

/** Puts a creature at one of the starts of the exam. */
export const begin = (frame: Frame, state: Float32Array, creature: number, start = creature, limits?: Limits): void => setOut(frame, state, creature, { key: pairKey(STARTS, 0, start), hard: 1 }, limits, 'exam');
/** The world that the exam is held in: the creature's own, and nobody shoves. */
export const examWorld = (world: World): World => ({ ...world, limits: { ...world.limits, shoves: false } });

export interface Exam {
  /** How many of the starts ended with the creature still on its feet, the body lengths that the middle one came to, and what share of the pace of an unhurried walk that is. */
  upright: number; lengths: number; pace: number;
  /** For one on a course, how high a hurdle it gets over and how low a bar it gets under on average, in its own heights. */
  past?: { climbs: number; ducks: number };
}
/** The same in words. The room says it under its graph, on the Card and on the Board. */
export const EXAM_IS = `In the exam a champion walks for ${EXAM.steps * SPEC.world.dt} seconds from each of ${EXAM.starts} starts that no swarm has had: already moving, and at any moment of its beat. A good walker is still up at the end in ${Math.ceil(EXAM.upright * EXAM.starts)} of them, and in the middle one it keeps up ${100 * EXAM.pace}% or more of the pace of an animal of its height that walks without hurry.`;
/** The body lengths that such a pace comes to in an exam, and those that a good walker goes. */
export const lengthsAt = (frame: Pick<Frame, 'hip' | 'length'>, weight?: number, pace: number = EXAM.pace): number => (pace * paceOf(frame, weight) * EXAM.steps * SPEC.world.dt) / frame.length;
/** An exam whose lengths are known, with the pace that they stand for. */
export const gradeOf = (frame: Pick<Frame, 'hip' | 'length'>, { upright, lengths }: Pick<Exam, 'upright' | 'lengths'>, weight?: number): Exam => ({ upright, lengths, pace: lengths / lengthsAt(frame, weight, 1) });
export const passes = ({ upright, pace, past }: Pick<Exam, 'upright' | 'pace' | 'past'>): boolean => (past ? past.climbs >= HURDLES.good.up && past.ducks <= HURDLES.good.under : upright >= EXAM.upright * EXAM.starts && pace >= EXAM.pace);
/** What the starts came to, once all of them have been walked. */
export function mark(frame: Frame, state: Float32Array, weight?: number): Exam {
  const over = marksAt(frame) + MARK.over, went = Float32Array.from({ length: EXAM.starts }, (_, i) => score(frame, state, i)).sort(), half = EXAM.starts / 2; let upright = 0;
  for (let i = 0; i < EXAM.starts; i++) if (!state[i * stride(frame) + over]) upright++;
  return gradeOf(frame, { upright, lengths: (went[half - 1]! + went[half]!) / 2 }, weight);
}

/**
 * The exam on a course. Hurdles of one height stand on two courses that nobody practised, and the champion walks each of
 * them from sixteen starts. The share of them that it gets past, added up over all heights, is the height that it gets
 * past on average. The same goes for bars.
 */
const { courses, starts: PACES, apart, highest, lowest } = HURDLES.exam, tenths = (n: number) => Math.round(n / apart);
export const examCourse = (k: number): number => pairKey(STARTS, 2, k);
/** The course on which the champion tries out a level in the middle of a lesson. */
export const trialCourse = (seed: number, generation: number, k: number): number => pairKey(seed, generation, 0xfffffff0 + k);
/** `share` tells how much of one kind of thing it gets past at one height. It is asked for ever harder ones until two in a row are too much. */
export function heightsOf(share: (kind: Kind, height: number) => number): { climbs: number; ducks: number } {
  const sum = (kind: Kind, heights: number[]) => { let all = 0, none = 0; for (const h of heights) { const got = share(kind, h); all += got; none = got ? 0 : none + 1; if (none === 2) break; } return all * apart; };
  const up = Array.from({ length: tenths(highest) }, (_, i) => (i + 1) * apart), down = Array.from({ length: tenths(EASY - lowest) + 1 }, (_, i) => EASY - i * apart);
  return { climbs: sum('hurdle', up), ducks: EASY + apart / 2 - sum('bar', down) };
}
/** The highest bar of the exam. Every creature that can walk gets under it. */
const EASY = 1.3;
/** And for one on a course. */
const hundredths = (n: number) => `${Math.round(100 * n)}%`;
export const COURSE_EXAM_IS = `In the exam a champion walks courses that nobody has practised, each with things of one kind and one height: hurdles from ${hundredths(apart)} to ${hundredths(highest)} of its own height, and bars from ${hundredths(EASY)} down to ${hundredths(lowest)}. How many of them it gets past says how high it climbs and how low it ducks on average. It is good at this if it climbs ${hundredths(HURDLES.good.up)} and ducks to ${hundredths(HURDLES.good.under)}.`;

/** Counts what sixteen creatures came to on one course. It is told every so often where the middle of each one is. */
export class Followed {
  #things: readonly Thing[]; #best: number[]; #came: number[][]; #length: number;
  constructor(things: readonly Thing[], length: number, starts: number = PACES) { this.#things = things; this.#length = length; this.#best = new Array<number>(starts).fill(-Infinity); this.#came = this.#best.map(() => things.map(() => Infinity)); }
  at(creature: number, x: number, step: number): void { this.#best[creature] = Math.max(this.#best[creature]!, x); this.#things.forEach(({ front }, t) => { const came = this.#came[creature]!; if (x > front - HURDLES.tried.near * this.#length) came[t] = Math.min(came[t]!, step); }); }
  /** `fell` says whose run is over. */
  count(steps: number, fell: (creature: number) => boolean): Tries {
    const tries: Tries = { hurdle: [0, 0], bar: [0, 0] }, { past, late } = HURDLES.tried;
    this.#best.forEach((best, i) => this.#things.forEach(({ kind, back }, t) => { const over = best > back + past * this.#length; if (over || (this.#came[i]![t]! < Infinity && (fell(i) || steps - this.#came[i]![t]! > late))) { tries[kind][0]++; tries[kind][1] += Number(over); } }));
    return tries;
  }
}
export const COURSES = { exam: courses, starts: PACES } as const;
