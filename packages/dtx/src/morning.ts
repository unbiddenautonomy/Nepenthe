import type { Desk } from './contract/connect.ts';
import type { Time } from './contract/feed.ts';

/** The desk opens with the first three quarters of an hour of trading behind it, so that there is something to read. */
const MORNING = 3600;
/** Seconds of it played at a time, and the milliseconds each stretch may take before the next is made longer. */
const STRIDE = 60, LONGEST = 600, BEAT = 50;

/** Plays the morning behind the desk that is put in front of it, and gives the time at which the visit begins. */
export function playMorning({ controls, feed }: Desk): Time {
  const begins = feed.clock().time, end = begins + MORNING;
  if (!controls) return end;
  // Each stretch is asked for once the last is on the screen, so that a click in the meantime is not kept waiting behind all of them.
  let due = begins, asked = performance.now();
  const stop = feed.onClock((c) => {
    if (c.time >= end) stop();
    else if (c.time >= due) { const now = performance.now(), stride = Math.min(LONGEST, STRIDE * Math.ceil((now - asked) / BEAT)); asked = now; due = Math.min(end, c.time + stride); controls.step(due - c.time); }
  });
  controls.step(1);
  return end;
}
