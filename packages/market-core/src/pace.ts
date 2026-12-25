/** The speeds a day can be held at, in market seconds for each real one. */
export const SPEEDS = [1, 5, 20, 60, 120] as const;
/** After a longer gap than this, as when a laptop wakes, the market carries on from where it was. */
const LONGEST_GAP = 1000;

/** Turns real time into whole ticks. Whoever has a clock says how long has passed, so the market never reads one and never knows its own speed. */
export class Pace {
  speed: number;
  paused = false;
  private owed = 0;
  constructor(speed: number) { this.speed = speed; }

  /** The ticks due now that so many real milliseconds have passed. */
  pass(ms: number): number {
    if (this.paused) return 0;
    this.owed += Math.min(ms, LONGEST_GAP) / 1000 * this.speed;
    const due = Math.floor(this.owed);
    this.owed -= due;
    return due;
  }
}
