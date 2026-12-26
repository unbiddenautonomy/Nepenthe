/** One bar. `time` is in seconds, and reads as Indian wall-clock time when shown as if it were UTC, which is how the chart library shows it. */
export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number; /** Shares for which the buyer arrived, and the seller, where the feed knows. */ bought?: number | undefined; sold?: number | undefined }

const DAY = 86_400;
/** Continuous trading starts at 09:15, and bars of any length are counted from it. */
export const OPENS = 9.25 * 3600;

export const dayOf = (time: number): number => Math.floor(time / DAY);

/** Longer bars from shorter ones. A bar never crosses a session. `seconds` of a day or more gives one bar a day. */
export function gather(bars: readonly Bar[], seconds: number): Bar[] {
  const out: Bar[] = [];
  let now: Bar | undefined;
  for (const b of bars) {
    const day = dayOf(b.time) * DAY, time = seconds >= DAY ? day : day + OPENS + Math.floor((b.time - day - OPENS) / seconds) * seconds;
    if (now?.time !== time) { now = { ...b, time }; out.push(now); continue; }
    now.high = Math.max(now.high, b.high);
    now.low = Math.min(now.low, b.low);
    now.close = b.close;
    now.volume += b.volume;
  }
  return out;
}

/** Bricks of one size, whatever time they took. A turn needs two bricks, as is usual. */
export function renko(bars: readonly Bar[], size: number): (Bar & { up: boolean })[] {
  const out: (Bar & { up: boolean })[] = [], first = bars[0];
  if (!first) return out;
  // The last brick spans low to high. The price must pass its far edge by a whole brick to turn.
  let low = Math.floor(first.open / size) * size, high = low, volume = 0;
  for (const b of bars) {
    volume += b.volume;
    for (;;) {
      const up = b.close >= high + size, down = b.close <= low - size;
      if (!up && !down) break;
      const open = up ? high : low, close = up ? high + size : low - size;
      out.push({ time: b.time, open, close, high: Math.max(open, close), low: Math.min(open, close), volume, up });
      low = Math.min(open, close);
      high = Math.max(open, close);
      volume = 0;
    }
  }
  return out;
}

/** Where moments fall along a chart's bars, so that a drawing keeps its place when the interval changes. */
export class TimeLine {
  private readonly times: readonly number[];
  private readonly step: number;

  /** `step` is the usual gap between bars, for moments past the last one. */
  constructor(times: readonly number[], step: number) { this.times = times; this.step = step; }

  /** The place of a moment, counted in bars, with a fraction inside a bar. */
  place(time: number): number {
    const { times, step } = this, last = times.length - 1;
    if (last < 0) return 0;
    if (time <= times[0]!) return (time - times[0]!) / step;
    if (time >= times[last]!) return last + (time - times[last]!) / step;
    let lo = 0, hi = last;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid]! <= time) lo = mid; else hi = mid; }
    // Overnight takes no room on the chart, so a gap counts as one bar.
    return lo + Math.min(1, (time - times[lo]!) / Math.min(step, times[hi]! - times[lo]!));
  }

  /** The moment at a place. */
  time(place: number): number {
    const { times, step } = this, last = times.length - 1;
    if (last < 0) return 0;
    if (place <= 0) return times[0]! + place * step;
    if (place >= last) return times[last]! + (place - last) * step;
    const i = Math.floor(place);
    return times[i]! + (place - i) * Math.min(step, times[i + 1]! - times[i]!);
  }
}
