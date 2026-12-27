/**
 * A recorded lesson, played back. Nothing learns here. The file holds the middle brain of some of a real run's
 * generations, and the twin rebuilds the first creatures of each one and lets them walk, on any floor.
 */
import type { Body } from '../core/body.ts';
import { floatsFromText } from '../core/bytes.ts';
import type { Swarm } from '../core/engine.ts';
import type { Ground } from '../core/ground.ts';
import type { Generation } from '../core/run.ts';
import { SPEC } from '../core/spec.ts';
import { Pace, type Laid, type Showing } from '../gpu/scheduler.ts';
import { floorName, LESSON, proofOf, setupOf, type StoredLesson } from '../zoo/lesson.ts';
import { TIME } from './look.ts';

const { tick, episode } = SPEC.world, { shown, shows } = LESSON;

/** It reads like a `Lesson` to the rest of the room. */
export class Recording {
  readonly recorded = true; readonly shown = shown; readonly work = 0;
  readonly stored: StoredLesson; readonly curve: Generation[];
  /** The champion's brain in each generation that can be shown. */
  readonly brains: ReadonlyMap<number, Float32Array>;
  showing: Showing | null = null; playing = false; hidden = false; held = false; trouble: Error | null = null;
  proven: { generation: number; same: boolean } | null = null;
  #body: Body; #swarm: Swarm | null; #ground: Ground; #middles: Float32Array[]; #pace = new Pace(); #at = 0; #rested = 0; #busy = false;

  constructor(swarm: Swarm, stored: StoredLesson, body: Body, ground: Ground) {
    this.#swarm = swarm; this.stored = stored; this.#body = body; this.#ground = ground; this.#middles = stored.middles.map(floatsFromText); this.brains = new Map(shows.map((g, i) => [g, this.#middles[i]!]));
    this.curve = stored.champion.map((champion, i) => ({ generation: i + 1, champion, median: stored.median[i]!, best: stored.best[i]!, walking: stored.walking[i]! }));
  }
  /** The last generation of the run. */
  get generation(): number { return this.curve.length; }
  get replay(): Swarm | null { return this.#swarm; }
  /** It learned on the flat, and every generation is shown on the floor that lies there now. */
  get floors(): readonly Laid[] { return [{ from: 1, ground: this.#ground }]; }
  floorOf(): Laid { return { from: 1, ground: this.#ground }; }
  /** The run's champion at its end, as nearly as the lesson holds it. */
  champion(): Promise<{ generation: number; brain: Float32Array }> { return Promise.resolve({ generation: shows.at(-1)! - 1, brain: this.#middles.at(-1)! }); }

  async start(): Promise<void> { await this.#swarm?.setup({ ...setupOf(this.#body, this.stored.seed), ground: this.#ground }); this.#begin(0); this.play(); }
  /** From the first generation again, once the last one has been shown. */
  play(): void { if (this.#at === shows.length - 1 && this.showing?.at === episode) this.#begin(0); this.playing = true; this.#pace.rest(); }
  pause(): void { this.playing = false; }
  hide(hidden: boolean): void { this.hidden = hidden; this.#pace.rest(); }
  setGround(ground: Ground): void { this.#ground = ground; if (this.showing) this.#begin(this.#at); }
  /** The recorded generation nearest to g. */
  show(g: number): void { this.#begin(shows.reduce((best, s, i) => (Math.abs(s - g) < Math.abs(shows[best]! - g) ? i : best), 0)); }
  dispose(): void { this.playing = false; this.#swarm?.dispose(); this.#swarm = null; }

  frame(now: number): void {
    const swarm = this.#swarm, { showing } = this;
    if (!this.playing || this.hidden || !swarm || !showing || this.#busy) return;
    if (showing.at === episode) {
      this.#rested ||= now;
      if (this.held) { if (now - this.#rested > TIME.between) this.#begin(this.#at); }
      else if (this.#at === shows.length - 1) this.playing = false; else if (now - this.#rested > TIME.between) this.#begin(this.#at + 1);
      return;
    }
    const steps = this.#pace.due(now, episode - showing.at);
    if (steps < tick) return;
    // One piece at a time, so that a slow device shows the lesson slowly and never falls behind.
    this.#busy = true; swarm.spent = () => { this.#busy = false; }; swarm.step(steps); swarm.spent = null; showing.at += steps;
    if (showing.at === episode) this.#prove(swarm, showing.generation);
  }
  #begin(at: number): void {
    const swarm = this.#swarm, generation = shows[at]!;
    if (!swarm) return;
    this.#at = at; this.#rested = 0; this.showing = { generation, at: 0 }; this.#pace.again();
    swarm.setGround(this.#ground); swarm.setMiddle(this.#middles[at]!); swarm.perturb(generation); swarm.reset();
  }
  /** The creatures scored what the recording says they did, to the bit, or they did not. */
  #prove(swarm: Swarm, generation: number): void {
    const { showing } = this, was = this.stored.proofs[floorName(this.#ground.floor)]?.[this.#at];
    void swarm.scores().then((scores) => { if (this.showing === showing) this.proven = { generation, same: proofOf(scores) === was }; }, () => {});
  }
}
