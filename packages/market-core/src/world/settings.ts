/** What moves the companies from day to day. The slices that add the cues, the regimes and the seasons build on these. */
export const WORLD = {
  /** Share of a day's variance that comes overnight. */
  overnight: 0.25,
  /** How far the whole market usually moves in a day, as a fraction. */
  market: 0.007,
  /** Published betas are part noise, so each is moved this share of the way to 1. */
  betaPull: 1 / 3,
  /** Of the movement the market does not explain, the share a company has in common with its industry. */
  industry: 0.35,
  /** Rough days follow rough days, and follow falls more than rises. */
  storm: {
    /** Share of today's roughness that is left tomorrow. */
    lasts: 0.96,
    /** What a day of twice its usual movement adds for tomorrow, and what one that falls by its usual movement adds, as logarithms. */
    surprise: 0.1, fall: 0.06,
    /** No day is calmer or rougher than this, against a usual one of 1. */
    limits: [0.4, 3.5],
  },
  /** How much one company's trade differs from day to day beyond what the roughness of the day explains, as a logarithm. */
  busy: 0.25,
};

/**
 * What trading leaves on a chart, for days that nobody replays order by order. These were measured on days that were, and
 * `npm run check-history` says how far the two have drifted apart. Moves are in usual minutes of the company.
 */
export const SKETCH = {
  /** Sessions whose minutes can still be seen. Older ones keep one bar each. */
  sessions: 30,
  /** How far a minute's last price strays from belief: the share of the last minute's stray that is left, the share of new moves it has not caught up with, how much of the news it catches up with in a minute, and what trading adds. */
  keeps: 0.49, lags: 0.661, catchesNews: 0.397, strays: 0.623,
  /** Now and then a minute strays further. */
  lurch: { chance: 0.104, times: 2.32 },
  /** How much livelier a minute is for each usual minute the one before it ranged over, as a logarithm around a usual range. */
  lively: { strays: 0.0471, wanders: 0.0926 }, usualRange: 1.45,
  /** From one minute's last price to the next one's first, and what each usual minute that the tick is wide adds to it. */
  gap: 0.0959, gapTick: 0.737,
  /** How far prices wander inside a minute, how much a wide tick adds to that, how much it differs from minute to minute, how often a minute that wandered far one way did not go the other, and how far the move from first to last holds back both. */
  wander: 0.617, wanderTick: 0.848, wanders: 0.413, oneWay: 0.722, heeds: 0.725,
  /** How far the two auctions land from belief. */
  open: 0.18, close: 0.457,
  /** Shares of a usual day that change hands in each auction, and how much that differs, as a logarithm. */
  auctions: { open: 0.0126, close: 0.0464, differs: 0.146 },
  /**
   * A minute's volume against a usual one: less in a still minute, more for each usual minute its price ranges over up to a
   * limit, more for each it has strayed, more for a stir, and chance. As logarithms.
   */
  volume: { still: -0.455, range: 0.197, rangeLimit: 4, stray: 0.098, stir: 0.619, differs: 0.19 },
  /** News stirs this long, and prices wander this much further while it does. */
  stir: { lasts: 100, wander: 2.13 },
  /** What traders who disagree about the news add to a minute's volume and to how far prices wander, for the square of each usual minute between them, up to a limit. */
  dispute: { adds: 0.031, limit: 0.544 },
  /** A whole day drawn in one go: how far it wanders against the sum of its minutes, and its volume against a usual day's with how much that differs. */
  day: { wander: 1, volume: 1.02, differs: 0.08 },
};
