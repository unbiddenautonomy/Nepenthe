import type { Cents, Tick, Ticker } from './units.ts';

/** What anyone may see: the screens, the signals, the models and the strategies read these and nothing else. */
export interface DaySettings {
  ruleset: number; seed: string; wire: 'calm' | 'normal' | 'busy';
  /** Parts of the day to leave switched off. */
  off?: System[];
}
export type System = 'stories' | 'mill' | 'neutral' | 'leaks' | 'links';

export type OrderInput = {
  type: 'order'; ticker: Ticker; side: 'buy' | 'sell'; kind: 'market' | 'limit' | 'stop' | 'stop-limit'; qty: number; px?: Cents; stopPx?: Cents;
};
/** `orderId` is the id the order's input was stamped with. */
export type CancelInput = { type: 'cancel'; orderId: number };
/** A visitor's headline as their own device read it. Its words never enter the market. `*` is news for the whole building. */
export type RumourInput = {
  type: 'rumour'; ticker: Ticker | '*';
  /** -100 for terrible news to 100 for wonderful. */
  score: number;
  /** The rest run from 0 to 100. */
  confidence: number; credibility: number; novelty: number;
};
export type Input = OrderInput | CancelInput | RumourInput;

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

export type StorySource = 'notices' | 'wire' | 'talk';
export type HeadlineKind = 'report' | 'development' | 'confirm' | 'deny' | 'result' | 'rumour' | 'neutral';
export interface Headline {
  id: number; tick: Tick; ticker: Ticker | '*'; kind: HeadlineKind;
  source: StorySource | 'mill' | 'visitor';
  /** Lines with one story number tell one story. */
  story?: number;
  /** From -100 to 100. */
  score: number;
  /** 0.5, 1 or 2 for a small, medium or large story. */
  size: number;
}
/** A headline reaching a ticker. Linked ones land a moment later, on the rooms the news touches. */
export interface Flag { headline: number; tick: Tick; ticker: Ticker; score: number; linked: boolean }

export interface PublicView {
  /** Ticks finished so far. The next input acts on this tick. */
  readonly tick: Tick;
  quote(ticker: Ticker): Quote;
  /** Trades from a tick onwards, the oldest first. */
  trades(ticker: Ticker, since: Tick): readonly Trade[];
  /** Headlines from a tick onwards, the oldest first. */
  headlines(since: Tick): readonly Headline[];
  flags(since: Tick): readonly Flag[];
  /** How far the crowd believes a source today, from 0 to 1. */
  trust(source: StorySource): number;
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
