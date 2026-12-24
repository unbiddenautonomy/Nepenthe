import type { Book } from './book.ts';
import type { TickerCrowd } from './crowd/index.ts';
import type { Ledger } from './ledger.ts';
import type { Market } from './public.ts';

/** The whole of a market, hidden parts included. The build rules keep it to the day runner, the ghost and hidden.ts. */
export interface Insides { books: Book[]; ledger: Ledger; crowd: TickerCrowd[] }
const insides = new WeakMap<Market, Insides>();
export const keep = (market: Market, inside: Insides): void => { insides.set(market, inside); };
export function open(market: Market): Insides {
  const inside = insides.get(market);
  if (!inside) throw new Error('That is not a market this package made');
  return inside;
}
