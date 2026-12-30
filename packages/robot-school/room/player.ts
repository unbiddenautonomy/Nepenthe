/**
 * An episode against the clock. The table waits while the policy thinks, then carries out the plan, ten moves a
 * second. It knows nothing of the page, so the tests can run it. The table itself is only ever moved by `Run`: what is
 * drawn between two moves lies between two tables that have both happened, and never ahead of them.
 */
import type { Outcome } from '../core/feast/game.ts';
import { LOOKS, Run, type Cast, type Episode, type Plan } from '../core/feast/run.ts';
import { HEAD, PART, snapshot, thingAt, type Table } from '../core/feast/world.ts';
import { SPEC } from '../core/spec.ts';

/** Every few moves the page takes a look at all the plans that are weighed. Slow holds the table there while they form. Live does not, and fast is four times as fast as that. Step waits there until it is told to go on. */
export const PACES = ['slow', 'live', 'fast', 'step'] as const;
export type Pace = (typeof PACES)[number];
export type Why = 'the episode began' | 'its moves were carried out' | 'something was moved' | 'the method changed';
const MOVE = 1000 * SPEC.time.dt * SPEC.time.stepsPerMove, FAST = 4, holds = (pace: Pace): boolean => pace === 'slow' || pace === 'step';

export interface Told { /** `looks` says that this is a plan with everything that was weighed beside it. */ onPlan?(plan: Plan, why: Why, ms: number, looks: boolean): void; onEnd?(outcome: Outcome): void; /** Before the next move is thought about: whatever a hand does may be written into the episode now. */ hand?(): void; now?(): number }

export class Player {
  run: Run;
  pace: Pace;
  /** How long a plan takes to form on the page, in thousandths of a second. */
  hold: number;
  phase: 'thinking' | 'moving' | 'over' = 'thinking';
  /** Where the fingertip was when the plan was made. */
  origin: [number, number] = [0, 0];
  /** The last look: the plan with everything that was weighed beside it, where the fingertip was, and the move. */
  look: { plan: Plan; origin: [number, number]; move: number } | null = null;
  /** How long this phase has lasted. */
  private spent = 0;
  /** The table before the move that is being shown, and how much of that move has been. */
  private from: Table;
  private told: Told;
  private last: Plan | null = null;
  private many: number;
  private moved = false;

  /** `at` plays the episode up to that move at once, without showing it, and begins there. */
  constructor(episode: Episode, cast: Cast, pace: Pace, hold: number, candidates: number, told: Told = {}, at = 0) {
    this.run = new Run(episode, cast, 1); this.pace = pace; this.hold = hold; this.told = told;
    while (this.run.move < at && !this.run.over) this.run.next();
    this.many = candidates; this.from = snapshot(this.run.world);
    if (this.run.over) this.phase = 'over'; else this.think();
  }

  /** Asks for the next plan if one is due. True when there is a new one. */
  private think(): boolean {
    const { run } = this, before = { method: run.method, steps: run.steps }, clock = this.told.now ?? (() => 0), now = run.move, { changes, switches } = run.episode;
    // A thing that a hand carries is somewhere else at every move, and those are looked at no more often than the rest.
    const by = changes.filter((c) => c.move === now), looks = !this.look || this.moved || now - this.look.move >= LOOKS || by.some((c) => !changes.some((d) => d.thing === c.thing && d.move === now - 1)) || switches.some((s) => s.move === now);
    run.candidates = looks ? this.many : 1;
    const began = clock(), plan = run.think(), ms = clock() - began;
    if (plan === this.last) return false;
    const why: Why = !this.last ? 'the episode began' : this.moved || by.length ? 'something was moved' : run.method !== before.method || run.steps !== before.steps ? 'the method changed' : 'its moves were carried out';
    this.last = plan; this.moved = false; this.origin = [run.world[HEAD.finger]!, run.world[HEAD.finger + 1]!]; this.phase = 'thinking'; this.spent = 0; this.from = snapshot(run.world);
    if (looks) this.look = { plan, origin: this.origin, move: now };
    this.told.onPlan?.(plan, why, ms, looks);
    return true;
  }

  /** Something was put on the table by hand, or the method changed: the episode already says so, and the plan is made again now. */
  again(byHand: boolean): void { if (this.phase === 'over') return; this.moved = byHand; this.from = snapshot(this.run.world); this.think(); }

  /** Shows the move that is under way as finished, so that something can be put on the table now. */
  finish(): void { if (this.phase === 'moving') this.spent = MOVE; }

  /** Whether this plan is one that the page takes a look at. */
  get looks(): boolean { return this.look?.plan === this.last; }

  /** Whether time does anything here. When not, the page has nothing to draw. */
  get waits(): boolean { return this.phase === 'over' || (this.phase === 'thinking' && this.pace === 'step' && this.looks && this.spent >= this.hold); }

  /** In the step pace: go on and carry this plan out. */
  go(): void { if (this.phase === 'thinking') this.move(0); }

  private move(spent: number): void {
    this.phase = 'moving'; this.spent = spent; this.from = snapshot(this.run.world);
    this.run.next();
  }

  tick(ms: number): void {
    // After a long pause the episode carries on from where it was, and does not catch up.
    let left = Math.min(ms, 4 * MOVE) * (this.pace === 'fast' ? FAST : 1);
    while (left > 0 && this.phase !== 'over') {
      if (this.phase === 'thinking') {
        const hold = !holds(this.pace) || !this.looks ? 0 : this.hold, more = Math.min(left, Math.max(0, hold - this.spent));
        this.spent += more; left -= more;
        if (this.spent < hold || (this.pace === 'step' && this.looks)) return;
        this.move(0);
      }
      const more = Math.min(left, MOVE - this.spent);
      this.spent += more; left -= more;
      if (this.spent < MOVE) return;
      if (this.run.over) { this.phase = 'over'; this.from = snapshot(this.run.world); this.told.onEnd?.(this.run.outcome()); return; }
      this.told.hand?.();
      if (!this.think()) this.move(0);
    }
  }

  /** How far the plan has formed, from 0 to 1. */
  get formed(): number { return this.phase !== 'thinking' || !holds(this.pace) || !this.looks || this.hold <= 0 ? 1 : Math.min(1, this.spent / this.hold); }
  /** How many moves have been shown since the last look, with the part of the one that is being shown. */
  get since(): number { return this.run.move - this.look!.move - (this.phase === 'thinking' ? 0 : 1 - this.spent / MOVE); }
  /** The table to draw: between the last two that happened. */
  get shown(): Table {
    const { world } = this.run, t = this.phase === 'moving' ? this.spent / MOVE : 1;
    if (t >= 1) return world;
    const w = snapshot(world), { from } = this, mix = (i: number) => { w[i] = from[i]! + (world[i]! - from[i]!) * t; };
    for (const at of [HEAD.finger, HEAD.finger + 1]) mix(at);
    for (let i = 0; i < w[HEAD.things]!; i++) { const at = thingAt(i); for (let k = PART.x; k <= PART.sin; k++) mix(at + k); const n = Math.hypot(w[at + PART.cos]!, w[at + PART.sin]!) || 1; w[at + PART.cos]! /= n; w[at + PART.sin]! /= n; w[at + PART.tipped] = from[at + PART.tipped]!; }
    return w;
  }
}
