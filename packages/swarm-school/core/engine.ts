/** The one interface that both engines meet. A run, a tool, a test and the page all drive an engine through it. */
import type { Body } from './body.ts';
import type { BrainKind } from './brain.ts';
import type { Ground } from './ground.ts';

export type Method = 'es' | 'ars' | 'random';
export const METHODS: readonly Method[] = ['es', 'ars', 'random'];

export interface Setup {
  body: Body; ground: Ground; brain: BrainKind; method: Method;
  /** How many creatures, an even number. Creatures 2p and 2p + 1 are a pair, and pair 0 is the champion twice. */
  n: number;
  /** A whole number of 32 bits. */
  seed: number;
}

export interface Engine {
  readonly kind: 'gpu' | 'cpu';
  /** Makes room, and writes the starting middle brain. */
  setup(s: Setup): Promise<void>;
  /** Takes effect at the next reset. */
  setGround(g: Ground): void;
  /** Makes the swarm's brains for a generation. Generations count from 1. */
  perturb(generation: number): void;
  /** Every creature back to rest. */
  reset(): void;
  /** A multiple of 5, so that a slice never ends between two brain ticks. */
  step(steps: number): void;
  /** Body lengths moved so far, one number for each creature. */
  scores(): Promise<Float32Array>;
  /** One weight for each pair. What the engine does with them depends on the method. */
  update(pairWeights: Float32Array): void;
  middle(): Promise<Float32Array>;
  setMiddle(brain: Float32Array): void;
  dispose(): void;
}
