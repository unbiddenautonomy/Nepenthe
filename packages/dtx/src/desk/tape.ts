import type { Print, Time } from '../contract/feed.ts';

/** The tape in short, for when time runs too fast to read trades one by one. */
export interface AtPrice { px: number; bought: number; sold: number; /** Shares an auction crossed, which neither side reached for. */ crossed: number }

/** Shares that changed hands at each price from a moment on, the highest price first. */
export function byPrice(prints: readonly Print[], from: Time): AtPrice[] {
  const at = new Map<number, AtPrice>();
  for (const { time, px, qty, side } of prints) {
    if (time < from) continue;
    const row = at.get(px) ?? { px, bought: 0, sold: 0, crossed: 0 };
    row[side === 'buy' ? 'bought' : side === 'sell' ? 'sold' : 'crossed'] += qty;
    at.set(px, row);
  }
  return [...at.values()].sort((a, b) => b.px - a.px);
}
/** The largest trades, and of two that are as large the later one first. */
export const largest = (prints: readonly Print[], many: number): Print[] => [...prints].sort((a, b) => b.qty - a.qty || b.time - a.time).slice(0, many);
/** The size from which a trade stands out: five times the middle one. */
export function standsOut(prints: readonly Print[]): number { const all = prints.map((p) => p.qty).sort((a, b) => a - b); return all.length < 20 ? Infinity : 5 * all[all.length >> 1]!; }
