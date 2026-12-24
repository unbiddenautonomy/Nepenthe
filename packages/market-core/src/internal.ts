import type { Book } from './book.ts';
import type { TickerCrowd } from './crowd/index.ts';
import type { Ledger } from './ledger.ts';
import type { CrowdSettings } from './crowd/settings.ts';
import type { News } from './news/news.ts';
import type { DaySettings, Input, Market, Stamped } from './public.ts';

/** The whole of a market, hidden parts included. The build rules keep it to the day runner, the ghost and hidden.ts. */
export interface Insides {
  day: DaySettings; settings: CrowdSettings | null; books: Book[]; ledger: Ledger; crowd: TickerCrowd[]; news: News;
  log: Stamped<Input>[];
  /** Puts in an input that already has its stamp. */
  add(stamped: Stamped<Input>): void;
  /** Lets a second handle open the same insides. */
  share(handle: Market, of: Market): void;
}
const insides = new WeakMap<Market, Insides>();
export const keep = (market: Market, inside: Insides): void => { insides.set(market, inside); };
export function open(market: Market): Insides {
  const inside = insides.get(market);
  if (!inside) throw new Error('That is not a market this package made');
  return inside;
}
