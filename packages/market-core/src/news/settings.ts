import type { StorySource } from '../public.ts';
import type { Tick, Ticker } from '../units.ts';

/** How news works. `npm run check-news` measures what these settings give against the plan's checks. */
export const NEWS = {
  /** Move in what the crowd believes for a shock of strength 1 on a ticker of average volatility. */
  move: 0.01,
  /** No shock moves belief by more than this. */
  moveLimit: 0.05,
  visitorSize: 1.5,
  /** A headline for the whole building reaches every ticker at this share. */
  wholeHouse: 1 / 3,
  /** Shocks on one ticker land at least this far apart. */
  apart: 20 as Tick,
  rumourHalfLife: 450 as Tick,
  /** A reader at least this sure moves the crowd by the full amount. */
  sureEnough: 60,
  /** What a line that only repeats recent news still counts for. */
  staleCounts: 0.25,
  hearing: {
    /** Average ticks before a value trader hears. */
    delay: 30,
    delayLimit: 150,
    /** How differently they read a clear headline, and how much more an unclear one. */
    doubt: 0.3,
    extraDoubt: 0.7,
    /** Once a story is settled there is less to disagree about. */
    settledDoubt: 0.1,
  },
  makers: { widen: 2, thin: 0.5, ease: 50 as Tick },
  burst: {
    /** Extra chances of an order each tick. With the usual one, noise traders come up to four times as often. */
    slots: 3,
    lasts: 100 as Tick,
    /** How far the burst leans the way of the news. */
    lean: 0.02,
  },
  wire: {
    /** Lines sit in slots ten seconds apart and are then moved about, never closer than `gap`. */
    first: 200 as Tick,
    slot: 100 as Tick,
    slots: 33,
    gap: 80 as Tick,
    density: {
      calm: { stories: [4, 5], mill: 1, neutral: 1, most: 14 },
      normal: { stories: [7, 8], mill: 2, neutral: 2, most: 24 },
      busy: { stories: [10, 11], mill: 3, neutral: 3, most: 30 },
    },
    /** Slots kept for scheduled results. */
    results: 2,
    /** A second or third rumour from the mill, on top of the usual number. */
    extraMill: 0.5,
    development: 0.3,
    /** Slots between a first report and its confirmation or denial, before lines are moved about. */
    settles: [4, 8],
    noticesLimit: 3,
  },
  sizes: [{ size: 0.5, share: 0.5 }, { size: 1, share: 0.35 }, { size: 2, share: 0.15 }],
  /** Chance a story is true, on a good day and a bad one, and how often each comes. The two average the source's record. */
  sources: {
    notices: { share: 0.25, record: 1, good: 1, bad: 1, goodDays: 1, bySize: [0, 0, 0] },
    wire: { share: 0.42, record: 0.9, good: 0.97, bad: 0.76, goodDays: 2 / 3, bySize: [0, 0, 0] },
    /** A large claim from Lift Talk is false more often than a small one. The adjustments average nothing. */
    talk: { share: 0.33, record: 0.5, good: 0.65, bad: 0.35, goodDays: 0.5, bySize: [0.1, -0.023, -0.28] },
  } satisfies Record<StorySource, unknown>,
  /** How many stories a source's long-run record counts for against today's. */
  trustMemory: 4,
  mill: { credibility: 0.5, size: 1, planted: 0.5 },
  leaks: {
    /** Share of true stories one trader learns early. */
    share: 1 / 3,
    early: [50, 150],
    every: 10 as Tick,
    size: 700,
    /** When the trader starts to sell out, after the headline. */
    leaves: 100 as Tick,
  },
  /** How news for one room touches another, as a share of its strength. */
  links: [
    { from: 'CLUB', to: 'REST', share: 0.3 }, { from: 'CLUB', to: 'FLAT', share: -0.25 },
    { from: 'REST', to: 'CLUB', share: 0.15 }, { from: 'FLAT', to: 'PRLR', share: 0.15 },
    { from: 'GRGE', to: 'DECK', share: 0.2 }, { from: 'DECK', to: 'GRGE', share: 0.15 },
    { from: 'PRLR', to: 'CLUB', share: -0.15 },
  ] as { from: Ticker; to: Ticker; share: number }[],
  linkDelay: [10, 30],
};
