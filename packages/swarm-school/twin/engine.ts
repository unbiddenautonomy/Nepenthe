/** The CPU twin as an engine. It is what the shaders are compared with, and what records the Board. */
import { firstBrain } from '../core/brain.ts';
import { frameOf, type Frame, type Problem } from '../core/body.ts';
import type { Setup, Swarm } from '../core/engine.ts';
import type { Ground } from '../core/ground.ts';
import { freshAdam, moveMiddle, perturbPair, type Adam } from '../core/learners.ts';
import { rest, runnerFor, score, stateSize, STEP, type Rules, type Runner } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';

/** Where a method starts. Blind guessing starts from a guess as wide as the rest of its guesses. */
export const startOf = (s: Setup, frame: Frame): Float32Array => firstBrain(s.brain, frame, s.seed, s.method === 'random' ? SPEC.learner.random.spread : SPEC.brain.start);

export class CpuEngine implements Swarm {
  readonly kind = 'cpu';
  /** For whoever holds the clock. The twin has none, so it never calls this itself. */
  spent: ((milliseconds: number) => void) | null = null;
  /** Open for tests and for the replay, which copies them. */
  brains = new Float32Array(0); state = new Float32Array(0); at = 0;
  #setup!: Setup; #frame!: Frame; #middle!: Float32Array; #adam!: Adam; #run!: Runner; #ground!: Ground; #rules: Rules; #allowed: readonly Problem[];

  /** Other rules than the room's are for recording and replaying exploits, and for nothing else. */
  constructor(rules: Rules = STEP, allowed: readonly Problem[] = []) { this.#rules = rules; this.#allowed = allowed; }

  async setup(s: Setup): Promise<void> {
    if (s.n % 2 || s.n < 4) throw new Error('A swarm is an even number of creatures, and at least four.');
    this.#setup = s; this.#frame = frameOf(s.body, this.#allowed); this.#ground = s.ground;
    this.#middle = startOf(s, this.#frame); this.#adam = freshAdam(this.#middle.length);
    this.brains = new Float32Array(s.n * this.#middle.length); this.state = new Float32Array(stateSize(this.#frame, s.n));
    this.reset();
  }
  setGround(g: Ground): void { this.#ground = g; }
  take(from: CpuEngine): void { this.brains.set(from.brains.subarray(0, this.brains.length)); this.#ground = from.#ground; }
  perturb(generation: number): void { for (let p = 0; p < this.#setup.n / 2; p++) perturbPair(this.#setup.method, this.#middle, this.brains, this.#setup.seed, generation, p); }
  reset(): void {
    this.#run = runnerFor(this.#frame, this.#ground, this.#setup.brain, {}, this.#rules); this.at = 0;
    for (let i = 0; i < this.#setup.n; i++) rest(this.#frame, this.state, i);
  }
  step(steps: number): void {
    if (steps % SPEC.world.tick) throw new Error(`A slice is a multiple of ${SPEC.world.tick} steps.`);
    this.run(steps);
  }
  /** Any number of steps, for the parity check alone. */
  run(steps: number): void {
    for (let i = 0; i < this.#setup.n; i++) this.#run(this.brains, this.state, i, this.at, steps);
    this.at += steps;
  }
  async scores(): Promise<Float32Array> { return Float32Array.from({ length: this.#setup.n }, (_, i) => score(this.#frame, this.state, i)); }
  update(pairWeights: Float32Array): void { moveMiddle(this.#setup.method, this.#middle, this.brains, pairWeights, this.#adam); }
  async middle(): Promise<Float32Array> { return this.#middle.slice(); }
  setMiddle(brain: Float32Array): void { this.#middle = brain.slice(); this.#adam = freshAdam(brain.length); }
  dispose(): void { this.brains = this.state = new Float32Array(0); }
}
