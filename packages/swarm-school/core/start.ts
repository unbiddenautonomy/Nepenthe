/**
 * Where a run begins. A swarm that always sets out from the same moment learns that moment by heart, so most runs start
 * with the creature on its feet but already moving, and with its metronome at any tick. A few are standing still, because
 * that is how every walk in the room begins. From there each start is a little harder than the one before it. A body that
 * falls at the least push gets something to learn from on the easy ones, and the hard ones make it steady.
 */
import { beatOf } from './brain.ts';
import type { Frame } from './body.ts';
import { paceOf } from './pay.ts';
import { noiseAt, pairKey, stream } from './rng.ts';
import { MARK, marksAt, PLACE, rest, stride } from './sim.ts';
import { SPEC } from './spec.ts';
import { HOME, type Limits } from './world.ts';

const { start: STARTS, learner: { starts, standing } } = SPEC;
/** Which start it is, and how hard: a share of what spec.ts says. */
export interface Start { key: number; hard: number }
/** The start that a pair gets in a generation, or null for standing still. Its key is one that no pair's noise has, and neither do the shoves or a course. */
export const startOf = (seed: number, generation: number, pair: number): Start | null => { const which = pair % starts; return which < standing ? null : { key: pairKey(seed, generation, 0xffffffe0 + which), hard: which / (starts - 1) }; };

/** Puts a creature at a start, as a lesson or the exam has it. The dial for harder starts is for lessons alone. */
export function setOut(frame: Frame, state: Float32Array, creature: number, start: Start | null, limits: Pick<Limits, 'weight' | 'pace' | 'beat' | 'start'> = HOME, where: keyof typeof STARTS = 'lesson'): void {
  if (start === null) return rest(frame, state, creature);
  const { key } = start, hard = start.hard * (where === 'exam' ? 1 : limits.start), next = stream(key), home = creature * stride(frame), { push, stir, pull } = STARTS[where], pace = hard * paceOf(frame, limits.weight), pushed = push * pace * noiseAt(key, 0), own = stir * pace, slack = home + PLACE * frame.points;
  rest(frame, state, creature);
  for (let p = 0, o = home; p < frame.points; p++, o += PLACE) { state[o + 2] = pushed + own * noiseAt(key, 2 * p + 1); state[o + 3] = own * Math.abs(noiseAt(key, 2 * p + 2)); }
  for (let m = 0; m < frame.muscles; m++) state[slack + m] = Math.min(1, hard) * pull * (2 * next() - 1);
  state[home + marksAt(frame) + MARK.phase] = Math.floor(next() * beatOf(frame, limits));
}
