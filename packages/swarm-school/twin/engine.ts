/** The CPU twin as an engine. It is what the shaders are compared with, and what records the Board. */
import { firstBrain, weightsIn } from '../core/brain.ts';
import { frameOf, type Frame, type Problem } from '../core/body.ts';
import { worldIn, type Setup, type Swarm } from '../core/engine.ts';
import { courseOf } from '../core/food.ts';
import { courseKey, layOut } from '../core/hurdles.ts';
import { freshAdam, moveMiddle, perturbPair, rescale, spreadOf, type Adam } from '../core/learners.ts';
import { f32 } from '../core/maths.ts';
import { pairKey } from '../core/rng.ts';
import { feltSize, rest, runnerFor, score, stateSize, STEP, worth, type Rules, type Runner } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { shovesOf, type World } from '../core/world.ts';
import { Lanes } from './lanes.ts';

/** Where a method starts. Blind guessing starts from a guess as wide as the rest of its guesses. */
export const startOf = (s: Setup, frame: Frame): Float32Array => firstBrain(s.brain, frame, s.seed, s.method === 'random' ? SPEC.learner.random.spread : SPEC.brain.start);

export interface Fittings {
  /** The compiled fast lanes, for the same bits in much less time. */
  lanes?: WebAssembly.Module | null;
  /** Nobody looks at the bodies, so creatures whose runs are over need not drop. Only the fast lanes save time by it. */
  brief?: boolean;
  /** Other rules than the room's are for recording and replaying exploits, and for nothing else. */
  rules?: Rules; allowed?: readonly Problem[];
}
export class CpuEngine implements Swarm {
  readonly kind = 'cpu';
  /** For whoever holds the clock. The twin has none, so it never calls this itself. */
  spent: ((milliseconds: number) => void) | null = null;
  /** Open for tests and for the replay, which copies them. */
  brains: Float32Array = new Float32Array(0); state: Float32Array = new Float32Array(0); at = 0;
  /** What the champion has felt since the last reset. */
  felt: Float32Array = new Float32Array(0);
  #setup!: Setup; #frame!: Frame; #middle!: Float32Array; #adam!: Adam; #first!: Runner; #run!: Runner; #world!: World; #generation = 0; #with: Fittings; #lanes: Lanes | null = null;

  constructor(fittings: Fittings = {}) { this.#with = fittings; }

  async setup(s: Setup): Promise<void> {
    if (s.n % 2 || s.n < 4) throw new Error('A swarm is an even number of creatures, and at least four.');
    this.#setup = s; this.#frame = frameOf(s.body, this.#with.allowed, s.eats, s.sees); this.#world = worldIn(s);
    this.#middle = startOf(s, this.#frame); this.#adam = freshAdam(this.#middle.length);
    const lanes = this.#lanes = this.#with.lanes ? new Lanes(this.#with.lanes, this.#frame, s.brain, s.n) : null;
    this.brains = lanes?.brains ?? new Float32Array(s.n * this.#middle.length); this.state = lanes?.state ?? new Float32Array(stateSize(this.#frame, s.n)); this.felt = lanes?.felt ?? new Float32Array(feltSize(this.#frame));
    this.reset();
  }
  setWorld(w: World): void { this.#world = w; }
  take(from: CpuEngine): void { this.brains.set(from.brains.subarray(0, this.brains.length)); this.#world = from.#world; this.#generation = from.#generation; }
  perturb(generation: number): void {
    const { method, seed, n, brain } = this.#setup; this.#generation = generation;
    for (let p = 0; p < n / 2; p++) if (this.#lanes) this.#lanes.perturb(this.#middle, p, pairKey(seed, generation, p), f32(spreadOf(method)), method === 'random'); else perturbPair(method, this.#middle, weightsIn(brain, this.#frame), this.brains, seed, generation, p);
  }
  reset(): void {
    const { limits, pull, level } = this.#world, { brain, seed, n, eats } = this.#setup, ground = level ? layOut(this.#frame, courseKey(seed, this.#generation), level) : this.#world.ground, rules = { ...STEP, ...this.#with.rules, limits, pull, shoves: limits.shoves ? shovesOf(seed, this.#generation) : null, course: eats ? courseOf(seed, this.#generation) : null };
    if (this.#lanes) this.#lanes.live(ground, rules); else { this.#first = runnerFor(this.#frame, ground, brain, { felt: this.felt }, rules); this.#run = runnerFor(this.#frame, ground, brain, {}, rules); }
    this.at = 0; this.felt.fill(0);
    for (let i = 0; i < n; i++) rest(this.#frame, this.state, i);
  }
  step(steps: number): void {
    if (steps % SPEC.world.tick) throw new Error(`A slice is a multiple of ${SPEC.world.tick} steps.`);
    this.run(steps);
  }
  /** Any number of steps, for the parity check alone. */
  run(steps: number): void {
    if (this.#lanes) this.#lanes.walk(this.at, steps, this.#with.brief ?? false);
    else { this.#first(this.brains, this.state, 0, this.at, steps); for (let i = 1; i < this.#setup.n; i++) this.#run(this.brains, this.state, i, this.at, steps); }
    this.at += steps;
  }
  async scores(): Promise<Float32Array> {
    const { n, eats, seed } = this.#setup, ticks = this.at / SPEC.world.tick, { practice } = courseOf(seed, this.#generation);
    return Float32Array.from({ length: n }, (_, i) => (eats ? worth(this.#frame, this.state, i, practice, ticks) : score(this.#frame, this.state, i)));
  }
  update(pairWeights: Float32Array): void {
    const { method } = this.#setup; moveMiddle(method, this.#middle, weightsIn(this.#setup.brain, this.#frame), this.brains, pairWeights, this.#adam);
    // Blind guessing keeps a brain because of how it walked, and with another scale it would walk another way.
    if (method !== 'random') rescale(this.#middle, this.felt, this.#generation, this.#frame.own);
  }
  async middle(): Promise<Float32Array> { return this.#middle.slice(); }
  setMiddle(brain: Float32Array): void { this.#middle = brain.slice(); this.#adam = freshAdam(brain.length); }
  dispose(): void { this.#lanes = null; this.brains = this.state = this.felt = new Float32Array(0); }
}
