/** A race between two creatures on one floor. It runs on the twin alone, so the same two brains always run the same race. */
import type { BrainKind } from './brain.ts';
import { frameOf, type Body, type Frame, type Problem } from './body.ts';
import type { Ground } from './ground.ts';
import { PLACE, rest, runnerFor, stateSize, type Rules, type Runner } from './sim.ts';
import { SPEC } from './spec.ts';

/** Two episodes: 8 seconds of the creatures' own time. */
export const RACE_STEPS = 2 * SPEC.world.episode;
export interface Racer {
  body: Body; kind: BrainKind; brain: Float32Array;
  /** For the exploit gallery alone: the rules it lives under, and the drawing rules that its body breaks. */
  rules?: Rules; allowed?: readonly Problem[];
}
export interface Lane { frame: Frame; state: Float32Array }

export class Race {
  readonly lanes: Lane[]; readonly steps: number; at = 0; #run: { run: Runner; brain: Float32Array }[];
  constructor(racers: readonly Racer[], ground: Ground, steps = RACE_STEPS) {
    this.steps = steps;
    this.lanes = racers.map(({ body, allowed }) => { const frame = frameOf(body, allowed), state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); return { frame, state }; });
    this.#run = racers.map(({ kind, brain, rules }, i) => ({ brain, run: runnerFor(this.lanes[i]!.frame, ground, kind, {}, rules) }));
  }
  get over(): boolean { return this.at >= this.steps; }
  /** A multiple of 5 steps. */
  step(steps: number): void {
    const go = Math.min(steps, this.steps - this.at);
    this.#run.forEach(({ run, brain }, i) => run(brain, this.lanes[i]!.state, 0, this.at, go)); this.at += go;
  }
  /** How far each body's centre has moved, in squares of the drawing grid, which are also the floor's cells. */
  distances(): number[] {
    return this.lanes.map(({ frame, state }) => { let sum = 0; for (let p = 0; p < frame.points; p++) sum += state[p * PLACE]!; return (sum / frame.points - frame.startX) / SPEC.floor.cell; });
  }
}
