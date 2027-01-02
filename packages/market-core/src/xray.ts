import type { DayState } from './day.ts';
import { open } from './internal.ts';
import { exp } from './maths.ts';
import { NEWS } from './news/settings.ts';
import { doneBy } from './crowd/hands.ts';
import { EVERYWHERE, FIRST_PAIR, SPOOFER, WILD } from './ledger.ts';
import type { Kept } from './orders.ts';
import type { HeadlineKind, Market, StorySource } from './public.ts';
import type { Traded } from './trades.ts';
import { COMPANIES, CUES, type CueId } from './rulebook.ts';
import type { Tick, Ticker, Way } from './units.ts';
import { byCause, LOADS, type Moves } from './world/loads.ts';
import { nameOf, type Program } from './world/institutions.ts';
import { INSTITUTIONS, type DayKind, type HouseKind, type Regime } from './world/settings.ts';
import type { WildKind } from './world/wildcards.ts';
import { worldOf } from './world/world.ts';

/**
 * What was really going on in a market, for whoever may be told. This is an entry of the package by itself: nothing else here
 * leads to it, so a desk that wants the truth has to ask for it by name, and can keep a rule about who does.
 */

/**
 * What kind of trader somebody is. An early one is a regular trader who acts on a line before it prints, and sells out after. A `day` trader is out by the close, a `large`
 * one works an order of millions, a `desk` trades against breaks that fail, `pairs` holds two companies against each other, a `spoofer` shows orders it does not
 * mean, and one in `trouble` is whom a rare event of the day happens to.
 */
export const KINDS = ['you', 'maker', 'regular', 'early', 'value', 'trend', 'day', 'large', 'desk', 'pairs', 'spoofer', 'trouble'] as const;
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
  id: number; tick: Tick; /** `*` when it is about every company. */ ticker: Ticker; kind: HeadlineKind; source: StorySource | 'mill';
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

/** The weather a day was drawn in, which nobody is told while they play. */
export interface Weather {
  readonly regime: Regime;
  /** How many sessions it had already held. */
  readonly held: number;
  readonly kind: DayKind;
  /** How rough the day is, against a usual one of 1. */
  readonly storm: number;
  /** The outside cause that set a correction off this morning. */
  readonly shock?: CueId;
  /** Something rare that happened to the session, once it has begun. Nobody in particular when it happened to every company. */
  readonly wild?: { readonly kind: WildKind; readonly tick: Tick; readonly ticker: Ticker | '*'; readonly way: Way };
}
/** A large order of an institution: what it was for, and how far it has come. */
export interface Plan extends Omit<Program, 'who' | 'company'> {
  /** Whose it is. They are kinds, and no real firm is meant. */
  readonly who: { readonly kind: HouseKind; readonly number: number };
  readonly ticker: Ticker;
  /** Shares it has traded so far today, of the `today` it means to. */
  readonly done: number;
}
/** One order of somebody who trades the whole market, or for the day. */
export interface Sent extends Omit<Kept, 'instrument' | 'owner'> { readonly ticker: Ticker; readonly by: Kind }
/** What moved the worth of a share over some time, as logarithms that add up. A cause counts with what it did to the whole market. */
export interface Pulls {
  readonly causes: Readonly<Record<CueId, number>>;
  /** The rest of the market's own move, its industry's, and what only it did. */
  readonly market: number; readonly industry: number; readonly company: number;
  /** Results, and what else the calendar held. Then the stories of the day that were true. */
  readonly fixtures: number; readonly stories: number;
}

export interface Xray {
  weather(): Weather;
  /** What moved a share's worth from the last close to the open, and since. */
  pulls(ticker: Ticker): { readonly night: Pulls; readonly day: Pulls };
  /** What each share is truly worth now, in paise and parts of one, in the order of the market's instruments. */
  worths(): number[];
  /** Who took the other side of each of the visitor's fills, in the order of `view.fills(0)`. */
  met(): Met[];
  /** Every line up to now, the oldest first. */
  lines(): Told[];
  /** The large orders that are worked today, in the order of the market's instruments. */
  plans(): Plan[];
  /** What those who trade the whole market or for the day have sent to the exchange, the oldest first. The makers, the regular traders and those who trade on value or trend are left out, because nobody keeps a list of theirs. */
  orders(): Sent[];
  /** Shares that each kind of trader bought from one tick up to another, less those they sold. Together they come to nothing. */
  flow(ticker: Ticker, from: Tick, to: Tick): Record<Kind, number>;
}

/** What one trader does ahead of a line: who they are, and how much of it is still to be sold. */
interface Inside { line: number; owner: number; way: Way; from: Tick; until: Tick; leaves: Tick; held: number }

export function xray(market: Market): Xray {
  const { state } = open(market), { crowd } = state;

  const kindOf = (instrument: number, owner: number): Kind => {
    if (owner === 0) return 'you';
    if (owner < FIRST_PAIR) return INSTITUTIONS[owner - 1]!.kind === 'trading desk' ? 'desk' : 'large';
    if (owner < EVERYWHERE) return owner < SPOOFER ? 'pairs' : owner === SPOOFER ? 'spoofer' : owner === WILD ? 'trouble' : 'large';
    let place = owner - state.ledger.firstOf(instrument);
    for (const [kind, count] of [['maker', crowd!.makers.count], ['regular', crowd!.noise.count], ['value', crowd!.believers.count], ['trend', crowd!.trend.count]] as const) { if (place < count) return kind; place -= count; }
    return 'day';
  };
  /** The early traders of one company. They are told apart from the regular ones they are among by when and which way they arrive. */
  const insiders = (instrument: number): Inside[] => state.news.lines.flatMap((l) => (l.ticker !== state.namedAt[instrument] || !l.early || l.way === 0 ? [] : [{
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

  const { seed, date } = state.settings, world = worldOf(seed), session = world.session(world.placeOf(date)), { tight } = session;
  const pullsOf = (company: number, own: number, { market, causes, industries }: Omit<Moves, 'own'>, fixtures: number, stories: number): Pulls => {
    const load = LOADS[company]!;
    return { causes: Object.fromEntries(CUES.map((c, k) => [c.id, byCause(load, k, tight) * causes[k]!])) as Record<CueId, number>, market: load.market * market, industry: load.shared * industries[load.industry]!, company: load.own * own, fixtures, stories };
  };

  /** What the day drew from the deck, once it has begun and when it could happen to anybody listed. */
  const rare = (): Pick<Weather, 'wild'> => {
    const { wild } = session, ticker = !wild ? undefined : wild.company < 0 ? '*' : COMPANIES[wild.company]!.id;
    return !wild || ticker === undefined || wild.tick >= state.tick || state.settings.off?.includes('wildcards') || (ticker !== '*' && !state.listed.some((l) => l.id === ticker)) ? {} : { wild: { kind: wild.kind, tick: wild.tick, ticker, way: wild.way } };
  };

  return {
    weather: () => ({ regime: session.regime, held: session.held, kind: session.kind, storm: session.storm, ...(session.shock === undefined ? {} : { shock: CUES[session.shock]!.id }), ...rare() }),
    pulls(ticker) {
      const i = state.indexOf(ticker), company = COMPANIES.findIndex((c) => c.id === ticker), now = state.tides.moves();
      return { night: pullsOf(company, session.night.own[company]!, session.night, session.evening[company]!, 0), day: pullsOf(company, now.own[i]!, now, state.news.moved.fixtures[state.namedAt[i]!]!, state.news.moved.stories[state.namedAt[i]!]!) };
    },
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
        id: l.id, tick: l.tick, ticker: state.named[l.ticker]?.id ?? '*', kind: l.kind, source: l.source, way: l.way, quiet: l.quiet === true, moves: worthOf(state, l),
        ...(l.story ? { story: l.story.id, true: l.story.true } : l.kind === 'rumour' ? { true: false } : {}), ...(l.early && had.get(l.id) ? { early: { from: l.early.from, qty: had.get(l.id)! } } : {}),
      }));
    },
    plans: () => state.crowds.flatMap(({ hands }, i) => hands.works.map((w): Plan => { const { who, company: _, ...rest } = w.program; return { ...rest, who: nameOf(who), ticker: state.listed[i]!.id, done: doneBy(w) }; })),
    orders: () => state.orders.all().flatMap(({ instrument, owner, ...rest }) => { const by = kindOf(instrument, owner); return owner >= EVERYWHERE && by !== 'day' ? [] : [{ ...rest, ticker: state.listed[instrument]!.id, by }]; }),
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

/** What a line does to what its company is worth, as a fraction. A line about every company says what it does to the whole index. */
function worthOf(state: DayState, { ticker, story, event }: DayState['news']['lines'][number]): number {
  if (!story?.true) return 0;
  if (!event) return exp(story.way * story.size * NEWS.move * state.named[ticker]!.volatility) - 1;
  const whole = state.named.reduce((a, l) => a + l.share, 0);
  return event.moves.reduce((a, { company, by, linked }) => { const l = state.named[company]!, worth = exp(by * l.volatility) - 1; return a + (ticker < 0 ? worth * l.share / whole : linked ? 0 : worth); }, 0);
}
