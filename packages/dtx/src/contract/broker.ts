import type { Paise, Time } from './feed.ts';

/** What the desk may ask of a broker. Paper only: the type has no other value. Everything here is plain data, as in feed.ts. */
export type Side = 'buy' | 'sell';
/** Intraday is squared off the same day and trades on margin. Delivery is paid in full. */
export type Product = 'intraday' | 'delivery';
export type OrderType = 'market' | 'limit' | 'stop' | 'stop limit';

/**
 * Where a position is to be left: with a loss at the stop, or with a profit at the target. Each stands for all of the position
 * and follows its size, and when one has traded the other goes.
 */
export interface Exits {
  stop?: Paise; target?: Paise;
  /** The stop follows the best price since this far behind, and never goes back. */
  trail?: Paise;
}

export interface OrderRequest {
  instrument: string; side: Side; product: Product; type: OrderType; qty: number;
  /** For a limit and a stop limit. */
  price?: Paise;
  /** For a stop and a stop limit. */
  trigger?: Paise;
  /** `now` trades at once what it can, and cancels the rest. */
  validity: 'day' | 'now';
  /** The most the book shows of it at a time. */
  shows?: number;
  /** Set on the position as soon as this begins to fill. An order that only closes has no use for them. */
  exits?: Exits;
}
/** What is left out stays as it was. */
export interface OrderChange { qty?: number; price?: Paise; trigger?: Paise }

/**
 * `sent` has not reached the exchange. `waiting` is a stop whose trigger has not been reached, and `held` a market order that an
 * auction has collected.
 */
export type OrderState = 'sent' | 'open' | 'part filled' | 'waiting' | 'held' | 'filled' | 'cancelled' | 'refused';

/** The rule that stopped an order, or ended one early. */
export type Rule = 'instrument' | 'size' | 'lot' | 'tick' | 'price' | 'band' | 'shown' | 'margin' | 'shares' | 'session' | 'auction' | 'own order' | 'unfilled' | 'gone' | 'exit' | 'position' | 'scene';
export interface Refusal { rule: Rule; /** The rule and the numbers it was judged by, in a sentence. */ says: string }
/** An order the desk's own checks stop never gets a number. */
export type Ack = { ok: true; id: number } | { ok: false; refusal: Refusal };
/** The answer to something that makes no order of its own. */
export type Done = { ok: true } | { ok: false; refusal: Refusal };

export interface Order {
  id: number; time: Time; request: OrderRequest; state: OrderState;
  filled: number;
  /** Still to trade. */
  left: number;
  /** The average it filled at, in paise and parts of one. 0 until it has. */
  average: number;
  /** Why it was refused, or cancelled by anyone but the visitor. */
  why?: Refusal;
  /** The broker's own order, which closes an intraday position before the end of the day. */
  squareOff?: true;
  /** The broker's own order too: the stop or the target of a position. */
  exit?: 'stop' | 'target';
  /** The middle of the market when it was sent, to judge its price by. */
  seen?: Paise;
  /** Where a stop was first put. It may have been moved since, and what was risked is judged by this. */
  first?: Paise;
  /** What it has cost so far, charged as if it were the day's only order. Those of all orders add up to the day's, but for the rounding. */
  charges?: Paise;
}
export interface Fill { order: number; time: Time; instrument: string; side: Side; product: Product; px: Paise; qty: number }

export interface Position {
  instrument: string; product: Product;
  /** Below 0 when sold short. */
  qty: number;
  /** What the shares held now cost each, in paise and parts of one. 0 when none are. */
  average: number;
  last: Paise;
  /** Profit on what has been closed, and on what is still open, before charges. */
  realised: Paise; open: Paise;
  charges: Paise;
  /** Money it holds back. */
  margin: Paise;
  exits?: Exits;
}

/** The lines of a contract note. Each is rounded to the paisa, and the total adds up the lines. */
export interface Charges { brokerage: Paise; tax: Paise; exchange: Paise; regulator: Paise; stamp: Paise; gst: Paise; total: Paise }

export interface Funds {
  /** What the day began with. */
  start: Paise;
  /** Held back for positions and working orders. */
  used: Paise;
  /** Left for new orders. */
  free: Paise;
  realised: Paise; open: Paise;
  charges: Charges;
  /** What the account is worth now. */
  worth: Paise;
}

/** What a set of orders would need before it is sent. */
export interface MarginQuote { needs: Paise; free: Paise; /** For filling every order once at the price it was judged by. */ charges: Charges; refusal?: Refusal }

/** One order of a contract note. The brokerage of all of them adds up to the day's. */
export interface NoteLine { order: number; time: Time; instrument: string; side: Side; product: Product; qty: number; average: number; value: Paise; brokerage: Paise }
/** The day's trades with every charge on them. `net` is what the day put into the account, or took out of it when it is below 0. */
export interface Note { lines: NoteLine[]; bought: Paise; sold: Paise; charges: Charges; net: Paise }

/** Shares from an earlier session, and where they stood when the exchange last closed. */
export interface Carried { instrument: string; qty: number; px: Paise }
/** The account as it stands at one moment, all parts of it together. */
export interface Account { orders: Order[]; fills: Fill[]; positions: Position[]; funds: Funds; /** What it held this morning already. */ carried?: Carried[] }

/** Shares that were paid in full and are kept past the day. */
export interface Hold { instrument: string; qty: number; /** What they were bought for in all. */ cost: Paise; /** They are set again each morning. */ exits?: Exits }
/** What an account comes to between two sessions. */
export interface Book { cash: Paise; holds: Hold[] }
/** An account as the visitor's device keeps it between visits. `now` is what would be left if its session had ended there. */
export interface Passbook { /** The session it was last open in. */ date: string; /** That session is over. */ done: boolean; morning: Book; now: Book }

export interface Broker {
  readonly paper: true;
  /** When it closes what is left of the day's intraday positions. */
  readonly squareOff: Time;
  place(order: OrderRequest): Promise<Ack>;
  change(id: number, change: OrderChange): Promise<Ack>;
  cancel(id: number): Promise<Ack>;
  margin(orders: OrderRequest[]): Promise<MarginQuote>;
  /** Sets the stop and the target of a position, in place of those it had. */
  protect(instrument: string, product: Product, exits: Exits): Promise<Done>;
  /** Moves shares that are held from one product to the other. */
  convert(instrument: string, from: Product, qty: number): Promise<Done>;
  note(): Promise<Note>;
  /** What is to be kept of the account. A broker that keeps it itself has nothing to hand over. */
  passbook?(): Promise<Passbook>;
  account(): Account;
  /** Hears of every change of the account. Gives a way to stop. */
  onAccount(on: (account: Account) => void): () => void;
}
