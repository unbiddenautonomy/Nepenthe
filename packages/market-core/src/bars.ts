import type { Day } from './calendar.ts';
import { HOURS } from './rulebook.ts';
import type { Paise, Tick } from './units.ts';

export const MINUTE: Tick = 60, MINUTES = (HOURS.closes - HOURS.opens) / MINUTE;

/** Trading over a stretch of time. A session's bar starts at its open. */
export interface Bar { date: Day; /** Where in the day it starts. */ tick: Tick; open: Paise; high: Paise; low: Paise; close: Paise; volume: number }

/**
 * The minute of the session a trade belongs to. The two auctions fall outside the session's own minutes, so the opening one
 * counts in the first minute and the closing one in the last. The last bar then closes where the exchange says the day did.
 */
export const minuteOf = (tick: Tick): number => Math.max(0, Math.min(MINUTES - 1, Math.floor((tick - HOURS.opens) / MINUTE)));

/** One bar from several in a row. */
export function join(bars: readonly Bar[]): Bar {
  const first = bars[0]!, all = { ...first, close: bars[bars.length - 1]!.close, volume: 0 };
  for (const b of bars) { all.high = Math.max(all.high, b.high); all.low = Math.min(all.low, b.low); all.volume += b.volume; }
  return all;
}

/** Builds the minutes of one day from its trades, as they come. */
export class MinuteBars {
  readonly bars: Bar[] = [];
  private readonly date: Day;
  constructor(date: Day) { this.date = date; }

  add(tick: Tick, px: Paise, qty: number): void {
    const starts = HOURS.opens + minuteOf(tick) * MINUTE, bar = this.bars[this.bars.length - 1];
    if (!bar || bar.tick !== starts) { this.bars.push({ date: this.date, tick: starts, open: px, high: px, low: px, close: px, volume: qty }); return; }
    bar.high = Math.max(bar.high, px);
    bar.low = Math.min(bar.low, px);
    bar.close = px;
    bar.volume += qty;
  }
}
