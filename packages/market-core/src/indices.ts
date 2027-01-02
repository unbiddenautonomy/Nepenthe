import { MINUTE, minuteOf, MINUTES, type Bar } from './bars.ts';
import type { Day } from './calendar.ts';
import { ln } from './maths.ts';
import type { Trade } from './public.ts';
import { COMPANIES, HOURS, INDICES, type Index } from './rulebook.ts';
import type { Paise, Tick } from './units.ts';
import { GAUGE, SKETCH } from './world/settings.ts';

/**
 * The market in a few numbers: nine indices worked out from the fifty, and a gauge of how much the market is expected to move. None of
 * them trades. A series is a company or one of these, counted on from the fifty.
 */
export const VIX = { id: 'INDIAVIX', name: 'INDIA VIX' } as const;
export const SERIES: readonly { readonly id: string; readonly name: string }[] = [...COMPANIES, ...INDICES, VIX];
/** Places among the series: the first index, and the gauge. */
export const FIRST_INDEX = COMPANIES.length, VIX_AT = SERIES.length - 1;
/** An index is told to a twentieth of a point. */
export const INDEX_TICK: Paise = 5;

/** The same shares of every company each day, so an index passes through its known level as its members pass through theirs. */
export function levelOf({ level, of }: Index, price: (company: number) => Paise): Paise {
  let sum = 0, weights = 0;
  for (const i of of) { const { weight, level: from } = COMPANIES[i]!; sum += weight * price(i) / from; weights += weight; }
  return Math.round(level * sum / weights / INDEX_TICK) * INDEX_TICK;
}

const DAYS = 252, PERCENT = 100;
/** A day's variance, from where the gauge stands. */
const within = (vix: Paise): number => { const share = vix / PERCENT / PERCENT / GAUGE.premium; return share * share / DAYS; };
const gaugeOf = (variance: number): Paise => Math.round(Math.sqrt(variance * DAYS) * GAUGE.premium * PERCENT * PERCENT);
/** Where the gauge stands when nothing has happened for long. */
export const CALM: Paise = gaugeOf(GAUGE.usual * GAUGE.usual);
/**
 * Where the gauge stands, from the close before it, how far the index has come since, as a logarithm, and how much of the day is gone.
 * Every move makes people expect larger ones, a fall much more than a rise, and quiet wears that off. It reads the index alone. Once
 * options trade here, their prices take its place.
 */
export function gauge(was: Paise, moved: number, gone: number): Paise {
  const { heeds, leans, keeps, usual } = GAUGE, before = within(was), fear = moved - leans * Math.sqrt(before), still = leans * leans * before, rest = (1 - keeps - heeds * (1 + leans * leans)) * usual * usual;
  return gaugeOf(Math.max(before / 4, before + heeds * (fear * fear - still) + gone * (rest + (keeps + heeds * leans * leans - 1) * before)));
}
/**
 * The gauge through a minute of the index, or through any other stretch: where it stood at each of the four prices. The night brings some
 * of a day's surprises, and each minute its share of the others.
 */
export function gaugeBar(was: Paise, before: Paise, bar: Bar): Bar {
  const gone = GAUGE.night + (1 - GAUGE.night) * (minuteOf(bar.tick) + 1) / MINUTES, at = (px: Paise): Paise => gauge(was, ln(px / before), gone), open = at(bar.open), close = at(bar.close), ends = [open, close, at(bar.high), at(bar.low)];
  return { ...bar, open, high: Math.max(...ends), low: Math.min(...ends), close, volume: 0 };
}
/** One bar of an index, from its members' over the same time. They do not reach their highest all at once, and the more there are, the less of it is left. */
export function indexBar(index: Index, members: (company: number) => Bar): Bar {
  const { index: { few, many } } = SKETCH, first = members(index.of[0]!), of = (px: (b: Bar) => Paise) => levelOf(index, (c) => px(members(c))), open = of((b) => b.open), close = of((b) => b.close), top = Math.max(open, close), foot = Math.min(open, close);
  const over = of((b) => b.high) - top, under = foot - of((b) => b.low), reach = Math.max(0, (few + (many - few) * index.of.length / COMPANIES.length) * (over + under + top - foot) - (top - foot)), share = over + under > 0 ? over / (over + under) : 0, whole = (px: number) => Math.round(px / INDEX_TICK) * INDEX_TICK;
  return { ...first, open, close, high: Math.max(top, whole(top + reach * share)), low: Math.min(foot, whole(foot - reach * (1 - share))), volume: index.of.reduce((sum, c) => sum + members(c).volume, 0) };
}

/**
 * The minutes of every index through one day. It is told of whole seconds alone, in order, so the same day gives the same bars however it
 * was run.
 */
export class IndexDay {
  /** What each index and the gauge stood at when the day before was over. */
  readonly before: readonly Paise[];
  private readonly mine: Bar[][];
  private readonly stands: Paise[];
  private readonly prices: Paise[];
  private readonly date: Day;
  /** Which indices a company is in. */
  private readonly inside: readonly (readonly number[])[];
  /** Shares that changed hands in each before there was a minute to put them in. */
  private readonly early: number[] = INDICES.map(() => 0);
  private tick: Tick = 0;

  /** `closes` are the fifty's from the day before, and `vix` where the gauge stood then. */
  constructor(date: Day, closes: readonly Paise[], vix: Paise) {
    this.date = date;
    this.prices = [...closes];
    this.stands = INDICES.map((x) => levelOf(x, (c) => closes[c]!));
    this.before = [...this.stands, vix];
    this.mine = INDICES.map(() => []);
    this.inside = COMPANIES.map((_, c) => INDICES.flatMap(({ of }, i) => (of.includes(c) ? [i] : [])));
  }

  /** The minutes so far of an index, or of the gauge after the last of them. */
  bars(i: number): readonly Bar[] { return this.mine[i] ?? this.mine[0]!.map((b) => gaugeBar(this.before[i]!, this.before[0]!, b)); }
  /** Where one stands. */
  last(i: number): Paise { const bar = this.mine[0]!.at(-1); return this.stands[i] ?? (bar ? gaugeBar(this.before[i]!, this.before[0]!, bar).close : this.before[i]!); }

  /** Goes on to a tick, from what each company traded since the last time. */
  run(until: Tick, trades: (company: number, since: Tick) => readonly Trade[]): void {
    const from = this.tick;
    if (until <= from) return;
    this.tick = until;
    /** Each company's trades from here, and how far into them this is. */
    const all = COMPANIES.map((_, c) => trades(c, from)), at = all.map(() => 0), changed = new Map<number, number>();
    for (let t = from; t < until; t++) {
      changed.clear();
      for (let c = 0; c < all.length; c++) for (const mine = all[c]!; at[c]! < mine.length && mine[at[c]!]!.tick <= t; at[c]!++) {
        const { px, qty } = mine[at[c]!]!;
        this.prices[c] = px;
        for (const i of this.inside[c]!) changed.set(i, (changed.get(i) ?? 0) + qty);
      }
      for (const i of changed.keys()) this.stands[i] = levelOf(INDICES[i]!, (c) => this.prices[c]!);
      if (t < HOURS.opens) for (const [i, qty] of changed) this.early[i]! += qty;
      // After the close only the auction changes anything.
      if (t < HOURS.opens || !(changed.size || (t < HOURS.closes && (t - HOURS.opens) % MINUTE === 0))) continue;
      const starts = HOURS.opens + minuteOf(t) * MINUTE;
      for (const [i, bars] of this.mine.entries()) {
        const px = this.stands[i]!, bar = bars[bars.length - 1], volume = changed.get(i) ?? 0;
        if (bar?.tick !== starts) bars.push({ date: this.date, tick: starts, open: px, high: px, low: px, close: px, volume: volume + (bar ? 0 : this.early[i]!) });
        else { bar.high = Math.max(bar.high, px); bar.low = Math.min(bar.low, px); bar.close = px; bar.volume += volume; }
      }
    }
  }
}
