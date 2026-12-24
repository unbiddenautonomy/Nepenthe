import type { Book, Order } from '../book.ts';
import type { Cents, Way } from '../units.ts';

/** What one ticker's traders can reach: its book, and a way to send orders. */
export interface Desk {
  readonly book: Book;
  /** The day's seed and the ticker, to name random streams with. */
  readonly seed: string;
  readonly ticker: string;
  /** The ticker's volatility against the average. */
  readonly volatility: number;
  holding(owner: number): number;
}

/** The middle of the best quotes, or the last price when a side is empty. */
export function middle(book: Book): number {
  const bid = book.best(1), ask = book.best(-1);
  return bid && ask ? (bid + ask) / 2 : book.last;
}

export const limit = (desk: Desk, owner: number, way: Way, qty: number, px: Cents): Order | undefined =>
  qty >= 1 && px >= 1 ? desk.book.submit({ owner, way, kind: 'limit', qty, px }) : undefined;
export const market = (desk: Desk, owner: number, way: Way, qty: number): Order => desk.book.submit({ owner, way, kind: 'market', qty });
