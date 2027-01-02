import type { Ended, Refusal } from './book.ts';
import type { Day } from './calendar.ts';
import type { Phase, Taking } from './exchange.ts';
import type { CueId } from './rulebook.ts';
import type { Paise, Tick, Ticker, Way } from './units.ts';

/** What anyone may see: the screens, the signals, the models and the strategies read these and nothing else. */
export interface DaySettings {
  ruleset: number;
  /** The world. One seed is one market on every date. */
  seed: string;
  date: Day;
  wire: 'calm' | 'normal' | 'busy';
  /** Parts of the day to leave switched off. */
  off?: System[];
  /** Lines that a scene puts on the wire. The day's own keep clear of them. */
  script?: Staged[];
  /** What each of the fifty closed at the session before, once that session has been traded. Without it the world draws them. */
  closes?: readonly Paise[];
}
/**
 * A line that a scene stages. Whether it is so is settled before the day opens, as it is for every other story, and traders come to
 * it by the same rules. Its words are the scene's, and never enter the market.
 */
export interface Staged {
  tick: Tick; ticker: Ticker; kind: Exclude<HeadlineKind, 'rumour' | 'policy' | 'budget' | 'sales' | 'outside'>; source: StorySource;
  /** Which way the story points, also when the line denies it. A neutral line has none. */
  way: 1 | -1;
  /** Up to 2, for the largest. */
  size: number;
  /** Whether the story is so. */
  true: boolean;
  /** It goes round among traders by word of mouth, and the wire never prints it. */
  quiet?: boolean;
  /** Lines with one number tell one story. */
  story: number;
  /** Someone who trades ahead of it, how many times the usual size they trade, and when they begin to sell out. */
  early?: { from: Tick; leaves: Tick; times: number };
}
/** `fixtures` are what the calendar knew of: results, the central bank's rate, the budget and the month's sales of cars. `wildcards` are the rare events that some days draw. */
export type System = 'stories' | 'mill' | 'neutral' | 'leaks' | 'links' | 'fixtures' | 'wildcards';

export type OrderInput = {
  type: 'order'; ticker: Ticker; side: 'buy' | 'sell'; kind: 'market' | 'limit' | 'stop' | 'stop-limit'; qty: number; px?: Paise; stopPx?: Paise;
  /** Trades at once what it can, and is cancelled for the rest. */
  now?: boolean;
  /** The most the book shows of it at a time. */
  shows?: number;
};
/** `orderId` is the id the order's input was stamped with. What is left out stays as it was. */
export type ChangeInput = { type: 'change'; orderId: number; qty?: number; px?: Paise; stopPx?: Paise };
export type CancelInput = { type: 'cancel'; orderId: number };
/** A visitor's headline as their own device read it. Its words never enter the market. `*` is news for the whole market. */
export type RumourInput = {
  type: 'rumour'; ticker: Ticker | '*';
  /** -100 for terrible news to 100 for wonderful. */
  score: number;
  /** The rest run from 0 to 100. */
  confidence: number; credibility: number; novelty: number;
};
export type Input = OrderInput | ChangeInput | CancelInput | RumourInput;

/** An input, the tick it acts on, and its number in the day. The number stays the same in a ghost that leaves others out. */
export interface Stamped<I> { id: number; tick: Tick; input: I }

export interface Instrument {
  id: Ticker; name: string; industry: string;
  /** The smallest step of a price today. */
  tick: Paise;
  /** Yesterday's close. */
  previousClose: Paise;
}
export interface DepthLevel { px: Paise; qty: number; orders: number }

export interface Quote {
  /** 0 when that side of the book is empty. */
  bid: Paise; ask: Paise; bidQty: number; askQty: number;
  last: Paise;
  /** Yesterday's close. */
  previousClose: Paise;
  /** These three are 0 until the first trade, and the close until the day has one. */
  open: Paise; high: Paise; low: Paise; close: Paise;
  volume: number;
  /** Paise that changed hands. */
  value: number;
  /** No order may be priced outside these now. */
  bandLow: Paise; bandHigh: Paise;
  /** What an auction would do if it ended now, while one collects orders. `left` is above 0 when buyers are left over. */
  auction?: { px: Paise; qty: number; left: number; reference: Paise };
}

export interface Trade {
  tick: Tick; px: Paise; qty: number;
  /** Who arrived. `cross` is a trade in an auction, where nobody did. */
  side: 'buy' | 'sell' | 'cross';
  /** Anonymous trader numbers. The visitor is 0. */
  buyer: number; seller: number;
}

/** Why the exchange turned an order away: a rule of the book, no session to take it, or an auction that has stopped taking market orders. */
export type Refused = Refusal | 'closed' | 'limits only';
export interface PlacedOrder {
  id: number;
  /** As sent, with later changes to its prices. */
  input: OrderInput;
  filled: number;
  /** Shares still to trade. */
  left: number;
  /** `waiting` is a stop not reached yet, and `held` a market order collected in an auction. */
  state: 'resting' | 'waiting' | 'held' | 'filled' | 'cancelled' | 'refused';
  why?: Refused | Exclude<Ended, ''>;
}
export interface Fill { orderId: number; tick: Tick; ticker: Ticker; side: 'buy' | 'sell'; px: Paise; qty: number }

export type StorySource = 'notices' | 'wire' | 'talk';
export type HeadlineKind = 'report' | 'development' | 'confirm' | 'deny' | 'result' | 'rumour' | 'neutral' | 'policy' | 'budget' | 'sales' | 'outside';
/**
 * A number somebody waited for, in percent or points of one. `growth` is a quarter's profit against the same one a year before, `margin` what a
 * company keeps of its sales, `rate` the change in the central bank's rate, `spending` the growth of what the state builds, `deficit` what it
 * borrows as a share of the economy, and `sales` the growth in cars, tractors and two-wheelers sold in a month. `crude`, `rupee` and `metals` are sudden moves of those.
 */
export interface Figure { readonly what: 'growth' | 'margin' | 'rate' | 'spending' | 'deficit' | 'sales' | 'crude' | 'rupee' | 'metals'; readonly expected: number; readonly actual: number }
export interface Headline {
  id: number; tick: Tick; ticker: Ticker | '*'; kind: HeadlineKind;
  source: StorySource | 'mill' | 'visitor';
  /** Lines with one story number tell one story. */
  story?: number;
  /** From -100 to 100. */
  score: number;
  /** 0.5, 1 or 2 for a small, medium or large story. */
  size: number;
  /** The numbers it tells, against what was expected. */
  figures?: readonly Figure[];
  /** Industries a budget names, and which way it pushes them. */
  industries?: readonly { readonly name: string; readonly way: Way }[];
}
/** One of the seven outside causes as it stands. `CUES` says what each is, and its units. */
export interface Cue {
  readonly id: CueId; readonly last: number;
  /** Where it opened this morning, and where it stood at yesterday's close. Foreign flows start again from nothing each day. */
  readonly open: number; readonly previousClose: number;
}
/** What a company tells around this session. The numbers it was expected to show are known ahead, and its own once it has told them. */
export interface Result {
  readonly ticker: Ticker;
  /** The last day of the quarter it is about. */
  readonly quarter: string;
  /** After yesterday's close, while the exchange is open today, or after today's close. */
  readonly when: 'last evening' | 'today' | 'this evening';
  readonly expected: { readonly growth: number; readonly margin: number };
  readonly actual?: { readonly growth: number; readonly margin: number };
}
/** Paise spent and taken in. */
export interface Flow { readonly bought: Paise; readonly sold: Paise }
/** A lot that two large holders agreed on, and that changed hands in the opening auction. */
export interface Block { readonly ticker: Ticker; readonly qty: number; readonly px: Paise }
/** What is published once a day is over. */
export interface Evening {
  readonly date: Day;
  /** What institutions traded in all, those from abroad and those at home. */
  readonly flows: { readonly foreign: Flow; readonly domestic: Flow };
  readonly blocks: readonly Block[];
  /** The share of each company's trade that somebody took home, and did not buy and sell again within the day. */
  readonly delivered: readonly { readonly ticker: Ticker; readonly share: number }[];
}
/** A headline reaching a company. Linked ones land a moment later, on others in its industry. */
export interface Flag { headline: number; tick: Tick; ticker: Ticker; score: number; linked: boolean }

export interface PublicView {
  /** Ticks finished so far. The next input acts on this tick. */
  readonly tick: Tick;
  readonly date: Day;
  readonly phase: Phase;
  readonly taking: Taking;
  /** The index's move from yesterday's close, as a fraction. */
  readonly indexMove: number;
  readonly instruments: readonly Instrument[];
  /** How many simulated traders make the prices. */
  readonly traders: number;
  quote(ticker: Ticker): Quote;
  /** One side of a book, the best level first. */
  depth(ticker: Ticker, side: 'bids' | 'asks', levels: number): DepthLevel[];
  /** Trades from a tick onwards, the oldest first. */
  trades(ticker: Ticker, since: Tick): Trade[];
  /** Headlines from a tick onwards, the oldest first. */
  headlines(since: Tick): readonly Headline[];
  flags(since: Tick): readonly Flag[];
  /** The seven outside causes now, in the order of `CUES`. */
  cues(): readonly Cue[];
  /** Companies of this market that tell their results around this session. */
  results(): readonly Result[];
  /** What is published after the close, once it has been. */
  evening(): Evening | undefined;
  /** How far the crowd believes a source today, from 0 to 1. */
  trust(source: StorySource): number;
  /** The visitor's own orders and fills. What they may afford is their broker's business. */
  orders(): PlacedOrder[];
  fills(since: Tick): readonly Fill[];
}

export interface Market {
  readonly view: PublicView;
  /** Stamps an input with the next tick, and gives its number. */
  submit(input: Input): number;
  /** Runs this many ticks, or to the end of the day. How they are divided changes nothing. */
  step(ticks: number): void;
  /** With the day's settings, all a replay needs. */
  inputs(): Stamped<Input>[];
  /** A fingerprint of every trade so far. */
  hash(): string;
  /** The ticks at which the whole day was saved. */
  checkpoints(): Tick[];
  /** Another market as this one stood when a tick began, free to go on differently. Later inputs are left behind. */
  fork(at?: Tick): Market;
}
