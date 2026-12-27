/**
 * What the desk may know of a market. The simulation, a recorded day and a licensed vendor each fill this in, and no screen
 * can tell which it reads except by `simulated` and `can`. Everything here is plain data, so it can be sent to another window.
 * Money is in whole paise. Times are seconds since 1970 on the exchange's own clock, so 09:15 in Mumbai reads as 09:15.
 */
export type Paise = number;
export type Time = number;

export type InstrumentKind = 'share' | 'index';
export interface Instrument {
  id: string; name: string; kind: InstrumentKind; industry: string;
  /** The smallest step of its price. */
  tick: Paise;
  /** The fewest that trade, and what every order is a multiple of. */
  lot: number;
  /** The most one order may carry, when the exchange sets a limit that is known. */
  freeze?: number;
  previousClose: Paise;
  /** Share of the main index, in percent. */
  weight?: number;
}

export type Phase = 'pre-open' | 'trading' | 'halt' | 'closing' | 'after';
export interface Clock {
  date: string; time: Time; phase: Phase;
  /** What the exchange takes now. */
  taking: 'all' | 'limits' | 'nothing';
  /** Seconds of the market for each real one. 0 while it is paused. */
  speed: number;
}

/** One stretch of the exchange's day as it is set out beforehand. A halt is not, so only the clock can tell of one. */
export interface Stage { phase: Exclude<Phase, 'halt'>; from: Time }

export interface Quote {
  /** 0 when that side is empty, or when the instrument has none. */
  bid: Paise; ask: Paise; bidQty: number; askQty: number;
  last: Paise;
  /** 0 until there is one. */
  open: Paise; high: Paise; low: Paise; close: Paise;
  volume: number;
  /** Paise that changed hands. */
  value: number;
  bandLow: Paise; bandHigh: Paise;
  /** What an auction would do if it ended now. `left` is above 0 when buyers are left over. */
  auction?: { px: Paise; qty: number; left: number };
}
export interface Level { px: Paise; qty: number; orders: number }
export interface Print { time: Time; px: Paise; qty: number; /** Who arrived. `cross` is an auction, where nobody did. */ side: 'buy' | 'sell' | 'cross' }

/** The last is a hundred trades to a bar, however long they take. Trades are only known for today. */
export const INTERVALS = ['1m', '3m', '5m', '10m', '15m', '30m', '1h', '1d', '1w', '100t'] as const;
export type Interval = (typeof INTERVALS)[number];
/** `time` is when the bar starts. Of two that start in one second, the later is told a thousandth after. */
export interface Candle { time: Time; open: Paise; high: Paise; low: Paise; close: Paise; volume: number; /** Shares for which the buyer arrived, and for which the seller did, when the feed knows it of the whole bar. */ bought?: number; sold?: number }

export type Fixture = 'weekly expiry' | 'monthly expiry' | 'policy' | 'budget' | 'rebalance' | 'auto sales' | 'results season';
export interface CalendarEvent { date: string; what: Fixture }

/** What a feed can offer. A pane that needs more than this switches that part off by name. */
export interface Abilities {
  depthLevels: number;
  /** Says who arrived for each trade. */
  tradeSide: boolean;
  /** Orders of the visitor's reach the book and move the price. */
  orderImpact: boolean;
  /** The clock can be paused, stepped and run faster. */
  clockControl: boolean;
  chain: boolean; news: boolean; hiddenTruth: boolean;
  intervals: readonly Interval[];
}

/** What a pane wants to hear about. Everything it asks for arrives at once, and after that whatever changes. */
export interface Watch { ids: string[]; quote?: boolean; /** Levels of each side. */ depth?: number; trades?: boolean; /** The bar that is forming now, and each bar once more as it ends. */ bars?: Interval }
export type Update =
  | { kind: 'quote'; id: string; quote: Quote }
  | { kind: 'depth'; id: string; bids: Level[]; asks: Level[]; /** Every share waiting on each side, however far its price is from here, when the feed says so. */ all?: { bids: number; asks: number } }
  | { kind: 'trades'; id: string; trades: Print[] }
  | { kind: 'bar'; id: string; interval: Interval; bar: Candle };

/** What a feed says of itself, once. */
export interface About { id: string; /** Puts the ™ mark on every name. Nothing else decides that. */ simulated: boolean; can: Abilities; instruments: Instrument[]; calendar: CalendarEvent[]; /** The day this feed is on, in order. */ day: Stage[] }

/** Shares traded today at each price, and the time from which trades are not in it yet. */
export interface TradedAt { until: Time; at: [px: Paise, qty: number][] }

export interface Feed {
  readonly about: About;
  clock(): Clock;
  /** Hears of every change of the clock. Gives a way to stop. */
  onClock(on: (clock: Clock) => void): () => void;
  subscribe(watch: Watch, on: (updates: Update[]) => void): () => void;
  /** Bars that start from one time up to, but not including, another, the oldest first. The last may still be forming. */
  candles(id: string, interval: Interval, from: Time, to: Time): Promise<Candle[]>;
  traded(id: string): Promise<TradedAt>;
}

/** The clock of a market that has one to turn. */
export interface Controls {
  /** 1, 5, 20, 60 or 120 market seconds a second. 0 pauses. */
  speed(speed: number): void;
  /** Runs this many market seconds at once. */
  step(seconds: number): void;
}
