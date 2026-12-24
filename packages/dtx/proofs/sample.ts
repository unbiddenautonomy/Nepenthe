import type { FootprintBar } from '../src/chart/footprint.ts';
import { OPENS, type Bar } from '../src/chart/bars.ts';
import type { UTCTimestamp } from 'lightweight-charts';

/** Made-up bars for the proofs. They come from a dice roll and not from the market core. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  // mulberry32, by Tommy Ettinger, public domain.
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const bell = (roll: () => number): number => Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());

const DAY = 86_400, MINUTES = 375;
/** Weekdays up to and including a date, oldest first. */
export function weekdays(last: string, count: number): number[] {
  const out: number[] = [];
  for (let d = Date.parse(`${last}T00:00:00Z`) / 1000; out.length < count; d -= DAY) if (![0, 6].includes(new Date(d * 1000).getUTCDay())) out.unshift(d);
  return out;
}

export interface Path { seed: number; from: number; daily: number; tick: number; volume: number; days: number[]; lastMinutes?: number; bend?: (day: number, minute: number) => number }

/** One-minute bars. Moves are larger near the open and the close, and come in clusters. `bend` adds a push of its own, as a fraction. */
export function minutes({ seed, from, daily, tick, volume, days, lastMinutes = MINUTES, bend }: Path): Bar[] {
  const roll = dice(seed), out: Bar[] = [], snap = (p: number) => Math.round(Math.round(p / tick) * tick * 100) / 100;
  let price = from, heat = 1;
  days.forEach((day, d) => {
    if (d) price *= 1 + bell(roll) * daily * 0.5;
    for (let m = 0; m < (d === days.length - 1 ? lastMinutes : MINUTES); m++) {
      const shape = 0.7 + 1.5 * Math.exp(-m / 25) + 0.8 * Math.exp(-(MINUTES - m) / 20);
      heat = Math.max(0.35, 0.94 * heat + 0.06 + 0.16 * Math.abs(bell(roll)) - 0.128);
      const sigma = daily * 0.85 / Math.sqrt(MINUTES) * shape * heat, open = snap(price), steps = [open];
      let at = price;
      for (let i = 0; i < 8; i++) { at *= 1 + bell(roll) * sigma / Math.sqrt(8); steps.push(snap(at)); }
      price = at * (1 + (bend?.(d, m) ?? 0));
      steps.push(snap(price));
      const high = Math.max(...steps), low = Math.min(...steps);
      out.push({ time: day + OPENS + m * 60, open, high, low, close: snap(price), volume: Math.round(volume / MINUTES * shape * heat * (0.5 + roll()) * (1 + 60 * (high - low) / open / Math.max(1e-6, daily))) });
    }
  });
  return out;
}

/** Splits bars by price, leaning the volume the way each bar went. */
export function split(bars: readonly Bar[], step: number, seed: number): FootprintBar[] {
  const roll = dice(seed);
  return bars.map((b) => {
    const cells: FootprintBar['cells'] = [], low = Math.floor(b.low / step), high = Math.ceil(b.high / step), centre = (b.open + b.close) / 2 / step;
    const weights = Array.from({ length: high - low + 1 }, (_, i) => Math.exp(-(((low + i - centre) / Math.max(1, (high - low) / 2.2)) ** 2)) * (0.6 + 0.8 * roll())), sum = weights.reduce((a, w) => a + w, 0);
    weights.forEach((w, i) => {
      const all = b.volume * w / sum, share = Math.min(0.95, Math.max(0.05, 0.5 + 0.12 * Math.sign(b.close - b.open) + 0.18 * bell(roll)));
      cells.push({ price: (low + i) * step, bought: Math.round(all * share), sold: Math.round(all * (1 - share)) });
    });
    return { time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close, cells };
  });
}
