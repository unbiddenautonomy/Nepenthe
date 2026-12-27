/**
 * The three brains, and how their numbers are laid out. Every engine, file and link uses this layout:
 * a network holds 16 rows of input weights, 16 biases, one row of 16 weights for each muscle, then the muscles'
 * biases. A one-layer brain holds one row of input weights for each muscle, then the biases.
 */
import type { Frame } from './body.ts';
import { cosineOfTurn, f32 } from './maths.ts';
import { noise } from './rng.ts';
import { METRONOME, SPEC } from './spec.ts';

export type BrainKind = 'network' | 'one-layer' | 'no-metronome';
export const BRAINS: readonly BrainKind[] = ['network', 'one-layer', 'no-metronome'];
type Sizes = Pick<Frame, 'inputs' | 'muscles'>;
const { hidden, beats } = SPEC.brain;

export const brainSize = (kind: BrainKind, { inputs, muscles }: Sizes): number =>
  kind === 'one-layer' ? muscles * inputs + muscles : hidden * inputs + hidden + muscles * hidden + muscles;

/** The brain a run starts from: generation 0 of its noise. */
export const firstBrain = (kind: BrainKind, frame: Sizes, seed: number, spread: number = SPEC.brain.start): Float32Array =>
  kind === 'one-layer' ? new Float32Array(brainSize(kind, frame)) : Float32Array.from({ length: brainSize(kind, frame) }, (_, j) => f32(spread * noise(seed, 0, 0, j)));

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

/** A brain in one signed byte a number, times one scale. */
export interface SmallBrain { scale: number; bytes: Int8Array }
export function packBrain(brain: Float32Array): SmallBrain {
  let most = 0;
  for (const n of brain) most = Math.max(most, Math.abs(n));
  const scale = f32(most / 127);
  return { scale, bytes: Int8Array.from(brain, (n) => (scale ? Math.max(-127, Math.min(127, Math.round(n / scale))) : 0)) };
}
export const unpackBrain = ({ scale, bytes }: SmallBrain): Float32Array => Float32Array.from(bytes, (n) => n * scale);
