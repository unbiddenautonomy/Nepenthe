import { MINUTE, MINUTES, type Bar } from './bars.ts';
import { HOURS } from './rulebook.ts';
import type { Paise } from './units.ts';

/** Minutes that Togetherness looks back on, and minutes of one of its steps. A step of one minute is mostly the bounce between bid and offer. */
const WINDOW = 30, STEP = 5;

/** All companies as one crowd, at the end of one minute. */
export interface Reading {
  /** How many stand above yesterday's close, and how many below. */
  readonly up: number; readonly down: number;
  /** How many stand above the average price that was paid for them today. */
  readonly above: number;
  /** How far apart their changes of today are: one standard deviation, in percent. */
  readonly apart: number;
  /** How alike any two of them moved in the last half hour, as an average correlation. Left out until half an hour is over. */
  readonly together?: number;
}

/** Follows a day minute by minute. It is told of whole minutes alone, so the same day reads the same however it was run. */
export class Breadth {
  readonly all: Reading[] = [];
  private readonly before: readonly Paise[];
  /** What each stood at when each minute ended, with the close before the day in front. */
  private readonly stood: Paise[][];
  private readonly worth: number[];
  private readonly traded: number[];

  constructor(before: readonly Paise[]) {
    this.before = before;
    this.stood = before.map((px) => [px]);
    this.worth = before.map(() => 0);
    this.traded = before.map(() => 0);
  }

  /** One minute of each company, in order. One that did not trade has no bar. */
  add(minute: readonly (Bar | undefined)[]): Reading {
    const { before, stood, worth, traded } = this;
    let up = 0, down = 0, above = 0, sum = 0, squares = 0;
    minute.forEach((bar, c) => {
      const px = bar?.close ?? stood[c]!.at(-1)!, moved = px / before[c]! - 1;
      stood[c]!.push(px);
      if (bar) { traded[c]! += bar.volume; worth[c]! += bar.volume * (bar.high + bar.low + bar.close) / 3; }
      if (px > before[c]!) up++; else if (px < before[c]!) down++;
      if (px * traded[c]! > worth[c]!) above++;
      sum += moved;
      squares += moved * moved;
    });
    const many = before.length, together = this.alike(), reading = { up, down, above, apart: 100 * Math.sqrt(Math.max(0, squares / many - (sum / many) * (sum / many))), ...(together === undefined ? {} : { together }) };
    this.all.push(reading);
    return reading;
  }

  /** The average correlation of any two. When each is brought to the same size, it follows from how large they are added up. */
  private alike(): number | undefined {
    const ends = this.stood[0]!.length - 1;
    if (ends < WINDOW) return undefined;
    // Every step begins and ends today, so the night is in none of them.
    const steps = WINDOW - STEP, whole = Array.from({ length: steps }, () => 0);
    let many = 0;
    for (const at of this.stood) {
      const moves = whole.map((_, i) => { const to = ends - i; return at[to]! / at[to - STEP]! - 1; }), mean = moves.reduce((a, x) => a + x, 0) / steps, size = Math.sqrt(moves.reduce((a, x) => a + (x - mean) * (x - mean), 0) / steps);
      if (!size) continue;
      many++;
      moves.forEach((x, i) => { whole[i]! += (x - mean) / size; });
    }
    return many < 2 ? undefined : (whole.reduce((a, x) => a + x * x, 0) / steps - many) / (many * (many - 1));
  }
}

/** Reads a whole day from each company's minutes, which may have gaps. */
export function breadthOf(before: readonly Paise[], days: readonly (readonly Bar[])[]): readonly Reading[] {
  const all = new Breadth(before), at = days.map(() => 0);
  for (let m = 0; m < MINUTES; m++) all.add(days.map((bars, c) => { const bar = bars[at[c]!]; if (bar?.tick !== HOURS.opens + m * MINUTE) return undefined; at[c]!++; return bar; }));
  return all.all;
}

/** The middle one of some numbers. */
export function middle(all: readonly number[]): number {
  const sorted = [...all].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}
