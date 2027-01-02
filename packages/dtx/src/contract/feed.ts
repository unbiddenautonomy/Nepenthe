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
  /** What an index is made of, and the part of it that each was at yesterday's close. All parts come to 1. */
  members?: readonly Member[];
  /** An index of how much people expect the market to move, which is made of no shares. What it is worked out from, in a plain sentence. */
  gauge?: string;
}
export interface Member { id: string; part: number }

export type Phase = 'pre-open' | 'trading' | 'halt' | 'closing' | 'after';
export interface Clock {
  date: string; time: Time; phase: Phase;
  /** What the exchange takes now. */
  taking: 'all' | 'limits' | 'nothing';
  /** Seconds of the market for each real one. 0 while it is paused. */
  speed: number;
  /** How the director has the day run. Left out while a fixed speed is held, or when the clock is nobody's to turn. */
  tempo?: Tempo;
  /** What matters just now, whether or not the director drives. */
  cause?: Cause;
}

/** `quiet` hurries, `normal` is ordinary trading, a `moment` is slow enough to watch, and `hold` is as it happens. */
export type Tempo = 'quiet' | 'normal' | 'moment' | 'hold';
/**
 * Why time slowed. A `level` was crossed, an `order` of the visitor's is near its price, a `fill` is coming in, or the visitor
 * has a `ticket` in hand.
 */
export interface Cause { of: 'headline' | 'level' | 'order' | 'fill' | 'ticket' | 'auction' | 'open' | 'halt'; /** When it began. */ time: Time; id?: string; px?: Paise; /** The way a level was crossed. */ way?: 'up' | 'down' }
/** What the visitor is watching, so that the director knows what is close to them. */
export interface Cares {
  /** Names on their lists and in their panes. The first is the one in front of them. */
  names: string[];
  /** Prices they drew a line at. */
  levels: { id: string; px: Paise }[];
  /** The name on a ticket that is being filled in. */
  writing?: string;
  /** The fastest their screen is to run. */
  most?: number;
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

/** Something the day is known to bring at a set time. */
export interface Due { time: Time; what: 'results' | 'policy' | 'budget' | 'settlement'; instrument?: string }

/** Where a line of the wire came from: the exchange's own notices, a newswire, or talk among traders. */
export type Source = 'filing' | 'wire' | 'talk';
/** One line of the wire. A company in `text` is its id in braces, and whoever shows it writes the name as the feed says names are written. */
export interface Headline { id: number; time: Time; /** Left out when it is about the whole market. */ instrument?: string; source: Source; text: string }

/** Something outside the market that moves what shares are worth, such as the price of oil. It cannot be traded here. */
export interface CueAbout {
  id: string; name: string;
  /** What it is, and what people expect when it goes up, each in a plain sentence. */
  what: string; rises: string;
  unit: 'points' | 'dollars' | 'rupees' | 'percent' | 'gauge' | 'crore'; digits: number;
  /** A gauge of the market's own, which has no real counterpart. */
  own?: true;
  /** What one usual day moves it by: a fraction of where it stands, or so much of its own unit when it is `plain`. */
  usual: { by: number; plain: boolean };
  /** The names it is known to lift and to hurt when it goes up, those it moves most first. */
  lifts: string[]; hurts: string[];
}
/** Where one stands now, where it opened this morning, and where it stood at yesterday's close. One in crore begins each day at nothing. */
export interface Cue { id: string; last: number; open: number; previousClose: number }
/** What a company tells around this session: how much its profit grew on the year, and what it kept of its sales, both in percent. */
export interface Result {
  instrument: string;
  /** The last day of the quarter it is about. */
  quarter: string;
  when: 'last evening' | 'today' | 'this evening';
  expected: { growth: number; margin: number };
  /** Left out until it has told them. */
  actual?: { growth: number; margin: number };
}
/** What reaches the market from outside it. Both are empty when the feed has none. */
export interface World { cues: Cue[]; results: Result[] }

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
export interface About { id: string; /** Puts the ™ mark on every name. Nothing else decides that. */ simulated: boolean; can: Abilities; instruments: Instrument[]; /** How many simulated traders make its prices. A real market cannot say. */ traders?: number; calendar: CalendarEvent[]; /** The day this feed is on, in order. */ day: Stage[]; /** What it is known to bring besides, in order. */ due: Due[]; cues: CueAbout[] }

/** Paise spent and taken in. */
export interface Flow { bought: Paise; sold: Paise }
/** What is published in the evening of a session. */
export interface Papers {
  date: string;
  /** What institutions traded in all, those from abroad and those at home. */
  flows: { foreign: Flow; domestic: Flow };
  /** Lots that two large holders agreed on. */
  blocks: { instrument: string; qty: number; px: Paise }[];
  /** The share of each company's trade that somebody took home. */
  delivered: { instrument: string; share: number }[];
  /** Who tells their results in the next session, or that evening. */
  due: string[];
}

/** What the market's readings were at one moment. */
export interface CrowdMark { /** How many shares stand above yesterday's close. */ up: number; /** How many stand above the average price paid for them today. */ above: number; /** How far apart their changes of today are: one standard deviation, in percent. */ apart: number; /** How alike any two of them moved over the half hour before, as an average correlation. */ together?: number; /** The middle share's spread, and its waiting orders, against what is usual at that hour. 1 is usual. */ spread?: number; depth?: number }
/** All shares as one crowd. */
export interface Crowd {
  /** How many shares there are. */
  many: number;
  /** When each whole minute of today starts, and the crowd as that minute ended. */
  times: Time[]; minutes: (CrowdMark & { down: number })[];
  /** The books as they stood lately. Left out by a feed that does not know what is usual. */
  books?: { spread: number; depth: number };
  /** The share of the main index, from 0 to 1, in companies that lean to buying and in those that lean to selling, by what waits near their price and who arrived in the last five minutes. */
  leans: { buying: number; selling: number };
  /** The same minute of earlier sessions, the oldest first, as far as the feed has kept them. */
  before: CrowdMark[];
}

export interface Span { high: Paise; low: Paise }
/** What one instrument did before today, for the panes that hold all of them side by side. */
export interface Before {
  id: string;
  /** Where its last sessions closed, the oldest first. The last of them is yesterday's. */
  closes: Paise[];
  /** The highest and the lowest it traded at over the last 20 sessions, and over the last year. */
  month: Span; year: Span;
  /** Shares that have usually changed hands by each of these times of today, over the last 30 sessions. Empty for one that is not traded. */
  usual: [time: Time, shares: number][];
  /** The day on which it tells its results next, once that is known. */
  results?: string;
}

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
  /** Today's trades from one time up to, but not including, another, the oldest first. */
  prints(id: string, from: Time, to: Time): Promise<Print[]>;
  /** All shares as one crowd, up to the last whole minute. */
  crowd(): Promise<Crowd>;
  /** Every instrument as it stood before today. It does not change while the day is on. */
  before(): Promise<Before[]>;
  /** The evening papers of the last so many sessions, the oldest first. Today's are the last of them once they are out. */
  papers(sessions: number): Promise<Papers[]>;
  /** Every line of the wire so far today, the oldest first. */
  news(): readonly Headline[];
  /** Hears of every change of it. Gives a way to stop. */
  onNews(on: (all: readonly Headline[]) => void): () => void;
  /** The outside causes as they stand, and the results around this session. */
  world(): World;
  /** Hears of every change of it. Gives a way to stop. */
  onWorld(on: (now: World) => void): () => void;
}

/** The clock of a market that has one to turn. */
export interface Controls {
  /** Holds 1, 5, 20, 60 or 120 market seconds a second. 0 pauses. */
  speed(speed: number): void;
  /** Hands the pace to the director, who slows for what matters to the visitor and hurries past the rest. */
  direct(): void;
  /** Runs this many market seconds at once. */
  step(seconds: number): void;
  /** Runs on to the next thing that would make the director slow down, and then goes on as before. */
  skip(): void;
  /** Tells the director what this window is watching. */
  care(cares: Cares): void;
}
