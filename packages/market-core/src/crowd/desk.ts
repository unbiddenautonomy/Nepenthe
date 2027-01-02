import { MAX_QTY, type Book, type Order } from '../book.ts';
import type { Ledger } from '../ledger.ts';
import { onTick, type Listed } from '../listing.ts';
import { HOURS } from '../rulebook.ts';
import type { Paise, Way } from '../units.ts';
import { companyHours, type Hours } from '../world/hours.ts';
import type { CrowdSettings } from './settings.ts';

/**
 * What one company's traders can reach: its book, their holdings, and the two scales that fit one set of settings to
 * every company. Settings write prices in units, two fifths of what the hidden value usually moves in a second, and
 * sizes in shares of a company that trades `usualShares` a day.
 */
export class Desk {
  readonly book: Book;
  /** The day's own seed and the ticker, to name random streams with. */
  readonly seed: string;
  readonly ticker: string;
  /** Yesterday's close. */
  readonly close: Paise;
  /** One unit in paise. */
  readonly unit: number;
  /** Shares here for each one in the settings. */
  readonly size: number;
  /** How far the hidden value usually moves from the open to the close, as a fraction. */
  readonly dayMove: number;
  /** How lively it is in each minute. */
  readonly hours: Hours;
  private readonly ledger: Ledger;

  /** `company` is its place among the fifty. */
  constructor(book: Book, ledger: Ledger, seed: string, listed: Listed, { usualShares }: CrowdSettings, company: number) {
    this.book = book;
    this.ledger = ledger;
    this.seed = seed;
    this.ticker = listed.id;
    this.close = listed.close;
    this.hours = companyHours(seed, company);
    this.dayMove = listed.dayMove;
    this.unit = 0.4 * listed.close * this.dayMove / Math.sqrt(HOURS.closes - HOURS.opens);
    this.size = listed.turnover * 100 / listed.close / usualShares;
  }

  /** The middle of the best quotes, or the last price when a side is empty. */
  middle(): number {
    const bid = this.book.best(1), ask = this.book.best(-1);
    return bid && ask ? (bid + ask) / 2 : this.book.last;
  }
  holding(owner: number): number { return this.ledger.held(this.book.id, owner); }
  /** A number of shares from the settings, as shares of this company. */
  shares(n: number): number { return Math.max(1, Math.round(n * this.size)); }

  /** A limit at the nearest tick that is no worse for the trader. Nothing is sent when it would fall outside the band. */
  limit(owner: number, way: Way, qty: number, px: number, more: { now?: boolean; shows?: number; plan?: number } = {}): Order | undefined {
    const at = onTick(px, this.book.tick, way === 1 ? Math.floor : Math.ceil);
    return at < this.book.low || at > this.book.high ? undefined : this.book.submit({ owner, way, kind: 'limit', qty: Math.min(qty, MAX_QTY), px: at, ...more });
  }
  market(owner: number, way: Way, qty: number, plan = 0): Order { return this.book.submit({ owner, way, kind: 'market', qty: Math.min(qty, MAX_QTY), plan }); }
  /** An order that waits out of sight until the price reaches it, and then takes what it can. */
  stop(owner: number, way: Way, qty: number, px: number): Order | undefined {
    const at = onTick(px, this.book.tick, way === 1 ? Math.ceil : Math.floor);
    return at < this.book.low || at > this.book.high ? undefined : this.book.submit({ owner, way, kind: 'stop', qty: Math.min(qty, MAX_QTY), stopPx: at });
  }
}
