import type { Cents } from './units.ts';

/** Who holds what. Every trade moves cash one way and shares the other, so neither is ever made or lost. */
export class Ledger {
  readonly cash: number[];
  /** Shares by ticker, then by owner. */
  readonly shares: number[][];

  constructor(owners: number, tickers: number) {
    this.cash = new Array<number>(owners).fill(0);
    this.shares = Array.from({ length: tickers }, () => new Array<number>(owners).fill(0));
  }

  trade(ticker: number, px: Cents, qty: number, buyer: number, seller: number): void {
    const shares = this.shares[ticker]!;
    this.cash[buyer]! -= px * qty;
    this.cash[seller]! += px * qty;
    shares[buyer]! += qty;
    shares[seller]! -= qty;
  }
}
