/**
 * The exam that shows whether a champion is a good walker. It gets starts that no swarm ever practised from, and walks
 * for longer than any test lasts: a brain that only knows the one start it learned from falls over here. The starts are
 * the same for everybody.
 */
import { BEAT } from './brain.ts';
import type { Frame } from './body.ts';
import { noiseAt, pairKey, stream } from './rng.ts';
import { MARK, marksAt, PLACE, rest, score, stride } from './sim.ts';
import { SPEC } from './spec.ts';
import type { World } from './world.ts';

export const { exam: EXAM } = SPEC;
/** The seed of the starts. No lesson uses it. */
const STARTS = 0x5ca1e;

/** Puts a creature at one of the starts: on its feet, but already moving, with its muscles anywhere and its metronome at any tick, which is what it returns. */
export function begin(frame: Frame, state: Float32Array, creature: number, start = creature): number {
  const key = pairKey(STARTS, 0, start), next = stream(key), home = creature * stride(frame), pushed = EXAM.push * noiseAt(key, 0), slack = home + PLACE * frame.points;
  rest(frame, state, creature);
  for (let p = 0, o = home; p < frame.points; p++, o += PLACE) { state[o + 2] = pushed + EXAM.stir * noiseAt(key, 2 * p + 1); state[o + 3] = EXAM.stir * Math.abs(noiseAt(key, 2 * p + 2)); }
  for (let m = 0; m < frame.muscles; m++) state[slack + m] = 2 * next() - 1;
  return Math.floor(next() * BEAT);
}
/** The world that the exam is held in: the creature's own, and nobody shoves. */
export const examWorld = ({ ground, limits, pull }: World): World => ({ ground, limits: { ...limits, shoves: false }, pull });

export interface Exam {
  /** How many of the starts ended with the creature still on its feet, and the body lengths that the middle one came to. */
  upright: number; lengths: number;
}
/** The same in words. The room says it under its graph, on the Card and on the Board. */
export const EXAM_IS = `In the exam a champion walks for ${EXAM.steps * SPEC.world.dt} seconds from each of ${EXAM.starts} starts that no swarm practises from: already moving, and at any moment of its beat. A good walker is still up at the end in ${Math.ceil(EXAM.upright * EXAM.starts)} of them, and goes ${EXAM.lengths} body lengths or more in the middle one.`;
export const passes = ({ upright, lengths }: Exam): boolean => upright >= EXAM.upright * EXAM.starts && lengths >= EXAM.lengths;
/** What the starts came to, once all of them have been walked. */
export function mark(frame: Frame, state: Float32Array): Exam {
  const over = marksAt(frame) + MARK.over, went = Float32Array.from({ length: EXAM.starts }, (_, i) => score(frame, state, i)).sort(), half = EXAM.starts / 2; let upright = 0;
  for (let i = 0; i < EXAM.starts; i++) if (!state[i * stride(frame) + over]) upright++;
  return { upright, lengths: (went[half - 1]! + went[half]!) / 2 };
}
