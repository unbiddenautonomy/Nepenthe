/** The one interface that both engines meet. A run, a tool, a test and the page all drive an engine through it. */
import type { Body } from './body.ts';
import type { BrainKind } from './brain.ts';
import type { Ground } from './ground.ts';
import { HURDLES, type Level } from './hurdles.ts';
import { SPEC } from './spec.ts';
import { HOME, type Limits, type World } from './world.ts';

export type Method = 'es' | 'ars' | 'random';
export const METHODS: readonly Method[] = ['ars', 'es', 'random'];
/** The one that teaches everywhere but in a comparison. */
export const MAIN: Method = 'ars';

export interface Setup {
  body: Body; ground: Ground; brain: BrainKind; method: Method;
  /** The rest of the world it starts in. Without them it is the world that every creature is met in. */
  limits?: Limits; pull?: Float32Array | null;
  /** Whether they can see what stands in their way, for a lesson with hurdles and bars. Then the level of those that it starts with, if they are there from the start. */
  sees?: boolean; level?: Level | null;
  /** How many creatures, an even number. Creatures 2p and 2p + 1 are a pair, and pair 0 is the champion twice. */
  n: number;
  /** A whole number of 32 bits. */
  seed: number;
}

export const worldIn = ({ ground, limits = HOME, pull = null, level = null }: Setup): World => ({ ground, limits, pull, level });
/** The steps in a run. */
export const stepsIn = ({ sees }: Pick<Setup, 'sees'>): number => (sees ? HURDLES.lesson.steps : SPEC.world.episode);

export interface Engine {
  readonly kind: 'gpu' | 'cpu';
  /** Makes room, and writes the starting middle brain. */
  setup(s: Setup): Promise<void>;
  /** Takes effect at the next reset. */
  setWorld(w: World): void;
  /** Makes the swarm's brains for a generation. Generations count from 1. */
  perturb(generation: number): void;
  /** Every creature to the start that its pair gets in this generation. */
  reset(): void;
  /** Whole ticks, so that a slice never ends between two of them. */
  step(steps: number): void;
  /** What each creature came to so far, or until its run ended, in the order of `TALLY` in pay.ts. */
  tallies(): Promise<Float32Array>;
  /** One weight for each pair. What the engine does with them depends on the method. */
  update(pairWeights: Float32Array): void;
  middle(): Promise<Float32Array>;
  setMiddle(brain: Float32Array): void;
  dispose(): void;
}

/** The pieces of work that the scheduler plans. `show` is a step of the replay. */
export type Work = 'step' | 'show' | 'perturb' | 'update';

/** An engine that the scheduler can drive. */
export interface Swarm extends Engine {
  /** Told how many milliseconds the next piece of work took, once that is known. */
  spent: ((milliseconds: number) => void) | null;
  /** Takes over the brains of another swarm on the same device, as many as fit, and its world from its next reset on. */
  take(from: this): void;
}
