/**
 * One episode, played by one of the four methods. This is the only way that an episode runs: the room, the scorer,
 * the Board's recorder, the tests and "Run it here" all go through it, so they cannot differ.
 */
import { start } from './layout.ts';
import type { Episode } from './link.ts';
import { SPEC, type Method } from './spec.ts';
import { move, moveOf } from './step.ts';
import { apply, count, placement, succeeded, type Change } from './task.ts';
import { AT, fingerprintOf, snapshot, type World } from './world.ts';

export interface PlanKey {
  /** The episode's noise seed, a 32-bit whole number. */
  seed: number;
  /** The move this plan starts at. */
  move: number;
  /** Refinement steps. Regression and the planner ignore them. */
  steps: number;
  /** One for scoring, up to thirty for the thinking view. The first is always the policy's own. */
  candidates: number;
}
export interface Plan {
  /** Sixteen targets, x then y, in table widths. Candidate 0, finished. */
  moves: Float32Array | Float64Array;
  /** Every candidate at every refinement: (steps + 1) by candidates by 32. Only when more than one was asked for. */
  fan?: Float32Array;
}
export interface Actor { readonly method: Method; plan(before: World, now: World, key: PlanKey): Plan }
export type Cast = (method: Method) => Actor;

export interface Outcome { success: boolean; tipped: boolean; moves: number; placement: number; fingerprint: string }

export class Run {
  readonly episode: Episode;
  readonly cast: Cast;
  world: World;
  /** The table one move ago. */
  before: World;
  method: Method;
  steps: number;
  plan: Plan | null = null;
  /** The move that the plan started at, and how many of its moves have been carried out. */
  planned = 0;
  used = 0;
  candidates: number;
  /** How many of the episode's changes and switches have been made. More may be added while it runs. */
  private changed = 0;
  private switched = 0;
  /** The last change that was made. */
  private made: Change | null = null;

  constructor(episode: Episode, cast: Cast, candidates = 1) {
    this.episode = episode; this.cast = cast; this.candidates = candidates;
    this.world = start(episode.lesson, episode.layout); this.before = snapshot(this.world);
    this.method = episode.method; this.steps = episode.steps;
  }

  get move(): number { return moveOf(this.world); }
  get over(): boolean { return succeeded(this.world) || this.world[AT.tipped] === 1 || this.move >= SPEC.time.moves; }

  /** Puts a change on the table. The table a move ago is told too, so that the policy sees a thing at rest and not one that flew. */
  private take(change: Change): void {
    apply(this.world, change); this.made = change;
    const at = AT[change.body];
    this.before.set(this.world.subarray(at, at + 8), at);
    this.plan = null;
  }

  /** Whatever was done by hand before this move, and a new plan if one is due. */
  think(): Plan {
    const now = this.move;
    const { changes, switches } = this.episode;
    // A hand that put its thing somewhere else at this same move has written over what it did before.
    if (this.changed > 0 && this.changed === changes.length && changes[this.changed - 1] !== this.made) this.changed--;
    for (; this.changed < changes.length && changes[this.changed]!.move <= now; this.changed++) this.take(changes[this.changed]!);
    for (; this.switched < switches.length && switches[this.switched]!.move <= now; this.switched++) { this.method = switches[this.switched]!.method; this.steps = switches[this.switched]!.steps; this.plan = null; }
    if (!this.plan || this.used >= this.episode.carries) {
      this.plan = this.cast(this.method).plan(this.before, this.world, { seed: this.episode.seed, move: now, steps: this.steps, candidates: this.candidates });
      this.planned = now; this.used = 0;
    }
    return this.plan;
  }

  /** Thinks if it is time to, and plays one move. */
  next(): void {
    const { moves } = this.think(), i = 2 * this.used++;
    this.before = snapshot(this.world);
    move(this.world, moves[i]!, moves[i + 1]!);
    count(this.world);
  }

  outcome(): Outcome {
    const w = this.world;
    return { success: succeeded(w), tipped: w[AT.tipped] === 1, moves: this.move, placement: placement(w), fingerprint: fingerprintOf(w) };
  }
}

/** Plays an episode to its end. `onMove` sees the table after every move, and the plan it came from. */
export function play(episode: Episode, cast: Cast | Actor, onMove?: (world: World, plan: Plan) => void): Outcome {
  const run = new Run(episode, typeof cast === 'function' ? cast : () => cast);
  while (!run.over) { run.next(); onMove?.(run.world, run.plan!); }
  return run.outcome();
}
/** What an episode asks for unless it is told otherwise. The network writes sixteen moves, as in Diffusion Policy. The
 *  paper carries out eight of them before it plans again. Here the fewer the better, on layouts kept for such choices, so
 *  the room carries out one and plans again before every move. The Board shows the others too. */
export const OPENING = { steps: 4, carries: 1 } as const;
/** The plans that are weighed are shown every so many moves. In between, the policy plans with the one candidate that it needs. */
export const LOOKS = 4;
/** How many moves of a plan it can be told to carry out before it plans again. */
export const COMMITS = [1, 2, 4, 8, 16] as const;
export const episodeOf = (some: Pick<Episode, 'lesson' | 'layout' | 'method'> & Partial<Episode>): Episode => ({ ...OPENING, seed: some.layout, changes: [], switches: [], ...some });
