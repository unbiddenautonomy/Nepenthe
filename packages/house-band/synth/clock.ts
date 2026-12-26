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
