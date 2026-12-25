import type { Tick } from './units.ts';

/** The visitor's press: how often it prints, and how the crowd tires of one voice. */
export const PRESS = {
  reset: 600 as Tick,
  length: 80,
  /** Each headline costs this much credibility out of 100, and it returns evenly over `returns`. */
  cost: 25,
  returns: 3600 as Tick,
  /** What saying the same thing about the same company again counts for. */
  repeat: 0.5,
};

/** The credibility, from 0 to 100, that a headline printed now would carry. */
export function credibility(sent: readonly { tick: Tick; ticker: string; way: number }[], tick: Tick, ticker: string, way: number): number {
  let left = 100;
  for (const s of sent) left -= PRESS.cost * Math.max(0, 1 - (tick - s.tick) / PRESS.returns);
  const last = sent[sent.length - 1];
  return Math.max(0, Math.round(left * (last && last.ticker === ticker && last.way === way ? PRESS.repeat : 1)));
}
