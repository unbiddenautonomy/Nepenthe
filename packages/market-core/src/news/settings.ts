import type { StorySource } from '../public.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';

/** How news works. `npm run check-news` measures what these settings give against the plan's checks. */
export const NEWS = {
  /** Move in what the crowd believes for a shock of strength 1, as a share of the company's usual day. */
  move: 2 / 3,
  /** No shock moves belief by more than this many usual days. */
  moveLimit: 10 / 3,
  visitorSize: 1.5,
  /** A headline for the whole market reaches every company at this share. */
  wholeMarket: 1 / 3,
  /** Shocks on one company land at least this far apart. */
  apart: 20 as Tick,
  rumourHalfLife: 2700 as Tick,
  /** A reader at least this sure moves the crowd by the full amount. */
  sureEnough: 60,
  /** What a line that only repeats recent news still counts for. */
  staleCounts: 0.25,
  hearing: {
    /** How soon value traders hear, in ticks: the first of them are machines, then come people who read the newswire, and then everyone else. */
    speeds: [{ share: 1 / 6, least: 1, usual: 1, most: 3 }, { share: 5 / 12, least: 5, usual: 14, most: 30 }, { share: 5 / 12, least: 20, usual: 45, most: 180 }],
    /** How differently they read a clear headline, and how much more an unclear one. */
    doubt: 0.3,
    extraDoubt: 0.7,
    /** Once a story is settled there is less to disagree about. */
    settledDoubt: 0.1,
    /** Talk takes longer to go round than a printed line, and so does what a whole market has to take in. */
    pace: { talk: 1.5, fright: 4 },
  },
  /** People make too much of talk at first, by so much, and get over it with this half-life. */
  excites: { share: 0.4, halfLife: 900 as Tick },
  /** They make too little of what an exchange publishes, and a share as large as this comes out over the days after. */
  drifts: 0.3,
  makers: { widen: 2, thin: 0.5, ease: 50 as Tick },
  burst: {
    /** Extra chances of an order each tick. With the usual one, noise traders come up to four times as often. */
    slots: 3,
    lasts: 100 as Tick,
    /** How far the burst leans the way of the news. */
    lean: 0.02,
  },
  wire: {
    /** Lines sit in slots a little over ten minutes apart and are then moved about, never closer than `gap`. */
    first: HOURS.opens + 300,
    slot: 640 as Tick,
    slots: 33,
    gap: 500 as Tick,
    density: {
      calm: { stories: [4, 5], mill: 1, neutral: 1, most: 14 },
      normal: { stories: [7, 8], mill: 2, neutral: 3, most: 24 },
      busy: { stories: [10, 11], mill: 3, neutral: 3, most: 30 },
    },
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
    /** A large claim in chatter is false more often than a small one. The adjustments average nothing. */
    talk: { share: 0.33, record: 0.5, good: 0.65, bad: 0.35, goodDays: 0.5, bySize: [0.1, -0.023, -0.28] },
  } satisfies Record<StorySource, unknown>,
  /** How many stories a source's long-run record counts for against today's. */
  trustMemory: 4,
  mill: { credibility: 0.5, size: 1, planted: 0.5 },
  leaks: {
    /** Share of true stories one trader learns early. */
    share: 1 / 3,
    early: [300, 900],
    every: 60 as Tick,
    size: 700,
    /** When the trader starts to sell out, after the headline. */
    leaves: 600 as Tick,
  },
  /** What news of one company does to the two largest others in its industry, as a share of its strength. */
  link: 0.2,
  links: 2,
  linkDelay: [60, 180],
  /** What the calendar held marks a company's chart when it moves it by at least so many usual days. */
  noticed: 0.25,
};
