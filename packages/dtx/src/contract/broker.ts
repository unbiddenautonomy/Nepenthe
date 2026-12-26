import type { Paise, Time } from './feed.ts';

/** What the desk may ask of a broker. Paper only: the type has no other value. Everything here is plain data, as in feed.ts. */
export type Side = 'buy' | 'sell';
/** Intraday is squared off the same day and trades on margin. Delivery is paid in full. */
export type Product = 'intraday' | 'delivery';
export type OrderType = 'market' | 'limit' | 'stop' | 'stop limit';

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
}
/** What is left out stays as it was. */
export interface OrderChange { qty?: number; price?: Paise; trigger?: Paise }

/**
 * `sent` has not reached the exchange. `waiting` is a stop whose trigger has not been reached, and `held` a market order that an
 * auction has collected.
 */
export type OrderState = 'sent' | 'open' | 'part filled' | 'waiting' | 'held' | 'filled' | 'cancelled' | 'refused';

/** The rule that stopped an order, or ended one early. */
export type Rule = 'instrument' | 'size' | 'lot' | 'tick' | 'price' | 'band' | 'shown' | 'margin' | 'shares' | 'session' | 'auction' | 'own order' | 'unfilled' | 'gone';
export interface Refusal { rule: Rule; /** The rule and the numbers it was judged by, in a sentence. */ says: string }
/** An order the desk's own checks stop never gets a number. */
export type Ack = { ok: true; id: number } | { ok: false; refusal: Refusal };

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

/** The account as it stands at one moment, all parts of it together. */
export interface Account { orders: Order[]; fills: Fill[]; positions: Position[]; funds: Funds }

export interface Broker {
  readonly paper: true;
  /** When it closes what is left of the day's intraday positions. */
  readonly squareOff: Time;
  place(order: OrderRequest): Promise<Ack>;
  change(id: number, change: OrderChange): Promise<Ack>;
  cancel(id: number): Promise<Ack>;
  margin(orders: OrderRequest[]): Promise<MarginQuote>;
  account(): Account;
  /** Hears of every change of the account. Gives a way to stop. */
  onAccount(on: (account: Account) => void): () => void;
}
