import type { Tick } from '../units.ts';

/**
 * How the crowd trades. Prices are in units and sizes in shares of a usual company, which `Desk` turns into each
 * company's own. `npm run calibrate` measures what these settings give.
 */
export const CROWD = {
  /** Shares a company at a `size` of 1 trades in a day. Set from what the settings below give. */
  usualShares: 10_000_000,
  value: {
    /** Share of a day's variance that comes overnight. */
    overnight: 0.25,
  },
  makers: {
    count: 3,
    /** Shares a one-unit move absorbs. The quotes hold this much a unit, so an order pays for the move it causes. */
    depth: 270,
    /** Share of the distance to the visible price that the makers close each tick. */
    heed: 0.15,
    levels: 10,
    /** Units between one maker's prices. The makers sit on different prices, so together they fill the ladder. */
    step: 7,
    /** Units from the middle to the first quote. */
    halfSpread: 0.75,
    /** Shares held that shift a maker's quotes by one unit against them. */
    lean: 12_000,
    leanLimit: 3,
  },
  noise: {
    count: 18,
    /** Chance of an order on each tick. */
    rate: 0.6,
    limitShare: 0.3,
    /** Average shares in an order. */
    size: 800,
    sizeLimit: 5000,
    /** How long an unfilled limit order waits. */
    patience: 100 as Tick,
    /** Furthest a limit order sits behind the best price, in units. */
    behind: 10,
  },
  believers: {
    count: 12,
    /** Ticks between one trader's decisions. */
    every: 30 as Tick,
    /** Shares per decision for each unit between belief and price. */
    size: 10,
    sizeLimit: 3000,
    /** How far apart they are in what they think a share is worth, in units. */
    disagreement: 6,
    /** Units of gap they let pass. */
    patience: 4,
    restingSize: 200,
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
  /** How many times their usual size traders bring to the two auctions, where a whole crowd meets at one price. */
  auctions: { opening: { noise: 2, believers: 60 }, closing: { noise: 8, believers: 200 } },
};
export type CrowdSettings = typeof CROWD;
