/** The arithmetic the sound thread uses to report on itself. None of it touches the music. */
import { STEPS } from '../core/link.ts';
import type { Clock } from '../synth/clock.ts';

/** Finds the sixteenth notes that begin inside a stretch of samples. */
export class Steps {
  private bar = 0; private step: number; private readonly clock: Clock;
  constructor(clock: Clock, step = 0) { this.clock = clock; this.step = step; }
  /** Calls back for each step that starts before `until`, with the sample it starts on. Bars count from where the band began. */
  before(until: number, found: (bar: number, step: number, at: number) => void): void {
    for (;;) {
      const at = this.clock.bar(this.bar) + this.clock.step(this.step);
      if (at >= until) return;
      found(this.bar, this.step, at);
      if (++this.step === STEPS) { this.step = 0; this.bar++; }
    }
  }
}

/**
 * Notices when the speakers ran out of sound. The sound's clock stands still during a gap and the wall clock does not,
 * so the distance between them grows by the length of the gap and stays there.
 */
export class Gaps {
  late = 0;
  private near = Infinity; private before = Infinity; private began = -Infinity;
  /** Both times are in milliseconds. A browser asks for blocks in bursts, so only the closest pair in each half second counts. */
  note(wall: number, sound: number): void {
    if (this.began === -Infinity) this.began = sound;
    this.near = Math.min(this.near, wall - sound);
    if (sound - this.began < 500) return;
    // More than a second is a phone call or a closed lid, and not a late block.
    const grew = this.near - this.before;
    if (grew > 8 && grew < 1000) this.late++;
    this.before = this.near; this.near = Infinity; this.began = sound;
  }
  /** Starts afresh after a pause, and keeps the count. */
  settle(): void { this.near = this.before = Infinity; this.began = -Infinity; }
}

/** Decides when the band should do less, from the load and the gaps in each half second. It never goes back up while the page is open. */
export class Easing {
  level = 0; private heavy = 0; private seen = 0; private rest = 0;
  judge(load: number, late: number): number {
    const slipped = late > this.seen;
    this.seen = late;
    this.heavy = load > 0.6 ? this.heavy + 1 : 0;
    if (this.rest > 0) { this.rest--; return this.level; }
    if (this.level < 2 && (this.heavy >= 2 || slipped)) { this.level++; this.heavy = 0; this.rest = 6; }
    return this.level;
  }
}
