import type { Stream } from '../random.ts';

/** A random path whose end is already settled. Each step is drawn as it comes, and together they arrive where the path was sent. */
export class Bridge {
  at = 0;
  private to = 0;
  private left = 0;
  /** How lively each step is when they differ, in squares, and what is left of those. */
  private sizes: Float64Array | undefined;
  private rest = 0;
  private readonly draws: Stream;
  /** How far one step usually goes. */
  private readonly step: number;
  private times = 1;

  constructor(draws: Stream, step: number) { this.draws = draws; this.step = step; }

  /** Sets off for a place, to be reached in so many steps, each `times` as long as a usual one. */
  aim(to: number, steps: number, times = 1): void { this.to = to; this.left = steps; this.times = times; }
  /** Sets off for a place in as many steps as there are sizes, each of its own. */
  aimThrough(to: number, sizes: Float64Array): void { this.to = to; this.left = sizes.length; this.sizes = sizes.map((x) => x * x); this.rest = this.sizes.reduce((a, b) => a + b, 0); }

  next(): number {
    const { left } = this;
    if (left <= 0) throw new Error('This path has arrived');
    this.left--;
    // The draw is spent on the last step too, so every path spends as many draws as it has steps.
    const draw = this.draws.normal();
    if (left === 1) this.at = this.to;
    else if (this.sizes) {
      const size = this.sizes[this.sizes.length - left]!, part = size / this.rest;
      this.at += (this.to - this.at) * part + this.step * Math.sqrt(size * (1 - part)) * draw;
      this.rest -= size;
    } else this.at += (this.to - this.at) / left + this.step * this.times * Math.sqrt((left - 1) / left) * draw;
    return this.at;
  }
}
