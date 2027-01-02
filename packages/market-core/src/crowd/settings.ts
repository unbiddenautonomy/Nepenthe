import type { Tick } from '../units.ts';

const between = (least: number, most: number): readonly [number, number] => [least, most];

/**
 * How the crowd trades. Prices are in units and sizes in shares of a usual company, which `Desk` turns into each
 * company's own. `npm run calibrate` measures what these settings give.
 */
export const CROWD = {
  /** Shares a company at a `size` of 1 trades in a day. Set from what the settings below give. */
  usualShares: 10_400_000,
  makers: {
    count: 3,
    /** Shares a one-unit move absorbs. The quotes hold this much a unit, so an order pays for the move it causes. */
    depth: 540,
    levels: 10,
    /** Units between one maker's prices. The makers sit on different prices, so together they fill the ladder. */
    step: 7,
    /**
     * What waits further out, for the day when somebody sells more than the ladder holds: how many units from the front it begins, how far
     * apart its prices are, how many there are, and how much they hold for each unit against the ladder. Without it, one large order falls
     * through to whatever old order lies below, and a share loses a tenth of its price for a second.
     */
    deep: { from: 60, step: 20, levels: 40, holds: 0.6 },
    /** Units from the middle to the first quote. */
    halfSpread: 0.66,
    /** Shares held that shift a maker's quotes by one unit against them. */
    lean: 12_000,
    leanLimit: 3,
    /** They come to expect more of what has been coming, so only the rest of it moves their prices: how much of it they expect, and how far back they look. */
    expects: 0.3, recalls: 130 as Tick,
    /** The most of it that they come to expect, in shares a tick. A rush is always a surprise. */
    expectsMost: 240,
    /** How much of what the market and its industry do to a company they put into its price at once. They watch the index like everyone else. */
    sees: 1,
    /** Part of what a surprise moves their prices by goes away again: how much of it, and how many ticks that takes. */
    springs: 0.57, settles: 12 as Tick,
    /** The most units one tick teaches them, and how far their middle may stand from what the book shows before they doubt themselves. */
    learns: 30, doubts: 12,
    /** They take an order that somebody left behind when it stands this many units on the wrong side of their middle. */
    takes: 3, takesMost: 5000,
    /** How much wider they quote when prices move more than usual. */
    wary: 0.6,
  },
  noise: {
    count: 18,
    /** Chance of an order on each tick. */
    rate: 0.6,
    limitShare: 0.3,
    /** Average shares in an order. */
    size: 720,
    /** Most orders are small and a few are very large: how far their sizes spread beyond that, as a logarithm. */
    tail: 1.2,
    sizeLimit: 25_000,
    /** How long an unfilled limit order waits. */
    patience: 100 as Tick,
    /** Furthest a limit order sits behind the best price, in units. */
    behind: 10,
    /** How far they lean to the side that shows more in its best few prices. */
    heeds: 0.06, looksAt: 8,
    /** How far people lean one way for a while, as a share of them, and for how long. */
    mood: { spread: 0.04, lasts: 90 as Tick },
  },
  believers: {
    count: 12,
    /** Ticks between one trader's decisions. */
    every: 8 as Tick,
    /** Shares per decision for each unit that the gap between belief and price is wider than they let pass. */
    size: 3,
    sizeLimit: 9000,
    /** How far apart they are in what they think a share is worth, in units. */
    disagreement: 6,
    /** Units of gap that the quickest of them lets pass, and the slowest. A large order meets more of them the further it pushes. */
    patience: between(4, 220),
    /** News they have just heard makes them act on a smaller gap and with more, and that wears off over so long. A story that moves worth by one usual day counts as 1. */
    fresh: { lasts: 200 as Tick, hastens: 4, adds: 4, every: 4 as Tick, looks: 90 as Tick },
    restingSize: 200,
    /** In an auction they also leave orders further out for whoever has to trade: how many times as far, and how many times as much. */
    ladder: [[1, 1], [5, 1], [20, 3]] as const,
  },
  trend: {
    count: 6,
    every: 10 as Tick,
    /** How far back a trader looks. */
    window: 50 as Tick,
    /** Units of move in that window that start a trade. Each trader's own level is up to twice this. */
    trigger: 18,
    size: 200,
    hold: 100 as Tick,
  },
  /** The institutions' hands. Times are ticks, and sizes are shares of the day's part of an order unless it says otherwise. */
  hands: {
    /** When the first of them start after the open, and how long before the close the last mean to be done. */
    starts: 60, ends: 900,
    /** An order of this share of a usual day takes all the hours there are. One of a quarter of that takes half of them, and none takes less than the second number. */
    whole: 0.2, shortest: 0.1,
    /** Between one part and the next. */
    every: between(25, 70),
    /** How often a part waits at the best price, and does not take what is there. */
    waits: 0.55,
    /** A part is never larger than so many usual ones, and never smaller than so many shares of a usual company. */
    most: 3, least: 120,
    /** How far behind patient hands let themselves fall. */
    slack: 0.08,
    /** What an order shows at the best price, and what one that waits at its own price shows, of what is left. */
    shows: 0.25, front: 0.04,
    /** How many send something into the opening auction and how much, and the ticks over which orders reach an auction. */
    auctions: { opens: 0.35, part: 0.05, within: 240 },
  },
  /** People who trade for the day on borrowed money. */
  intraday: {
    count: 12, every: 15 as Tick,
    /** Chance at each look that somebody who holds nothing goes in, and the shares they bring. Each stands for many small accounts. */
    chance: 0.012, size: 2000,
    /** How strongly they run after the price, the looks back they compare it with, and the units it has to move for the whole of that. */
    herd: 0.25, looks: 20, stretch: 60,
    /** Units from the price to a stop, and how often it goes past the day's edge when that is near enough. */
    stopAway: between(25, 150), atEdge: 0.6,
    /** What they hope to gain for each unit they risk, how many get out at a round price, and how long they stay. */
    hopes: 1.3, atRound: 0.3, holds: between(1200, 9000),
    /** Nobody goes in so late, and brokers close the rest over so long. */
    lastIn: 1800, closesOver: 240,
  },
  /** One trader for each pair. How far apart is in usual days of each. */
  pairs: { every: 5 as Tick, size: 3000, apart: 0.07, steps: 3, memory: 1500, leaves: 900 },
  /** How much of a leader's move the others' makers follow, and how many ticks that takes them. */
  followers: { share: 0.15, lasts: 12 },
  spoofer: {
    /** How many days they come on, the companies they look at, and how often they stack orders. */
    days: 0.4, companies: 2, acts: between(5, 11),
    after: 900, before: 1500, holds: between(25, 90),
    /** Shares in each of the orders they do not mean and where the orders go, in units from the best price and never nearer than so many ticks. */
    levels: 3, size: 14_000, away: 6, step: 3, ticks: 2,
    /** Shares in the one they do. */
    means: 2500,
  },
  /** Trading desks and their failed breaks. */
  breaks: { every: 10 as Tick, range: 1800, past: 8, back: 6, fails: 900, room: 15, size: 24_000, clip: 3000, leaves: 1500 },
  /** How many times their usual size traders bring to the two auctions, where a whole crowd meets at one price. */
  auctions: { opening: { noise: 0.3, believers: 130 }, closing: { noise: 8, believers: 200 } },
};
export type CrowdSettings = typeof CROWD;
