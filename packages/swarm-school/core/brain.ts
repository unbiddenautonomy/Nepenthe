/**
 * The three brains, and how their numbers are laid out. Every engine, file and link uses this layout:
 * a network holds 16 rows of input weights, 16 biases, one row of 16 weights for each muscle, then the muscles'
 * biases. A one-layer brain holds one row of input weights for each muscle, then the biases.
 * Behind these weights, which are what a swarm varies, every brain keeps the scale of its senses: the middle of each
 * one, then 1 over the spread of each. A sense is brought to that scale before a weight touches it.
 */
import type { Frame } from './body.ts';
import { cosineOfTurn, f32 } from './maths.ts';
import { noise } from './rng.ts';
import { METRONOME, SPEC } from './spec.ts';

export type BrainKind = 'network' | 'one-layer' | 'no-metronome';
export const BRAINS: readonly BrainKind[] = ['network', 'one-layer', 'no-metronome'];
type Sizes = Pick<Frame, 'inputs' | 'muscles'>;
const { hidden, beats } = SPEC.brain;

/** The numbers that a swarm varies. */
export const weightsIn = (kind: BrainKind, { inputs, muscles }: Sizes): number =>
  kind === 'one-layer' ? muscles * inputs + muscles : hidden * inputs + hidden + muscles * hidden + muscles;
/** Every input but the metronome is a sense. */
export const sensesOf = ({ inputs }: Pick<Frame, 'inputs'>): number => inputs - METRONOME;
export const brainSize = (kind: BrainKind, frame: Sizes): number => weightsIn(kind, frame) + 2 * sensesOf(frame);

/** Weights alone, as a whole brain that takes its senses as they come. */
export const unscaled = (weights: Float32Array, frame: Pick<Frame, 'inputs'>): Float32Array => {
  const senses = sensesOf(frame), brain = new Float32Array(weights.length + 2 * senses);
  brain.set(weights); return brain.fill(1, weights.length + senses);
};
/** The brain a run starts from: generation 0 of its noise. */
export const firstBrain = (kind: BrainKind, frame: Sizes, seed: number, spread: number = SPEC.brain.start): Float32Array =>
  unscaled(Float32Array.from({ length: weightsIn(kind, frame) }, (_, j) => (kind === 'one-layer' ? 0 : f32(spread * noise(seed, 0, 0, j)))), frame);

/** Ticks before the metronome repeats itself. */
export const BEAT = Math.round(1 / (SPEC.world.dt * SPEC.world.tick));
const sine = (tick: number, rate: number) => { const t = (tick * rate + BEAT * 0.75) % BEAT; return cosineOfTurn(t / BEAT); };
const cosine = (tick: number, rate: number) => cosineOfTurn(((tick * rate) % BEAT) / BEAT);
/** The metronome's four inputs at each tick of one second. A table, because no two devices need agree about a sine. */
export const metronome = (kind: BrainKind): Float32Array =>
  Float32Array.from({ length: BEAT * METRONOME }, (_, i) => {
    const tick = Math.floor(i / METRONOME), k = i % METRONOME, rate = beats[k >> 1]!;
    return kind === 'no-metronome' ? 0 : k % 2 ? cosine(tick, rate) : sine(tick, rate);
  });

/** A brain with its weights in one signed byte each, times one scale. The scale of its senses is kept whole. */
export interface SmallBrain { scale: number; bytes: Int8Array; senses: Float32Array }
export function packBrain(brain: Float32Array, frame: Pick<Frame, 'inputs'>): SmallBrain {
  const weights = brain.subarray(0, brain.length - 2 * sensesOf(frame)); let most = 0;
  for (const n of weights) most = Math.max(most, Math.abs(n));
  const scale = f32(most / 127);
  return { scale, bytes: Int8Array.from(weights, (n) => (scale ? Math.max(-127, Math.min(127, Math.round(n / scale))) : 0)), senses: brain.slice(weights.length) };
}
export function unpackBrain({ scale, bytes, senses }: SmallBrain): Float32Array {
  const brain = new Float32Array(bytes.length + senses.length);
  bytes.forEach((n, i) => { brain[i] = n * scale; }); brain.set(senses, bytes.length); return brain;
}
