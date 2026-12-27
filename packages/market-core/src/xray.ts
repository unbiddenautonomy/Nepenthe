import type { DayState } from './day.ts';
import { open } from './internal.ts';
import { exp } from './maths.ts';
import { NEWS } from './news/settings.ts';
import type { HeadlineKind, Market, StorySource } from './public.ts';
import type { Traded } from './trades.ts';
import type { Tick, Ticker, Way } from './units.ts';

/**
 * What was really going on in a market, for whoever may be told. This is an entry of the package by itself: nothing else here
 * leads to it, so a desk that wants the truth has to ask for it by name, and can keep a rule about who does.
 */

/** What kind of trader somebody is. An early one is a regular trader who acts on a line before it prints, and sells out after. */
export const KINDS = ['you', 'maker', 'regular', 'early', 'value', 'trend'] as const;
export type Kind = (typeof KINDS)[number];

/** Whoever took the other side of a fill. */
export interface Met {
  kind: Exclude<Kind, 'you'>;
  /** The line they knew of, when they were early. */
  line?: number;
  /** The visitor arrived and they were waiting, and not the other way round. In an auction nobody arrives. */
  came: boolean;
}

/** A line of the wire, or one that only went round among traders, and what was behind it. */
export interface Told {
  id: number; tick: Tick; ticker: Ticker; kind: HeadlineKind; source: StorySource | 'mill';
  /** Which way it leans, and 0 for a line that leans neither way. */
  way: Way | 0;
  /** The wire never printed it. */
  quiet: boolean;
  /** Lines with one number tell one story. */
  story?: number;
  /** Whether its story is so. A line without a story says nothing that could be. */
  true?: boolean;
  /** What the story does to what a share is worth, as a fraction. Nothing, unless it is true. */
  moves: number;
  /** Somebody traded ahead of it: when they began, and the shares they had by the time it printed. */
  early?: { from: Tick; qty: number };
}

export interface Xray {
  /** What each share is truly worth now, in paise and parts of one, in the order of the market's instruments. */
  worths(): number[];
  /** Who took the other side of each of the visitor's fills, in the order of `view.fills(0)`. */
  met(): Met[];
  /** Every line up to now, the oldest first. */
  lines(): Told[];
  /** Shares that each kind of trader bought from one tick up to another, less those they sold. Together they come to nothing. */
  flow(ticker: Ticker, from: Tick, to: Tick): Record<Kind, number>;
}

/** What one trader does ahead of a line: who they are, and how much of it is still to be sold. */
interface Inside { line: number; owner: number; way: Way; from: Tick; until: Tick; leaves: Tick; held: number }

export function xray(market: Market): Xray {
  const { state } = open(market), { crowd } = state;

  const kindOf = (instrument: number, owner: number): Kind => {
    if (owner === 0) return 'you';
    let place = owner - state.ledger.firstOf(instrument);
    for (const [kind, count] of [['maker', crowd!.makers.count], ['regular', crowd!.noise.count], ['value', crowd!.believers.count]] as const) { if (place < count) return kind; place -= count; }
    return 'trend';
  };
  /** The early traders of one company. They are told apart from the regular ones they are among by when and which way they arrive. */
  const insiders = (instrument: number): Inside[] => state.news.lines.flatMap((l) => (l.ticker !== instrument || !l.early || l.way === 0 ? [] : [{
    line: l.id, owner: state.ledger.firstOf(instrument) + crowd!.makers.count + l.early.who % crowd!.noise.count, way: l.way, from: l.early.from, until: l.tick, leaves: l.early.leaves, held: 0,
  }]));
  /** Goes through a company's trades in order, with the early trader who arrived for each when it was one. What they sell again is known only from what they had, so it always starts before any of them did. */
  const each = (instrument: number, from: Tick, to: Tick, on: (t: Traded, insider: Inside | undefined) => void): Inside[] => {
    const tape = state.tapes[instrument]!, inside = insiders(instrument), { every } = NEWS.leaks;
    for (let i = tape.since(Math.min(from, ...inside.map((x) => x.from))); i < tape.length; i++) {
      const t = tape.at(i), arrived = t.way === 1 ? t.buyer : t.seller;
      if (t.tick >= to) break;
      const x = t.way === 0 ? undefined : inside.find((s) => s.owner === arrived && t.tick >= s.from && (t.tick - s.from) % every === 0 && (t.tick < s.until ? t.way === s.way : t.tick >= s.leaves && t.way === -s.way && s.held > 0));
      if (x) x.held += t.tick < x.until ? t.qty : -Math.min(x.held, t.qty);
      if (t.tick >= from) on(t, x);
    }
    return inside;
  };

  return {
    worths: () => state.crowds.map((c) => c.value.fair),
    met() {
      const queues = new Map<Ticker, Met[]>();
      return state.fills.map(({ ticker }) => {
        let queue = queues.get(ticker);
        if (!queue) {
          const mine: Met[] = queue = [], i = state.indexOf(ticker);
          each(i, 0, Infinity, (t, x) => {
            if (t.buyer !== 0 && t.seller !== 0) return;
            const kind = kindOf(i, t.buyer === 0 ? t.seller : t.buyer) as Met['kind'], came = t.way !== 0 && (t.way === 1) === (t.buyer === 0);
            mine.push(x ? { kind: 'early', line: x.line, came } : { kind, came });
          });
          queues.set(ticker, queue);
        }
        return queue.shift()!;
      });
    },
    lines() {
      const had = new Map<number, number>();
      state.listed.forEach((_, i) => { if (insiders(i).length) for (const x of each(i, 0, state.tick, (t, who) => { if (who && t.tick < who.until) had.set(who.line, (had.get(who.line) ?? 0) + t.qty); })) had.set(x.line, had.get(x.line) ?? 0); });
      return state.news.lines.filter((l) => l.tick < state.tick).map((l): Told => ({
        id: l.id, tick: l.tick, ticker: state.listed[l.ticker]!.id, kind: l.kind, source: l.source, way: l.way, quiet: l.quiet === true, moves: worthOf(state, l),
        ...(l.story ? { story: l.story.id, true: l.story.true } : l.kind === 'rumour' ? { true: false } : {}), ...(l.early && had.get(l.id) ? { early: { from: l.early.from, qty: had.get(l.id)! } } : {}),
      }));
    },
    flow(ticker, from, to) {
      const i = state.indexOf(ticker), out = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
      each(i, from, to, (t, x) => {
        out[x && t.way === 1 ? 'early' : kindOf(i, t.buyer)] += t.qty;
        out[x && t.way === -1 ? 'early' : kindOf(i, t.seller)] -= t.qty;
      });
      return out;
    },
  };
}

const worthOf = (state: DayState, { ticker, story }: DayState['news']['lines'][number]): number => (story?.true ? exp(story.way * story.size * NEWS.move * state.listed[ticker]!.volatility) - 1 : 0);
