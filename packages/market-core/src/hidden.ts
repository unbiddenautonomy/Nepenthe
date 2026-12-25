import { open } from './internal.ts';
import type { Line } from './news/schedule.ts';
import type { Market } from './public.ts';
import type { Ticker } from './units.ts';

/** What no visitor, signal, model or strategy may read. Only tests, the ghost and the day writer import this. */
export interface Hidden {
  /** What a share is truly worth, in paise. */
  fair(ticker: Ticker): number;
  /** What the crowd believes it is worth, in paise. */
  belief(ticker: Ticker): number;
  /** Every line the wire will print, with the truth of its story and who knew early. */
  lines(): readonly Line[];
  /** Every trader's cash, and every holding in each company. */
  holdings(): { cash: number[]; shares: number[][] };
}

export function hidden(market: Market): Hidden {
  const { state } = open(market), at = (ticker: Ticker) => state.crowds[state.indexOf(ticker)]!;
  return {
    fair: (ticker) => at(ticker).value.fair,
    belief: (ticker) => at(ticker).value.belief(market.view.tick),
    lines: () => state.news.lines,
    holdings: () => ({ cash: [...state.ledger.cash], shares: state.listed.map((_, i) => state.ledger.holdings(i)) }),
  };
}
