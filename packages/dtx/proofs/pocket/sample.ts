/** The same made-up moment as the laptop's look test, for every company. No order book made these prices. */
import universe from '../../../market-core/rulebook/universe.json' with { type: 'json' };
import type { Bar } from '../../src/chart/bars.ts';
import { bell, dice, minutes, weekdays } from '../sample.ts';
import { bars as reliance, NAME, rows, type Row } from '../trade/sample.ts';

export interface Level { price: number; qty: number; orders: number }
/** How far one kind of evidence leans, from -1 to 1, over ten seconds and over a minute. */
export type Lean = [now: number, minute: number];
export interface Company extends Row { tick: number; before: number; bars: Bar[]; bids: Level[]; asks: Level[]; step: number; ladder: { price: number; bid: number; ask: number }[]; pressure: Record<'Waiting' | 'Changing' | 'Done', Lean>; seed: number }

const MINUTES = 107, cut = (n: number) => Math.round(n * 100) / 100;
export const snap = (price: number, tick: number): number => cut(Math.round(price / tick) * tick);
const tickOf = (p: number) => (p < 250 ? 0.01 : p < 1000 ? 0.05 : p < 5000 ? 0.1 : p < 10_000 ? 0.5 : 1);

/** Yesterday's bars end at the last close, and today's at the price on the list. */
function barsFor(id: string, seed: number, last: number, before: number, tick: number): Bar[] {
  if (id === NAME) return reliance;
  const { volatility, turnover } = universe.companies.find((c) => c.id === id)!, days = weekdays('2026-12-24', 2);
  const raw = minutes({ seed, from: before, daily: volatility, tick, volume: turnover * 1e7 / before, days, lastMinutes: MINUTES }), old = raw.length - MINUTES, shift = before - raw[old - 1]!.close, gap = last - raw.at(-1)!.close;
  return raw.map((b, i) => {
    const move = (p: number) => snap(p + (i < old ? shift : gap * (0.3 + 0.7 * (i - old + 1) / MINUTES)), tick);
    return { ...b, open: move(b.open), high: move(b.high), low: move(b.low), close: move(b.close) };
  });
}

const made = new Map<string, Company>();
export function company(id: string): Company {
  const known = made.get(id);
  if (known) return known;
  const row = rows.find((r) => r.id === id)!, seed = 500 + rows.indexOf(row), roll = dice(seed), { last } = row, before = id === NAME ? 1377.5 : last / (1 + row.change / 100), tick = tickOf(before);
  const usual = 9_000_000 / last * 0.09, side = (way: 1 | -1): Level[] => Array.from({ length: 20 }, (_, i) => {
    const price = snap(last + (way > 0 ? -i : i + 1) * tick, tick), qty = Math.max(1, Math.round(usual * (0.5 + 1.2 * (1 - Math.exp(-i / 2.5))) * (0.5 + roll()) * (Math.round(price / tick) % 10 === 0 ? 1.8 : 1)));
    return { price, qty, orders: Math.max(1, Math.round(qty / usual * 6 * (0.6 + 0.8 * roll()))) };
  });
  const step = tick * 5, middle = Math.floor(last / step + 1e-9), ladder = Array.from({ length: 61 }, (_, i) => {
    const at = middle + 31 - i, price = cut(at * step), away = Math.abs(price - last) / step, qty = Math.round(usual * 4.2 * (0.45 + 1.1 * (1 - Math.exp(-away / 3))) * (at % 10 === 0 ? 1.9 : at % 2 === 0 ? 1.25 : 1) * (0.6 + 0.7 * roll()));
    return { price, bid: at <= middle ? qty : 0, ask: at > middle ? qty : 0 };
  });
  const lean = (): Lean => { const n = Math.max(-0.8, Math.min(0.8, row.change / 3 + bell(roll) * 0.3)); return [n, n * 0.6 + bell(roll) * 0.08]; };
  const pressure = id === NAME ? { Waiting: [0.22, 0.14] as Lean, Changing: [0.36, 0.27] as Lean, Done: [0.52, 0.41] as Lean } : { Waiting: lean(), Changing: lean(), Done: lean() };
  const out = { ...row, tick, before, bars: barsFor(id, seed, last, before, tick), bids: side(1), asks: side(-1), step, ladder, pressure, seed };
  made.set(id, out);
  return out;
}

/** The three kinds of evidence put in words. A disagreement is named, because it is the event worth knowing. */
export function pressureCase({ pressure: { Waiting: [w], Changing: [c], Done: [d] } }: Company): string {
  const way = (n: number) => (n > 0.08 ? 1 : n < -0.08 ? -1 : 0), [a, b, e] = [way(w), way(c), way(d)];
  if (a && a === b && b === e) return a > 0 ? 'All three lean up. Buyers are waiting, adding and paying.' : 'All three lean down. Sellers are waiting, adding and hitting bids.';
  if (a > 0 && e < 0) return 'The book leans up while trades hit the bid. A wall being absorbed, or a bluff.';
  if (a < 0 && e > 0) return 'Sellers are stacked, and buyers keep paying through them.';
  if (!e) return 'Orders are moving and few are trading. Nobody has paid for a view yet.';
  return `Trades lean ${e > 0 ? 'up' : 'down'}, and the book has not followed.`;
}
