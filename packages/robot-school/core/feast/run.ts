/** An episode on any of the room's tables: who drives, what was done by hand, and how it ends. The small table's (`core/episode.ts`) is the same thing for the tools that teach and score there. */
import { COMMITS, LOOKS, OPENING, type Actor, type Plan, type PlanKey } from '../episode.ts';
import { fingerprint } from '../rng.ts';
import type { Method } from '../spec.ts';
import { apply, isBig, over, outcomeOf, PROBLEMS, smallOf, startOf, type Change, type Outcome, type Problem } from './game.ts';
import { move, moveOf } from './step.ts';
import { count } from './task.ts';
import { PART, snapshot, thingAt, type Table } from './world.ts';

/** The visitor chose another method, or another number of steps, before a move. */
export interface Switch { move: number; method: Method; steps: number }
export interface Episode { problem: Problem; layout: number; method: Method; steps: number; carries: number; seed: number; changes: Change[]; switches: Switch[] }
/** Something that plans on any table. */
export interface Driver { readonly method: Method; readonly fast?: boolean; plan(before: Table, now: Table, key: PlanKey): Plan }
export type Cast = (method: Method) => Driver;
/** Whoever was taught on the small table, at work on it here. */
export const onSmall = (actor: Actor & { fast?: boolean }): Driver => ({ method: actor.method, get fast() { return actor.fast ?? true; }, plan: (before, now, key) => actor.plan(smallOf(before), smallOf(now), key) });

export class Run {
  readonly episode: Episode;
  readonly cast: Cast;
  world: Table;
  /** The table one move ago. */
  before: Table;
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
    this.world = startOf(episode.problem, episode.layout); this.before = snapshot(this.world);
    this.method = episode.method; this.steps = episode.steps;
  }

  get move(): number { return moveOf(this.world); }
  get over(): boolean { return over(this.world, this.move); }

  /** Puts a change on the table. The table a move ago is told too, so that the policy sees a thing at rest and not one that flew. */
  private take(change: Change): void {
    apply(this.world, change); this.made = change;
    const at = thingAt(change.thing);
    this.before.set(this.world.subarray(at, at + PART.size), at);
    this.plan = null;
  }

  /** Whatever was done by hand before this move, and a new plan if one is due. */
  think(): Plan {
    const now = this.move, { changes, switches } = this.episode;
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

  outcome(): Outcome { return outcomeOf(this.world, this.move, this.episode.problem, this.episode.layout); }
}

/** Plays an episode to its end. `onMove` sees the table after every move, and the plan it came from. */
export function play(episode: Episode, cast: Cast | Driver, onMove?: (world: Table, plan: Plan) => void): Outcome {
  const run = new Run(episode, typeof cast === 'function' ? cast : () => cast);
  while (!run.over) { run.next(); onMove?.(run.world, run.plan!); }
  return run.outcome();
}
export const episodeOf = (some: Pick<Episode, 'problem' | 'layout' | 'method'> & Partial<Episode>): Episode => ({ ...OPENING, seed: some.layout, changes: [], switches: [], ...some });
export { COMMITS, LOOKS, OPENING, type Plan, type PlanKey };

/** The first moves of one layout of every big table and puzzle, played on two devices and compared by one word. */
export async function bigWord(driver: Driver, rest: () => unknown = () => 0): Promise<string> {
  const ends: string[] = [];
  for (const [i, problem] of PROBLEMS.filter(isBig).entries()) { const run = new Run(episodeOf({ problem, layout: 100000 + i, method: driver.method }), () => driver); while (!run.over && run.move < 160) run.next(); ends.push(run.outcome().fingerprint); await rest(); }
  return fingerprint(ends.join());
}
