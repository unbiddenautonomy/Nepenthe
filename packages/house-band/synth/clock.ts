/** Where every bar and sixteenth note falls, in samples. Each is worked out from the start and never added up, so nothing drifts. */
import { STEPS } from '../core/link.ts';

export interface Clock {
  /** The sample a bar starts on. */
  bar(bar: number): number;
  /** The sample a step starts on, counted from its bar. Steps past the bar's end run on into the next. */
  step(step: number): number;
}
export function clockOf(tempo: number, swing: number, rate: number): Clock {
  const bar = (240 * rate) / tempo, pair = bar / (STEPS / 2);
  return {
    bar: (n) => Math.round(n * bar),
    step: (s) => Math.round(Math.floor(s / 2) * pair + (s % 2 ? (pair * swing) / 100 : 0)),
  };
}

/** The tempos a visitor may ask for, in beats a minute. */
export const SLOWEST = 90, FASTEST = 150;
interface Mark { bar: number; step: number; tempo: number; clock: Clock; at: number }
/** A clock whose tempo can change on any sixteenth note. What came before the change stays where it was. */
export class Timeline {
  private marks: Mark[]; private readonly swing: number; private readonly rate: number;
  constructor(tempo: number, swing: number, rate: number) { this.swing = swing; this.rate = rate; this.marks = [{ bar: 0, step: 0, tempo, clock: clockOf(tempo, swing, rate), at: 0 }]; }
  private mark(bar: number, step: number): Mark { return this.marks.findLast((m) => bar > m.bar || (bar === m.bar && step >= m.step)) ?? this.marks[0]!; }
  /** The sample a step of a bar starts on. */
  at(bar: number, step = 0): number { const m = this.mark(bar, step); return m.at + m.clock.bar(bar - m.bar) + m.clock.step(step); }
  tempo(bar: number, step: number): number { return this.mark(bar, step).tempo; }
  /** The clock in use now. */
  get clock(): Clock { return this.marks.at(-1)!.clock; }
  /** Goes on at another tempo from a step, which itself does not move. */
  turn(bar: number, step: number, tempo: number): void {
    const clock = clockOf(tempo, this.swing, this.rate);
    // Only the change before this one can still be asked about.
    this.marks = [this.marks.at(-1)!, { bar, step, tempo, clock, at: this.at(bar, step) - clock.step(step) }];
  }
}
