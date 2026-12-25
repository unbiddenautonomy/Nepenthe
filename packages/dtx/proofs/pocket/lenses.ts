/** The nine lenses. Each is one question, a few studies that answer it, and a reading in words. The candles are never theirs to change. */
import type { Bar } from '../../src/chart/bars.ts';
import { rupees } from '../../src/ui/figures.tsx';
import { bell, dice } from '../sample.ts';
import type { Company } from './sample.ts';

export const LENSES = ['Price', 'Trend', 'Momentum', 'Volatility', 'Participation', 'Pressure', 'Positioning', 'Relative strength', 'News'] as const;
export type LensName = (typeof LENSES)[number];
export const ASKS: Record<LensName, string> = {
  Price: 'What is the price doing, with nothing in the way?', Trend: 'Which way is it going, and how strongly?', Momentum: 'Is the move speeding up or tiring?', Volatility: 'How far is a normal move right now?',
  Participation: 'How much volume is behind it?', Pressure: 'Who is pushing now?', Positioning: 'What are futures and options traders set up for?', 'Relative strength': 'Is it leading or lagging the index?', News: 'What is known, and has the price taken it in?',
};
export interface Lens {
  /** Lines over the candles. The first is drawn in the accent. */
  over: number[][];
  pane: { label: string; kind: 'line' | 'bars' | 'signed'; values: number[]; guides?: number[]; range?: [number, number]; show: (n: number) => string };
  /** What the pane says now. */
  says: string;
  flagged?: boolean;
}

const smooth = (x: number[], n: number, share = 2 / (n + 1)): number[] => { let e = x[0]!; return x.map((v) => (e += (v - e) * share)); };
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const window = (x: number[], n: number, make: (part: number[]) => number) => x.map((_, i) => make(x.slice(Math.max(0, i - n + 1), i + 1)));
const closes = (b: Bar[]) => b.map((x) => x.close);
export const range = (b: Bar[]): number[] => smooth(b.map((x, i) => (i ? Math.max(x.high, b[i - 1]!.close) - Math.min(x.low, b[i - 1]!.close) : x.high - x.low)), 14, 1 / 14);
export function rsi(b: Bar[]): number[] {
  const move = b.map((x, i) => (i ? x.close - b[i - 1]!.close : 0)), up = smooth(move.map((m) => Math.max(0, m)), 14, 1 / 14), down = smooth(move.map((m) => Math.max(0, -m)), 14, 1 / 14);
  return up.map((u, i) => (u + down[i]! ? 100 * u / (u + down[i]!) : 50));
}
export function strength(b: Bar[]): number[] {
  const part = (which: 1 | -1) => smooth(b.map((x, i) => { if (!i) return 0; const up = x.high - b[i - 1]!.high, down = b[i - 1]!.low - x.low, [mine, other] = which > 0 ? [up, down] : [down, up]; return mine > other && mine > 0 ? mine : 0; }), 14, 1 / 14);
  const up = part(1), down = part(-1);
  return smooth(up.map((u, i) => (u + down[i]! ? 100 * Math.abs(u - down[i]!) / (u + down[i]!) : 0)), 14, 1 / 14);
}
const today = (b: Bar[]) => b.findIndex((x) => Math.floor(x.time / 86_400) === Math.floor(b.at(-1)!.time / 86_400));
export const crowded = (b: Bar[]): number[] => { const usual = window(b.map((x) => x.volume), 60, mean); return b.map((x, i) => x.volume / usual[i]!); };

export function lens(name: LensName, c: Company): Lens {
  const b = c.bars, x = closes(b), last = x.at(-1)!, roll = dice(c.seed * 7 + LENSES.indexOf(name)), way = (n: number) => (n > 0 ? 'rising' : 'falling');
  switch (name) {
    case 'Price': { const v = b.map((y) => y.volume), now = mean(crowded(b).slice(-10)); return { over: [], pane: { label: 'Volume', kind: 'bars', values: v, show: (n) => (n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : `${Math.round(n / 1000)}k`) }, says: now > 1.25 ? 'heavier than the last hour' : now < 0.8 ? 'lighter than the last hour' : 'usual for this hour' }; }
    case 'Trend': { const fast = smooth(x, 20), slow = smooth(x, 50), v = strength(b), now = v.at(-1)!; return { over: [fast, slow], pane: { label: 'ADX 14', kind: 'line', values: v, guides: [25], range: [0, 60], show: (n) => n.toFixed(0) }, says: now > 25 ? `a real trend, ${way(fast.at(-1)! - fast.at(-10)!)}` : 'no clear trend yet' }; }
    case 'Momentum': { const v = rsi(b), now = v.at(-1)!; return { over: [], pane: { label: 'RSI 14', kind: 'line', values: v, guides: [30, 70], range: [15, 85], show: (n) => n.toFixed(0) }, says: now > 70 ? 'stretched' : now > 55 ? 'strong, and not stretched' : now < 30 ? 'washed out' : now < 45 ? 'weak' : 'balanced' }; }
    case 'Volatility': { const middle = window(x, 20, mean), wide = window(x, 20, (p) => { const m = mean(p); return Math.sqrt(mean(p.map((y) => (y - m) ** 2))); }), v = range(b); return { over: [middle.map((m, i) => m + 2 * wide[i]!), middle.map((m, i) => m - 2 * wide[i]!)], pane: { label: 'ATR 14', kind: 'line', values: v, show: (n) => rupees(n) }, says: 'rupees in a usual minute' }; }
    case 'Participation': { let worth = 0, volume = 0; const start = today(b), fair = b.map((y, i) => { if (i < start) return NaN; worth += (y.high + y.low + y.close) / 3 * y.volume; volume += y.volume; return worth / volume; }), v = crowded(b); return { over: [fair], pane: { label: 'Against usual', kind: 'bars', values: v, guides: [1], show: (n) => `${n.toFixed(1)}×` }, says: `price ${last > fair.at(-1)! ? 'above' : 'below'} the day’s average` }; }
    case 'Pressure': { const v = b.map((y) => y.volume * Math.max(-0.7, Math.min(0.7, (y.close - y.open) / Math.max(c.tick, y.high - y.low) * 0.5 + bell(roll) * 0.12))), five = v.slice(-5).reduce((a, n) => a + n, 0); return { over: [], pane: { label: 'Delta', kind: 'signed', values: v, guides: [0], show: (n) => `${n < 0 ? '−' : '+'}${Math.round(Math.abs(n) / 1000)}k` }, says: five > 0 ? 'buyers paid up in the last five minutes' : 'sellers hit bids in the last five minutes' }; }
    case 'Positioning': { let open = 100; const v = x.map((y, i) => (open += (i ? Math.abs(y - x[i - 1]!) / y * 260 * (0.4 + roll()) - 0.055 : 0) + bell(roll) * 0.03)), up = v.at(-1)! > v.at(-60)!, rose = last > x.at(-60)!; return { over: [], pane: { label: 'Open interest', kind: 'line', values: v, show: (n) => `${n.toFixed(1)}` }, says: up ? (rose ? 'new longs are building' : 'new shorts are building') : rose ? 'shorts are closing' : 'longs are leaving' }; }
    case 'Relative strength': { let index = 1; const start = today(b), v = x.map((y, i) => { if (i > start) index *= 1 + bell(roll) * 0.00016 + 0.00002; return i < start ? NaN : 100 * y / x[start]! / index; }); return { over: [], pane: { label: 'Against NIFTY 50™', kind: 'line', values: v, guides: [100], show: (n) => n.toFixed(2) }, says: v.at(-1)! > 100 ? 'leading since the open' : 'lagging since the open' }; }
    case 'News': { const start = b.length - 21, v = x.map((y, i) => (i < start ? 0 : (y / x[start]! - 1) * 100)); return { over: [], pane: { label: 'Since the headline', kind: 'signed', values: c.news ? v : x.map(() => 0), guides: [0], show: (n) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2)}%` }, says: c.news ? 'most of it came in four minutes' : 'nothing on this name today', flagged: !!c.news }; }
  }
}

export interface Evidence { of: LensName; /** -2 to 2 where the row leans, or 0 to 2 where it only describes. */ at: number; leans: boolean; word: string; apart: string; right: number; cases: number; lasts: string }
/** One row for each question. A row counts once, however many studies are inside it, and nothing adds the rows up. */
export function evidence(c: Company): Evidence[] {
  const b = c.bars, x = closes(b), fast = smooth(x, 20), atr = range(b), now = (v: number[]) => v.at(-1)!, step = (n: number, small: number, large: number) => Math.sign(n) * (Math.abs(n) > large ? 2 : Math.abs(n) > small ? 1 : 0), roll = dice(c.seed * 3);
  const pushed = (Object.values(c.pressure) as [number, number][]).reduce((a, [n]) => a + n, 0) / 3;
  const lean = (n: number) => (['Down strongly', 'Down', 'Flat', 'Up', 'Up strongly'] as const)[n + 2]!, row = (of: LensName, at: number, leans: boolean, words: readonly string[], lasts: string): Evidence =>
    ({ of, at, leans, word: leans ? (of === 'News' && !c.news ? 'None today' : lean(at)) : words[at]!, apart: ['agree', 'agree', 'mostly agree', 'disagree'][Math.floor(roll() * 4)]!, right: Math.round(47 + roll() * 14), cases: 40 + Math.floor(roll() * 380), lasts });
  const wild = now(atr) / mean(atr), busy = mean(crowded(b).slice(-10));
  return [
    row('Trend', step((now(fast) - fast.at(-10)!) / now(atr), 0.25, 1.4), true, [], 'Hours'), row('Momentum', step(now(rsi(b)) - 50, 6, 18), true, [], 'Minutes'), row('Volatility', wild > 1.25 ? 2 : wild < 0.75 ? 0 : 1, false, ['Quiet', 'Normal', 'Wide'], 'Hours'),
    row('Participation', busy > 1.25 ? 2 : busy < 0.75 ? 0 : 1, false, ['Thin', 'Normal', 'Heavy'], 'Hours'), row('Pressure', step(pushed, 0.08, 0.35), true, [], 'Seconds'), row('Positioning', step(bell(roll) + c.change, 0.5, 1.8), true, [], 'Days'),
    row('Relative strength', step(c.change - 0.31, 0.15, 1.2), true, [], 'Days'), row('News', c.news ? 1 : 0, true, [], 'Hours'),
  ];
}
