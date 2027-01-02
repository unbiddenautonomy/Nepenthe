import { MINUTES, minuteOf, type Bar } from '../bars.ts';

/**
 * The minutes from the open at which it is counted how much of a day's trade is done. Much of it is done early and late, and little over
 * lunch, so "twice as busy as usual" has to mean as usual by this time. The last minute holds the closing auction, and is left out.
 */
export const COUNTED: readonly number[] = [1, 5, 15, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, MINUTES - 1];
/** The share of all that traded in some days of a company which was done by each of those minutes, from 0 to 1. */
export function doneIn(days: readonly (readonly Bar[])[]): number[] {
  const done = COUNTED.map(() => 0);
  let all = 0;
  for (const bars of days) for (const { tick, volume } of bars) { const minute = minuteOf(tick); all += volume; COUNTED.forEach((by, i) => { if (minute < by) done[i]! += volume; }); }
  return done.map((n) => (all ? n / all : 0));
}
