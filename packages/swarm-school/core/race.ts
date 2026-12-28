/** A race between two creatures on one floor. It runs on the twin alone, so the same two brains always run the same race. */
import type { BrainKind } from './brain.ts';
import { frameOf, type Body, type Frame, type Problem } from './body.ts';
import type { Ground } from './ground.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, score, stateSize, type Rules, type Runner } from './sim.ts';
import { SPEC } from './spec.ts';

/** One episode: 8 seconds of the creatures' own time. */
export const RACE_STEPS = SPEC.world.episode;
/** The steps in which the last body drops. */
const DROP = SPEC.world.episode / 8;
export interface Racer {
  body: Body; kind: BrainKind; brain: Float32Array;
  /** What it lives under. The exploit gallery uses other rules than the room's, and bodies that break the drawing rules. */
  rules?: Rules; allowed?: readonly Problem[];
  /** Whether its brain has the two senses of a creature that eats. In a race its food lies ahead, out of its reach. */
  eats?: boolean;
  /** Whether it has the three that see what stands in its way. In a race nothing does. */
  sees?: boolean;
}
export interface Lane { frame: Frame; state: Float32Array }
export const isOver = ({ frame, state }: Lane): boolean => state[marksAt(frame) + MARK.over]! > 0;

export class Race {
  readonly lanes: Lane[]; readonly steps: number; at = 0; #ended: number | null = null; #run: { run: Runner; brain: Float32Array }[];
  constructor(racers: readonly Racer[], ground: Ground, steps = RACE_STEPS) {
    this.steps = steps;
    this.lanes = racers.map(({ body, allowed, eats, sees }) => { const frame = frameOf(body, allowed, eats, sees), state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0); return { frame, state }; });
    this.#run = racers.map(({ kind, brain, rules }, i) => ({ brain, run: runnerFor(this.lanes[i]!.frame, ground, kind, {}, rules) }));
  }
  /** Once both runs have ended, the bodies still have a moment to drop. */
  get over(): boolean { return this.at >= this.steps || (this.#ended !== null && this.at >= this.#ended + DROP); }
  /** A multiple of 5 steps. */
  step(steps: number): void {
    const go = Math.min(steps, this.steps - this.at);
    this.#run.forEach(({ run, brain }, i) => run(brain, this.lanes[i]!.state, 0, this.at, go)); this.at += go;
    if (this.#ended === null && this.lanes.every(isOver)) this.#ended = this.at;
  }
  /** How far each body's centre has moved, or had when its run ended, in squares of the drawing grid, which are also the floor's cells. */
  distances(): number[] {
    return this.lanes.map((lane) => {
      const { frame, state } = lane; if (isOver(lane)) return (score(frame, state, 0) * frame.length) / SPEC.floor.cell;
      let sum = 0; for (let p = 0; p < frame.points; p++) sum += state[p * PLACE]!; return (sum / frame.points - frame.startX) / SPEC.floor.cell;
    });
  }
}
