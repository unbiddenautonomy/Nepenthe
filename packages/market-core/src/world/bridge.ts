import type { Stream } from '../random.ts';

/** A random path whose end is already settled. Each step is drawn as it comes, and together they arrive where the path was sent. */
export class Bridge {
  at = 0;
  private to = 0;
  private left = 0;
  private readonly draws: Stream;
  /** How far one step usually goes. */
  private readonly step: number;

  constructor(draws: Stream, step: number) { this.draws = draws; this.step = step; }

  /** Sets off for a place, to be reached in so many steps. */
  aim(to: number, steps: number): void { this.to = to; this.left = steps; }

  next(): number {
    const { left } = this;
    if (left <= 0) throw new Error('This path has arrived');
    this.left--;
    // The draw is spent on the last step too, so every path spends as many draws as it has steps.
    const draw = this.draws.normal();
    this.at = left === 1 ? this.to : this.at + (this.to - this.at) / left + this.step * Math.sqrt((left - 1) / left) * draw;
    return this.at;
  }
}
