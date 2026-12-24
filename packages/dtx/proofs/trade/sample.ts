/** A made-up moment for the look test: Thursday, 24 December 2026, two minutes past eleven. No order book made these prices. */
import universe from '../../../market-core/rulebook/universe.json' with { type: 'json' };
import { OPENS, type Bar } from '../../src/chart/bars.ts';
import type { Working } from '../../src/ui/chip.tsx';
import { bell, dice, minutes, weekdays } from '../sample.ts';

export const NAME = 'RELIANCE', TICK = 0.1, SIMULATED = true;
export const LAST = 1386.4, BEFORE = 1377.5;
export const NOW = '11:02:14';

export interface Row { id: string; name: string; industry: string; last: number; change: number; path: number[]; held?: boolean; news?: boolean }
const roll = dice(41), sectors = new Map<string, number>(), dp = (n: number, to = 100) => Math.round(n * to) / to;
const tickOf = (p: number) => (p < 250 ? 0.01 : p < 1000 ? 0.05 : p < 5000 ? 0.1 : p < 10_000 ? 0.5 : 1);
export const rows: Row[] = [...universe.companies].sort((a, b) => b.weight - a.weight).map((c) => {
  if (!sectors.has(c.industry)) sectors.set(c.industry, bell(roll) * 0.006);
  const change = c.id === NAME ? LAST / BEFORE - 1 : 0.0024 * c.beta + sectors.get(c.industry)! + bell(roll) * c.volatility * 0.32, close = c.id === NAME ? BEFORE : c.level * (1 + bell(roll) * 0.05);
  const path = [0];
  for (let i = 1; i < 28; i++) path.push(path[i - 1]! + bell(roll) * 0.18);
  const end = path[27]!, tick = tickOf(close);
  return {
    id: c.id, name: c.name, industry: c.industry, last: dp(Math.round(close * (1 + change) / tick) * tick), change: change * 100,
    // The line is bent to end where the change says it does.
    path: path.map((v, i) => v + (Math.sign(change) * (0.7 + Math.abs(change) * 40) - end) * i / 27),
    ...(['RELIANCE', 'HDFCBANK', 'TCS'].includes(c.id) ? { held: true } : {}), ...(['RELIANCE', 'INFY'].includes(c.id) ? { news: true } : {}),
  };
});
export const lastOf = (id: string): number => rows.find((r) => r.id === id)!.last;

export const indices = [
  { id: 'NIFTY 50', last: 25_862.4, change: 0.31, path: walk(5, 0.2) }, { id: 'NIFTY BANK', last: 64_580.15, change: -0.12, path: walk(8, -0.1) }, { id: 'INDIA VIX', last: 16.84, change: -2.1, path: walk(12, -0.2) },
];
function walk(seed: number, lean: number): number[] { const r = dice(seed), out = [0]; for (let i = 1; i < 40; i++) out.push(out[i - 1]! + bell(r) * 0.5 + lean); return out; }

/** Yesterday, then this morning led through a few prices: a gap up, a sag into 10:40, a headline and the run after it. */
export const bars: Bar[] = (() => {
  const days = weekdays('2026-12-24', 2), before = minutes({ seed: 21, from: 1371, daily: 0.0152, tick: TICK, volume: 8_500_000, days: [days[0]!] });
  const shift = BEFORE - before.at(-1)!.close, r = dice(77), snap = (p: number) => dp(Math.round(p / TICK) * TICK);
  const old = before.map((b) => ({ ...b, open: snap(b.open + shift), high: snap(b.high + shift), low: snap(b.low + shift), close: snap(b.close + shift) }));
  const guide: [number, number][] = [[0, 1380.2], [9, 1383.8], [20, 1378.9], [34, 1379.9], [52, 1374.6], [66, 1376.1], [79, 1372.8], [86, 1374.0], [89, 1379.6], [94, 1384.9], [99, 1382.4], [103, 1384.6], [107, LAST]];
  const at = (m: number) => { const i = Math.max(1, guide.findIndex(([x]) => x >= m)), [a, p] = guide[i - 1]!, [b, q] = guide[i]!; return p + (q - p) * (m - a) / (b - a); };
  let was = 1380.2;
  const today = Array.from({ length: 107 }, (_, m) => {
    const loud = m > 85 && m < 97 ? 2.2 : m < 12 ? 1.6 : 1, close = m === 106 ? LAST : snap(at(m + 1) + bell(r) * 0.32 * loud), open = snap(was);
    was = close;
    const reach = () => Math.abs(bell(r)) * 0.38 * loud;
    return { time: days[1]! + OPENS + m * 60, open, close, high: snap(Math.max(open, close) + reach()), low: snap(Math.min(open, close) - reach()), volume: Math.round((30_000 + 74_000 * Math.exp(-m / 14)) * loud * (0.5 + r())) };
  });
  return [...old, ...today];
})();
export const minute = (clock: string): number => { const [h, m] = clock.split(':').map(Number); return bars.at(-1)!.time - (bars.at(-1)!.time % 86_400) + h! * 3600 + m! * 60; };

export const position = { qty: 200, average: 1381.2 };
export const orders: Working[] = [
  { id: 1, side: 'B', qty: 100, type: 'Limit', price: 1384.5 }, { id: 2, side: 'S', qty: 200, type: 'Stop', price: 1376.5 }, { id: 3, side: 'S', qty: 200, type: 'Target', price: 1394 },
];
export const positions = [
  { id: NAME, product: 'Intraday', qty: 200, average: 1381.2, last: LAST, stop: 1376.5, target: 1394, cost: 69.4 },
  { id: 'HDFCBANK', product: 'Intraday', qty: -300, average: dp(lastOf('HDFCBANK') * 1.0031), last: lastOf('HDFCBANK'), stop: dp(lastOf('HDFCBANK') * 1.008, 20), target: dp(lastOf('HDFCBANK') * 0.987, 20), cost: 63.15 },
  { id: 'TCS', product: 'Delivery', qty: 40, average: dp(lastOf('TCS') * 1.0044), last: lastOf('TCS'), stop: 0, target: 0, cost: 112.9 },
];

/** Sizes at every fifty paise either side of the last price. */
export const ladder = (() => {
  const r = dice(9), rows = [];
  for (let p = 1392; p >= 1380.5; p -= 0.5) {
    const away = Math.abs(p - LAST), round = p % 5 === 0 ? 1.9 : p % 1 === 0 ? 1.25 : 1, size = Math.round((1800 + 5200 * (1 - Math.exp(-away / 1.4))) * round * (0.6 + 0.7 * r()));
    rows.push({ price: p, bid: p <= 1386 ? size : 0, ask: p >= 1386.5 ? size : 0, traded: Math.round(41_000 * Math.exp(-(((p - 1384.5) / 2.6) ** 2)) * (0.7 + 0.5 * r())) });
  }
  return rows;
})();

/** The rates in the plan's worked example, for one side of an intraday share trade. */
export function charges(side: 'Buy' | 'Sell', value: number): number {
  const brokerage = Math.min(20, value * 0.0003), exchange = value * 0.0000307, sebi = value / 1e6;
  return brokerage + exchange + sebi + 0.18 * (brokerage + exchange + sebi) + (side === 'Buy' ? value * 0.00003 : value * 0.00025);
}

export const profit: [string, number][] = [['09:21', 0], ['09:33', -340], ['09:41', 220], ['09:58', 610], ['10:12', 180], ['10:27', 540], ['10:44', 930], ['10:51', 1420], ['11:02', 1984]];
export const fills: { at: string; side: 'B' | 'S' }[] = [{ at: '09:21', side: 'S' }, { at: '09:58', side: 'B' }, { at: '10:12', side: 'S' }, { at: '10:46', side: 'B' }];
export const happened = [{ at: '09:36', what: 'Bank deposits grow faster than loans' }, { at: '10:42', what: 'RELIANCE™ raises guidance' }];
export const due = [{ at: '13:30', what: 'Europe opens' }, { at: '14:15', what: 'INFY™ results' }, { at: '15:30', what: 'Closing auction' }];
/** Each stretch of the morning and how fast the director ran it. */
export const paces: [string, string, 'quiet' | 'normal' | 'moment'][] = [['09:00', '09:14', 'quiet'], ['09:14', '09:24', 'moment'], ['09:24', '09:35', 'normal'], ['09:35', '09:39', 'moment'], ['09:39', '10:10', 'quiet'], ['10:10', '10:41', 'normal'], ['10:41', '10:52', 'moment'], ['10:52', '11:02', 'normal']];
