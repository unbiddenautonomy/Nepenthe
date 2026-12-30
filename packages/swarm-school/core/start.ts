/**
 * Where a run begins. A swarm that always sets out from the same moment learns that moment by heart, so every run starts
 * with the creature on its feet but already moving, with its muscles anywhere and its metronome at any tick.
 */
import { beatOf } from './brain.ts';
import type { Frame } from './body.ts';
import { noiseAt, pairKey, stream } from './rng.ts';
import { MARK, marksAt, PLACE, rest, stride } from './sim.ts';
import { SPEC } from './spec.ts';

const { start: { push, stir }, learner: { starts } } = SPEC;
/** The start that a pair gets in a generation. Its key is one that no pair's noise has, and neither do the shoves or a course. */
export const startOf = (seed: number, generation: number, pair: number): number => pairKey(seed, generation, 0xffffffe0 + (pair % starts));

/** Puts a creature at the start with this key. */
export function setOut(frame: Frame, state: Float32Array, creature: number, key: number, weight?: number): void {
  const next = stream(key), home = creature * stride(frame), pushed = push * noiseAt(key, 0), slack = home + PLACE * frame.points;
  rest(frame, state, creature);
  for (let p = 0, o = home; p < frame.points; p++, o += PLACE) { state[o + 2] = pushed + stir * noiseAt(key, 2 * p + 1); state[o + 3] = stir * Math.abs(noiseAt(key, 2 * p + 2)); }
  for (let m = 0; m < frame.muscles; m++) state[slack + m] = 2 * next() - 1;
  state[home + marksAt(frame) + MARK.phase] = Math.floor(next() * beatOf(frame, weight));
}
