import { open } from './internal.ts';
import type { Market } from './public.ts';
import { TICKERS, type Ticker } from './units.ts';

/** What no visitor, signal, model or strategy may read. Only tests, the ghost and the day writer import this. */
export interface Hidden {
  /** What a share is truly worth, in cents. */
  fair(ticker: Ticker): number;
  /** What the crowd believes it is worth, in cents. */
  belief(ticker: Ticker): number;
  /** Every trader's cash and shares, by trader and then ticker. */
  holdings(): { cash: number[]; shares: number[][] };
}

export function hidden(market: Market): Hidden {
  const inside = open(market), at = (ticker: Ticker) => inside.crowd[TICKERS.findIndex((t) => t.id === ticker)]!;
  return {
    fair: (ticker) => at(ticker).value.fair,
    belief: (ticker) => at(ticker).value.belief,
    holdings: () => ({ cash: [...inside.ledger.cash], shares: inside.ledger.shares.map((s) => [...s]) }),
  };
}
