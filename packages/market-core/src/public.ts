import type { Cents, Tick, Ticker } from './units.ts';

/** What anyone may see: the screens, the signals, the models and the strategies read these and nothing else. */
export interface DaySettings { ruleset: number; seed: string; wire: 'calm' | 'normal' | 'busy' }

export type OrderInput = {
  type: 'order'; ticker: Ticker; side: 'buy' | 'sell'; kind: 'market' | 'limit' | 'stop' | 'stop-limit'; qty: number; px?: Cents; stopPx?: Cents;
};
/** `orderId` is the id the order's input was stamped with. */
export type CancelInput = { type: 'cancel'; orderId: number };
export type Input = OrderInput | CancelInput;

/** An input, the tick it acts on, and its number in the day. The number stays the same in a ghost that leaves others out. */
export interface Stamped<I> { id: number; tick: Tick; input: I }

export interface Quote {
  /** 0 when that side of the book is empty. */
  bid: Cents; ask: Cents; bidQty: number; askQty: number;
  /** Five levels a side, the best first. */
  bids: { px: Cents; qty: number }[]; asks: { px: Cents; qty: number }[];
  last: Cents; open: Cents; volume: number; halted: boolean;
}

export interface Trade {
  tick: Tick; px: Cents; qty: number;
  /** Who arrived. `cross` is a trade in an auction, where nobody did. */
  side: 'buy' | 'sell' | 'cross';
  /** Anonymous trader numbers. The visitor is 0. */
  buyer: number; seller: number;
}

export interface AccountOrder {
  id: number; input: OrderInput; filled: number;
  /** `refused` would have spent or shorted more than the account is worth. */
  state: 'open' | 'filled' | 'cancelled' | 'refused';
}
export interface Fill { orderId: number; tick: Tick; ticker: Ticker; side: 'buy' | 'sell'; px: Cents; qty: number }
export interface Account { cash: Cents; shares: Record<Ticker, number>; orders: AccountOrder[]; fills: Fill[] }

export interface PublicView {
  /** Ticks finished so far. The next input acts on this tick. */
  readonly tick: Tick;
  quote(ticker: Ticker): Quote;
  /** Trades from a tick onwards, the oldest first. */
  trades(ticker: Ticker, since: Tick): readonly Trade[];
  /** The visitor's own orders, holdings and cash. */
  account(): Account;
}

export interface Market {
  readonly view: PublicView;
  /** Stamped with the next tick. */
  submit(input: Input): void;
  /** Runs this many ticks, or to the end of the day. */
  step(ticks: number): void;
  /** With the day's settings, all a replay needs. */
  inputs(): Stamped<Input>[];
  /** A fingerprint of every trade so far. */
  hash(): string;
}
