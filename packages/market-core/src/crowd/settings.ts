import type { Tick } from '../units.ts';

/**
 * How the crowd trades. Prices are in cents on a ticker of average volatility, and scale with a ticker's own.
 * `npm run calibrate` measures what these settings give against the plan's table.
 */
export const CROWD = {
  value: {
    /** Movement of the hidden value in a day with no news, as a fraction. */
    dayMove: 0.015,
  },
  makers: {
    count: 3,
    /** Shares a one-cent move absorbs. The quotes hold this much a cent, so an order pays for the move it causes. */
    depth: 220,
    /** Share of the distance to the visible price that the makers close each tick. */
    heed: 0.15,
    levels: 10,
    /** Cents between one maker's prices. The makers sit on different prices, so together they fill the ladder. */
    step: 7,
    /** Cents from the middle to the first quote. */
    halfSpread: 0.4,
    /** Extra half-spread for each unit of a ticker's volatility. */
    halfSpreadVolatility: 0.35,
    /** Shares held that shift a maker's quotes by one cent against them. */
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
    /** Furthest a limit order sits behind the best price, in cents. */
    behind: 10,
  },
  believers: {
    count: 12,
    /** Ticks between one trader's decisions. */
    every: 30 as Tick,
    /** Shares per decision for each cent between belief and price. */
    size: 10,
    sizeLimit: 3000,
    /** How far apart they are in what they think a share is worth, as a fraction. */
    disagreement: 0.0006,
    /** Cents of gap they let pass. */
    patience: 4,
    restingSize: 200,
  },
  trend: {
    count: 6,
    every: 10 as Tick,
    /** How far back a trader looks. */
    window: 50 as Tick,
    /** Cents of move in that window that starts a trade. Each trader's own level is up to twice this. */
    trigger: 18,
    size: 200,
    hold: 100 as Tick,
  },
};
export type CrowdSettings = typeof CROWD;
