/**
 * A recorded lesson, played back. Nothing learns here. The file holds the middle brain of some of a real run's
 * generations, and the twin rebuilds the first creatures of each one and lets them walk, on any floor. What else the
 * world was like is part of the recording.
 */
import type { Body } from '../core/body.ts';
import { floatsFromText } from '../core/bytes.ts';
import { stepsIn, type Swarm } from '../core/engine.ts';
import type { Generation } from '../core/run.ts';
import { SPEC } from '../core/spec.ts';
import type { Ground } from '../core/ground.ts';
import { FREE, worldAt, type Laid, type World } from '../core/world.ts';
import { Pace, type Showing } from '../gpu/scheduler.ts';
import { floorName, laid, LESSON, proofOf, setupOf, type StoredLesson } from '../zoo/lesson.ts';
import { TIME } from './look.ts';

const { tick } = SPEC.world, { shown } = LESSON;

/** It reads like a `Lesson` to the rest of the room. */
export class Recording {
  readonly recorded = true; readonly shown = shown; readonly work = 0;
  readonly stored: StoredLesson; readonly curve: Generation[];
  /** The champion's brain in each generation that can be shown. */
  readonly brains: ReadonlyMap<number, Float32Array>;
  showing: Showing | null = null; playing = false; hidden = false; held = false; trouble: Error | null = null;
  proven: { generation: number; same: boolean } | null = null;
  #body: Body; #swarm: Swarm | null; #worlds: Laid[]; #shows: readonly number[]; #middles: Float32Array[]; #pace = new Pace(); #at = 0; #rested = 0; #busy = false;

  constructor(swarm: Swarm, stored: StoredLesson, body: Body, ground: Ground) {
    this.#swarm = swarm; this.stored = stored; this.#body = body; this.#worlds = laid(stored.worlds ?? [{ from: 1, limits: FREE }], ground, stored.levels); this.#shows = stored.shows ?? LESSON.shows; this.#middles = stored.middles.map(floatsFromText); this.brains = new Map(this.#shows.map((g, i) => [g, this.#middles[i]!]));
    this.curve = stored.champion.map((champion, i) => ({ generation: i + 1, champion, median: stored.median[i]!, best: stored.best[i]!, walking: stored.walking[i]!, exam: { upright: stored.upright[i]!, lengths: stored.lengths[i]!, ...(stored.ahead ? { ate: { ahead: stored.ahead[i]!, behind: stored.behind![i]! } } : {}), ...(stored.climbs ? { past: { climbs: stored.climbs[i]!, ducks: stored.ducks![i]! } } : {}) } }));
  }
  /** Whether its creatures have to eat. */
  get eats(): boolean { return this.stored.ahead !== undefined; }
  /** Whether they learned on a course of hurdles and bars. */
  get sees(): boolean { return this.stored.climbs !== undefined; }
  /** The last generation of the run. */
  get generation(): number { return this.curve.length; }
  /** Whether it has come to its last generation. */
  get over(): boolean { return this.#at === this.#shows.length - 1; }
  get replay(): Swarm | null { return this.#swarm; }
  /** It learned on the flat, and every generation is shown on the floor that is there now. */
  get worlds(): readonly Laid[] { return this.#worlds; }
  worldAt(g: number): Laid { return worldAt(this.#worlds, g)!; }
  /** The run's champion at its end, as nearly as the lesson holds it. */
  champion(): Promise<{ generation: number; brain: Float32Array }> { return Promise.resolve({ generation: this.#shows.at(-1)! - 1, brain: this.#middles.at(-1)! }); }

  async start(): Promise<void> { await this.#swarm?.setup({ ...setupOf(this.#body, this.stored.seed), ...this.#worlds[0]!, eats: this.eats, sees: this.sees }); this.#begin(0); this.play(); }
  play(): void { this.playing = true; this.#pace.rest(); }
  pause(): void { this.playing = false; }
  hide(hidden: boolean): void { this.hidden = hidden; this.#pace.rest(); }
  /** Only the floor can be changed. */
  setWorld({ ground }: Partial<World>): void { if (ground) this.#worlds = this.#worlds.map((w) => ({ ...w, ground })); if (this.showing) this.#begin(this.#at); }
  /** The recorded generation nearest to g. */
  show(g: number): void { this.#begin(this.#shows.reduce((best, s, i) => (Math.abs(s - g) < Math.abs(this.#shows[best]! - g) ? i : best), 0)); }
  dispose(): void { this.playing = false; this.#swarm?.dispose(); this.#swarm = null; }

  frame(now: number): void {
    const swarm = this.#swarm, { showing } = this;
    if (!this.playing || this.hidden || !swarm || !showing || this.#busy) return;
    if (showing.at === showing.long) {
      this.#rested ||= now;
      // The last generation walks again and again, and so does one that is held.
      if (now - this.#rested > TIME.between) this.#begin(this.held || this.over ? this.#at : this.#at + 1);
      return;
    }
    const steps = this.#pace.due(now, showing.long - showing.at);
    if (steps < tick) return;
    // One piece at a time, so that a slow device shows the lesson slowly and never falls behind.
    this.#busy = true; swarm.spent = () => { this.#busy = false; }; swarm.step(steps); swarm.spent = null; showing.at += steps;
    if (showing.at === showing.long) this.#prove(swarm, showing.generation);
  }
  #begin(at: number): void {
    const swarm = this.#swarm, generation = this.#shows[at]!;
    if (!swarm) return;
    this.#at = at; this.#rested = 0; this.showing = { generation, at: 0, long: stepsIn(this, generation) }; this.#pace.again();
    swarm.setWorld(this.worldAt(generation)); swarm.setMiddle(this.#middles[at]!); swarm.perturb(generation); swarm.reset();
  }
  /** The creatures scored what the recording says they did, to the bit, or they did not. */
  #prove(swarm: Swarm, generation: number): void {
    const { showing } = this, was = this.stored.proofs[floorName(this.worldAt(generation).ground.floor)]?.[this.#at];
    void swarm.scores().then((scores) => { if (this.showing === showing) this.proven = { generation, same: proofOf(scores) === was }; }, () => {});
  }
}
