import type { CueId } from '../rulebook.ts';

/** What moves the companies from day to day. Every size here is the simulation's own. */
export const WORLD = {
  /** Share of a day's variance that comes overnight: of the whole market, which wakes up to what the world did, and of everything else. */
  overnight: { market: 0.47, rest: 0.18 },
  /** How far the whole market moves on a day of usual roughness with nothing pushing it, as a fraction. */
  market: 0.0066,
  /** Published betas are part noise, so each is moved this share of the way to 1. */
  betaPull: 0.15,
  /** Of the movement that neither the market nor an outside cause explains, the least and the most a company has in common with its industry. */
  industry: [0.03, 0.85] as const,
  /** How much of what an industry does, and of what happens to one company, everybody sees at once. The rest shows when somebody trades on it. */
  seen: { industry: 0.2, own: 0.5 },
  /** Rough days follow rough days, and follow falls more than rises. */
  storm: {
    /** Share of today's roughness that is left tomorrow. */
    lasts: 0.95,
    /** What a day of twice its usual movement adds for tomorrow, and what one that falls by its usual movement adds, as logarithms. */
    surprise: 0.05, fall: 0.035,
    /** How much one day differs from the next for no reason at all, as a logarithm. */
    daily: 0.22,
    /** No day is calmer or rougher than this, against a usual one of 1. */
    limits: [0.4, 3.5],
    /** What brings the seasons' weather back to a usual day of 1 on average, and how far the whole market usually goes on a day when neither is rough. */
    scale: 0.84, moves: 0.95,
  },
  /**
   * A company has rough days of its own. How much of the market's roughness its own moves follow, as a power, how far a mood of its own takes
   * them, as a logarithm, and the share of that mood left the next day.
   */
  moods: { follows: 0.5, rough: 0.5, lasts: 0.8 },
  /** How much trade differs from day to day beyond what the roughness of the day explains, as logarithms: with the company's mood, by itself, and for the whole market. */
  busy: { mood: 0.25, own: 0.25, all: 0.15 },
  /** How much livelier the market's path is inside a day than a day of usual moves would need. Days that gap or trend go further than that. */
  path: 1.1,
  /** How far apart round prices are, as a share of the price. People name these, so orders gather at them. */
  round: 0.006,
};

interface CueSettings {
  /** One usual day's move: a fraction of its level, or so much of its own unit when it is `plain`. */
  readonly day: number; readonly plain?: boolean;
  /** Share of its variance that comes overnight. */
  readonly night: number;
  /** Share of its distance from its own middle that is left the next day. A cause that starts again each morning keeps nothing. */
  readonly keeps: number;
  /** How far the whole market goes for one usual day of this, in the market's own usual days. */
  readonly market: number;
  /** How far it goes along with causes named before it, from -1 to 1. */
  readonly with: Partial<Record<CueId, number>>;
  /** What it does to an industry beyond that, and to single companies, which count instead of their industry's. In usual days of the company. */
  readonly industries: Readonly<Record<string, number>>;
  readonly companies: Readonly<Record<string, number>>;
}
/** The seven outside causes, in the order they are drawn. The ways they push are the links that people in the market describe. */
export const CAUSES: Readonly<Record<CueId, CueSettings>> = {
  us: { day: 0.009, night: 1, keeps: 0.998, market: 0.4, with: {}, industries: { 'Information Technology': 0.34 }, companies: {} },
  flows: {
    day: 2600, plain: true, night: 0, keeps: 0, market: 0.4, with: { us: 0.25 }, industries: {},
    companies: { HDFCBANK: 0.24, ICICIBANK: 0.22, RELIANCE: 0.2, AXISBANK: 0.1, INFY: 0.1, BHARTIARTL: 0.1, LT: 0.08 },
  },
  crude: {
    day: 0.02, night: 0.5, keeps: 0.985, market: -0.1, with: { us: 0.15 }, industries: { 'Automobile and Auto Components': -0.06 },
    companies: { ONGC: 0.6, RELIANCE: 0.1, COALINDIA: 0.15, INDIGO: -0.45, ASIANPAINT: -0.42, ULTRACEMCO: -0.12, GRASIM: -0.1, HINDUNILVR: -0.1 },
  },
  rupee: {
    day: 0.0028, night: 0.3, keeps: 0.995, market: -0.12, with: { us: -0.2, flows: -0.35, crude: 0.2 }, industries: { 'Information Technology': 0.32 },
    companies: { SUNPHARMA: 0.33, DRREDDY: 0.33, CIPLA: 0.31, INDIGO: -0.15, ADANIPORTS: 0.05 },
  },
  rates: {
    day: 0.0055, night: 0.2, keeps: 0.99, market: -0.12, with: { crude: 0.2, rupee: 0.15 }, industries: { 'Financial Services': -0.24, 'Automobile and Auto Components': -0.2, Power: -0.12 },
    companies: { BAJFINANCE: -0.34, SHRIRAMFIN: -0.34, BAJAJFINSV: -0.26, BSE: -0.05, HDFCLIFE: -0.05, SBILIFE: -0.05, LT: -0.12, ULTRACEMCO: -0.08 },
  },
  metals: {
    day: 0.013, night: 0.5, keeps: 0.985, market: 0.05, with: { us: 0.25, crude: 0.15 }, industries: {},
    companies: { TATASTEEL: 0.58, JSWSTEEL: 0.54, HINDALCO: 0.62, ADANIENT: 0.15, COALINDIA: 0.08, MARUTI: -0.06, TMPV: -0.06 },
  },
  rural: {
    day: 0.9, plain: true, night: 0.3, keeps: 0.97, market: 0.04, with: {}, industries: { 'Fast Moving Consumer Goods': 0.3 },
    companies: { 'M&M': 0.38, 'BAJAJ-AUTO': 0.34, EICHERMOT: 0.28, MARUTI: 0.15, SHRIRAMFIN: 0.14, ASIANPAINT: 0.1 },
  },
};

export type Regime = 'quiet rise' | 'choppy range' | 'correction' | 'panic' | 'recovery';
export type DayKind = 'range' | 'trend' | 'gap' | 'event' | 'stress';
interface RegimeSettings {
  /** How rough its days are against a usual one, how much more closely shares follow the market, and how much less they go their own ways. */
  readonly storm: number; readonly tight: number; readonly loose: number;
  /** Which way things lean, in usual days of each. */
  readonly leans: Partial<Record<CueId | 'market', number>>;
  /** Chances of each kind of day, when the calendar does not settle it. */
  readonly days: Readonly<Record<Exclude<DayKind, 'event'>, number>>;
}
/** The market's weather. Most of what makes a correction is foreign selling, so the cause can be seen. */
export const REGIMES: Readonly<Record<Regime, RegimeSettings>> = {
  'quiet rise': { storm: 0.78, tight: 0.92, loose: 1.03, leans: { market: 0.22, flows: 0.28, us: 0.12 }, days: { range: 0.55, trend: 0.33, gap: 0.12, stress: 0 } },
  'choppy range': { storm: 0.92, tight: 0.96, loose: 1.02, leans: {}, days: { range: 0.62, trend: 0.16, gap: 0.21, stress: 0.01 } },
  correction: { storm: 1.15, tight: 1.12, loose: 0.95, leans: { market: -0.16, flows: -0.5, us: -0.16, rupee: 0.25 }, days: { range: 0.28, trend: 0.38, gap: 0.26, stress: 0.08 } },
  panic: { storm: 1.6, tight: 1.3, loose: 0.87, leans: { market: -0.25, flows: -0.7, us: -0.35, rupee: 0.4 }, days: { range: 0.05, trend: 0.3, gap: 0.3, stress: 0.35 } },
  recovery: { storm: 1, tight: 1.04, loose: 0.99, leans: { market: 0.24, flows: 0.4, us: 0.2, rupee: -0.15 }, days: { range: 0.36, trend: 0.42, gap: 0.2, stress: 0.02 } },
};
/**
 * What a kind of day does to the moves a session begins with and the moves it makes: a share of the usual, or a push of at least so much one
 * way, which makes a gap or a trend. A session with this many results or more is a day of events.
 */
export const DAYS = {
  range: { night: 0.75, day: 0.55 }, trend: { night: 0.85, push: [0.65, 0.5] }, gap: { push: [0.9, 0.6], day: 0.85 }, event: { night: 1, day: 1 }, stress: { night: 1.1, day: 1.1, storm: 1.25 },
  manyResults: 3,
};
type Spell = readonly [Regime, number, number];
/**
 * A season is a quarter of the year, about sixty sessions, so that each has one round of results. Its weather is dealt from these, and the
 * last spell runs to the end of it. `shock` is the spell that something outside sets off.
 */
export const SEASONS: readonly { readonly share: number; readonly spells: readonly Spell[]; readonly shock?: number; /** Chance that a panic follows the correction, and how long it lasts. */ readonly panic: number }[] = [
  { share: 0.46, spells: [['quiet rise', 11, 18], ['choppy range', 9, 14], ['correction', 6, 10], ['recovery', 9, 14], ['quiet rise', 60, 60]], shock: 2, panic: 0.3 },
  { share: 0.18, spells: [['quiet rise', 18, 28], ['choppy range', 12, 18], ['quiet rise', 60, 60]], panic: 0 },
  { share: 0.16, spells: [['choppy range', 4, 9], ['correction', 5, 8], ['recovery', 10, 15], ['choppy range', 8, 14], ['quiet rise', 60, 60]], shock: 1, panic: 0.5 },
  { share: 0.2, spells: [['choppy range', 12, 18], ['correction', 8, 14], ['choppy range', 6, 12], ['recovery', 7, 11], ['quiet rise', 60, 60]], panic: 0.15 },
];
export const PANIC_LASTS = [3, 5] as const;
/** What comes from outside on the first day of a correction that something set off: how often each, the way that hurts, how far at least and how much it differs, and what fear adds to the market's open. */
export const SHOCK = { causes: [['us', 0.35, -1], ['crude', 0.25, 1], ['flows', 0.15, -1], ['rates', 0.15, 1], ['rupee', 0.1, 1]] as readonly (readonly [CueId, number, 1 | -1])[], push: [2.4, 0.6], fear: -0.9 };

/** What a company tells once a quarter, against what was expected of it. */
export const RESULTS = {
  /** Days after the quarter ends before the first company tells. */
  first: 9,
  /** Where in the weeks that are allowed an industry usually tells, from 0 to 1, and how far companies stray from that. */
  when: { 'Information Technology': 0.1, 'Financial Services': 0.35, others: 0.62 }, strays: 0.17,
  /** Share told while the exchange is open, the most in one session, the ticks between, and the hours they fall in, as shares of the session. */
  inHours: 0.45, most: 2, apart: 2700, hours: [0.4, 0.88],
  /** How far a surprise of one usual size moves a company, in its usual days, and how growth and margin count towards it. */
  move: 2.1, growth: 0.8, margin: 0.6, limit: 6.5,
  /** A share of what it is worth comes out slowly, over the sessions after. */
  slow: 0.2, slowKeeps: 0.72,
  /** What it says of the two largest others in its industry. */
  peers: 0.15,
  /** Points of growth in one usual surprise, and the share of its usual margin in one. */
  points: 3.6, marginShare: 0.035,
  /** How much busier a company is on the day it tells, or the day after when it waited for the close. */
  busier: 1.7,
};
/** Growth and margin that companies of an industry usually show, in percent. They only set the numbers a line is printed with. */
export const USUAL: Readonly<Record<string, readonly [number, number]>> = {
  'Information Technology': [7, 22], 'Financial Services': [14, 36], Healthcare: [12, 24], 'Automobile and Auto Components': [11, 13], 'Fast Moving Consumer Goods': [7, 22], 'Metals & Mining': [9, 16],
  'Oil Gas & Consumable Fuels': [6, 17], Power: [8, 38], 'Capital Goods': [15, 24], Construction: [13, 11], 'Construction Materials': [9, 18], 'Consumer Durables': [12, 14], 'Consumer Services': [20, 9], Services: [14, 28], Telecommunication: [13, 52],
};
/** Days on which everyone listens at one hour. Jumps are in usual days of whatever they move. */
export const FIXTURES = {
  /** The central bank holds, moves as expected, or surprises. Each has a chance, and its jump in the yield is at least the first and differs by the second. */
  policy: { asExpected: 0.55, moves: 0.15, tone: 0.9, surprise: [2.6, 0.8], points: 0.25 },
  /** What usual surprises in the two numbers do to the market, and how hard the budget pushes the industries it names. */
  budget: { spending: 0.9, deficit: -0.7, industries: 4, push: [1.2, 0.5], spendingGrowth: 11, spendingPoints: 2.5, deficitAt: 4.3, deficitPoints: 0.12 },
  /** Monthly sales of cars, tractors and two-wheelers: how far they move rural demand, the makers themselves, and the hours they are told in, which are earlier on a day that has the budget. */
  sales: { rural: 2.2, makers: 0.5, growth: 7, points: 4, hours: [0.15, 0.3], beforeBudget: [0.15, 0.2] },
};

/**
 * The shape of a day, as points to draw straight lines between: minutes from the open, and how lively the market is there. It was measured on the
 * minutes of 391 real sessions. The first minute is wildest, the middle of the day is quiet, and trade comes back before the close while prices do not.
 */
export const SHAPE = {
  moves: [[0, 10], [1, 5.6], [2, 3.6], [3, 2.9], [5, 2.2], [10, 1.75], [15, 1.5], [30, 1.25], [45, 1.1], [60, 1.02], [90, 0.93], [120, 0.87], [150, 0.83], [180, 0.8], [240, 0.75], [300, 0.77], [330, 0.87], [360, 0.84], [360, 1.25], [361, 0.95], [362, 0.8], [365, 0.9], [370, 0.95], [372, 1.1], [374, 1.25], [374, 2.3], [375, 2.3]] as readonly (readonly [number, number])[],
  trade: [[0, 5.6], [1, 5.6], [1, 3.8], [2, 3.2], [3, 2.6], [5, 2.15], [10, 1.6], [15, 1.35], [30, 1.02], [45, 0.88], [60, 0.8], [90, 0.77], [120, 0.74], [150, 0.72], [210, 0.71], [270, 0.74], [300, 0.92], [330, 1.2], [345, 1.5], [350, 1.8], [350, 2.8], [360, 3], [360, 4.8], [361, 4], [365, 4], [365, 4.9], [370, 5.2], [370, 6.2], [374, 6.8], [374, 5], [375, 5]] as readonly (readonly [number, number])[],
  /** Busy and quiet spells of the whole market and of one company: how far they go, as a logarithm, and how many minutes they last. */
  market: { spread: 0.24, lasts: 35 }, company: { spread: 0.32, lasts: 4 },
  /** How much of a lively spell shows in trade, and how much one minute differs from the next for no reason, in moves and in trade, as logarithms. A few minutes see a rush, and how much trades in the first one differs most from day to day. */
  follows: 1.15, flickers: { moves: 0.2, trade: 0.1, rushes: 0.5, opens: 0.7 },
  /** The last minutes differ less from day to day, because everybody has to be done by then: from which minute, and how much of their own ways they keep. */
  late: { from: 345, keeps: 0.65 },
  /** Trade has spells that prices take no part in. */
  trades: { spread: 0.42, lasts: 80 },
  /** It has rushes too: the chance of one in a minute, how large a usual one is, as a logarithm, and how many minutes it takes to fade. None is larger than the last number, or one minute would be most of a day. */
  rushes: { chance: 0.05, size: 1.1, lasts: 4, most: 3.4 },
  /** How much of a rush shows in how far prices move, as a power. */
  shakes: 0.25,
  /** What trades however quiet it is, against a usual minute. */
  always: 0.5,
  /** Quotes are thin when prices fly and thick when much trades. How much of trade shows in them, as a power, and the thinnest and thickest they get, against a usual minute. */
  depth: { trade: 0.5, limits: [0.3, 2.5] as const },
};

/**
 * The deck of rare events: the share of sessions that draw from it, how often each card comes, and the part of the session it falls in. A mistake is a share
 * of a usual day's trade and stops so many usual days from the price, a block and a squeeze are shares of a day's trade, and a hole lasts so many ticks.
 */
export const DECK = {
  share: 0.25,
  odds: { mistake: 0.19, outside: 0.17, block: 0.17, hoax: 0.15, squeeze: 0.13, hole: 0.14, policy: 0.045, fright: 0.005 },
  hours: { mistake: [0.08, 0.8], outside: [0.12, 0.85], block: [0, 0], hoax: [0.1, 0.75], squeeze: [0.84, 0.9], hole: [0.1, 0.85], policy: [0.15, 0.7], fright: [0.15, 0.6] } satisfies Record<string, readonly [number, number]> as Readonly<Record<'mistake' | 'outside' | 'block' | 'hoax' | 'squeeze' | 'hole' | 'policy' | 'fright', readonly [number, number]>>,
  mistake: { share: [0.02, 0.05], stops: [0.7, 1.4], undoes: 900 }, block: [0.03, 0.08], squeeze: [0.15, 0.25], hole: { lasts: [180, 480], thin: 1.6 },
  /** Ticks until the rumour is denied. */
  denied: 1200,
  /** Causes that news from outside can move, by day what one usual day of each is as a fraction, and how many of those it jumps. */
  outside: { causes: [{ id: 'crude', share: 0.45, day: 0.02, hurts: true }, { id: 'rupee', share: 0.3, day: 0.0028, hurts: true }, { id: 'metals', share: 0.25, day: 0.013, hurts: false }], push: [1.8, 3.4] },
  rate: { push: [1.8, 3], points: 0.25 },
  /** How far a fright sends belief, as a logarithm. */
  fright: [0.16, 0.19],
} as const;

export type HouseKind = 'foreign fund' | 'domestic fund' | 'insurer' | 'index fund' | 'quant fund' | 'trading desk';
/** One institution: what it holds in all, in crore, and how far its tastes differ from the index. Trading desks hold nothing overnight. */
interface Institution { readonly kind: HouseKind; readonly crore: number; readonly taste: number; /** Bets against what has run too far, where others of its kind go along. */ readonly fades?: boolean }
const some = (kind: HouseKind, taste: number, ...crore: number[]): Institution[] => crore.map((c) => ({ kind, crore: c, taste }));
/** The twenty-four large hands of the market. They are kinds, and no real firm is meant by any. */
export const INSTITUTIONS: readonly Institution[] = [
  ...some('foreign fund', 0.35, 210_000, 160_000, 120_000, 90_000, 60_000, 45_000), ...some('domestic fund', 0.45, 190_000, 150_000, 110_000, 80_000, 50_000, 35_000),
  ...some('insurer', 0.5, 260_000, 120_000, 60_000), ...some('index fund', 0, 170_000, 110_000, 60_000),
  ...some('quant fund', 0.8, 45_000, 35_000), { kind: 'quant fund', crore: 25_000, taste: 0.8, fades: true }, ...some('trading desk', 0, 0, 0, 0),
];
/**
 * How institutions decide. Shares of what they hold, unless it says otherwise, and `a_day` is the most one order takes of a company's usual day.
 * How far something ran is in its usual moves over so long.
 */
export const PLANS = {
  /** The most of a usual day that any order takes when its time runs out. */
  hurry: 0.07,
  foreign: {
    every: 4, looks: 5, names: 9, rotates: 4, heavy: 3, sessions: [3, 8] as const, share: 0.028, a_day: 0.045, moves: 0.55, most: 2.2, taste: 0.45,
    /** What counts as both the world and the rupee turning, and how much surer that makes them. */
    both: 0.35, bothTimes: 1.6,
    /** What the others have been doing lately adds this much. */
    follows: 0.5,
    /** How much more of an order they do on a day when flows go its way, for each usual day's flow. On a day that goes hard against it they wait. */
    leans: 1.1,
  },
  domestic: {
    names: 10, money: 0.02, spends: 6, a_day: 0.035, looks: 12, acts: 0.4, chases: 0.5,
    dip: { over: 3, by: 1.4, share: 0.02, sessions: [3, 6] as const }, profits: { over: 20, by: 1.6, share: 0.015, sessions: [4, 8] as const },
  },
  insurer: { every: 5, looks: 9, over: 60, by: 1.05, below: [0.15, 0.6], share: 0.03, a_day: 0.04, takes: 0.12, sessions: [8, 14] as const },
  index: { money: 0.0022, grows: 0.15, most: 0.03, rebalance: { share: 0.4, by: [0.02, 0.06], most: 0.35 } },
  quant: {
    share: 0.12, a_day: 0.035,
    follow: { every: 3, over: 20, by: 0.9, names: 5, sessions: [3, 6] as const }, fade: { every: 1, over: 3, by: 1.7, names: 3, sessions: [1, 2] as const },
  },
};

/**
 * What trading leaves on a chart, for days that nobody replays order by order. These were measured on days that were, and
 * `npm run check-history` says how far the two have drifted apart. Moves are in usual minutes of the company.
 */
export const SKETCH = {
  /** Sessions whose minutes can still be seen. Older ones keep one bar each. */
  sessions: 30,
  /** How far a minute's last price strays from belief: the share of the last minute's stray that is left, the share of new moves it has not caught up with, how much of the news it catches up with in a minute, and what trading adds. The last order of a minute pushes it a little too, and that is gone by the next. */
  keeps: 0.957, lags: 0.478, catchesNews: 0.244, strays: 0.428, pushes: 0.227,
  /** Now and then a minute strays further. */
  lurch: { chance: 0.103, times: 2.82 },
  /** How much livelier a minute is for each usual minute the one before it ranged over, as a logarithm around a usual range. */
  lively: { strays: 0.0811, wanders: 0.0351 }, usualRange: 1.45,
  /** How much of a lively hour shows in how far a minute strays, how far it wanders and what it trades, as powers of how lively it is. */
  hours: { strays: 0.967, wanders: 0.878, volume: 0.657 },
  /** From one minute's last price to the next one's first, and what each usual minute that the tick is wide adds to it. */
  gap: 0.155, gapTick: 0.424,
  /** How far prices wander inside a minute, how much a wide tick adds to that, how much it differs from minute to minute, how often a minute that wandered far one way did not go the other, and how far the move from first to last holds back both. */
  wander: 0.5, wanderTick: 0.738, wanders: 0.511, oneWay: 0.534, heeds: 0.418,
  /** How far the two auctions land from belief. */
  open: 0.18, close: 0.324,
  /** Shares of a usual day that change hands in each auction, and how much that differs, as a logarithm. */
  auctions: { open: 0.00997, close: 0.0678, differs: 0.183 },
  /**
   * A minute's volume against a usual one: less in a still minute, more for each usual minute its price ranges over up to a
   * limit, more for each it has strayed, more for a stir, and chance. As logarithms.
   */
  volume: { still: -0.762, range: 0.382, rangeLimit: 4, stray: 0.0759, stir: 0.473, differs: 0.417 },
  /** News stirs this long, and prices wander this much further while it does. */
  stir: { lasts: 100, wander: 2.55 },
  /** What traders who disagree about the news add to a minute's volume and to how far prices wander, for the square of each usual minute between them, up to a limit. */
  dispute: { adds: 1.01, limit: 1.11 },
  /**
   * A whole day drawn in one go: how far it wanders against the sum of its minutes, how much further for each usual stir of news, how
   * much that differs, and how often a day that wandered far one way did not go the other. Then its volume against a usual day's, as a power of how busy the day is, with what a stir adds and how much it differs.
   */
  day: { wander: 0.876, stirred: 0.2, wanders: 0.145, oneWay: 0.74, volume: 0.982, busy: 0.93, stir: 0.131, differs: 0.128 },
  /** How far an index reaches in a minute or a day against how far its members do, when they are few and when they are all fifty. Its drawn minutes follow so many of its heaviest members. */
  index: { few: 0.77, many: 0.49, follows: 12 },
};

/**
 * How the gauge of expected movement follows the index. One day's surprise counts for `heeds` of it, a fall is felt as if it were `leans`
 * usual days deeper, and `keeps` of what was expected is still expected a day later. The fifty together usually move `usual` in a day.
 * Whoever sells insurance asks more than it will cost, by `premium`, and the night brings `night` of a day's surprises.
 */
export const GAUGE = { heeds: 0.03, leans: 1.2, keeps: 0.9, usual: 0.0085, premium: 1.12, night: 0.27 };
