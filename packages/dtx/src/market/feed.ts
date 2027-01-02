import {
  STAGED, Breadth, breadthOf, COMPANIES, COUNTED, CUES, dayNumber, doneIn, FIRST_INDEX, fixturesOn, freezeQty, HALVES, HOURS, INDEX_TICK, IndexDay, INDICES, join, linksOf, middle, MINUTE, MinuteBars, minuteOf, MINUTES, openHistory, resultsOn, SERIES, tradingDay, usualMove, VIX, weekday, type Bar, type History, type Mark, type Market, type Reading,
} from '@nepenthe/market-core';
import { INTERVALS, type About, type Before, type Candle, type Clock, type Crowd, type CrowdMark, type Due, type Headline, type Instrument, type Interval, type Level, type Member, type Paise, type Papers, type Print, type Quote, type Time, type TradedAt, type World } from '../contract/feed.ts';
import { leanOf, wayOf } from '../desk/pressure.ts';
import type { Archive } from './record.ts';
import { timeOf, type DayTime } from './time.ts';
import { sourceOf, wordsOf } from './wire.ts';

/** Sessions of days and of minutes that charts reach back. */
const PAST = { days: 500, minutes: 30 };
/** And the sessions that a pane of all of them looks back on: closes for its comparisons, a month, a year, and those that say what trade is usual. And how many ahead it knows who tells their results. */
const WIDE = { closes: 80, month: 20, year: 250, usual: 30, results: 65 };
/** Sessions of the largest company that say how a day's trade is spread, when no record does. */
const SPREAD = 10;
/** Companies whose past minutes are kept at hand. */
const KEPT = 8;
/** How far ahead the calendar looks, in sessions. */
const AHEAD = 60;
/** Trades in one bar of the interval that counts them. */
const TRADES = 100;
const LENGTHS: Record<Exclude<Interval, '1d' | '1w' | '100t'>, number> = { '1m': 1, '3m': 3, '5m': 5, '10m': 10, '15m': 15, '30m': 30, '1h': 60 };
/** Best prices of each side that count as what a book holds, seconds of trades that count as lately, minutes in a half hour, and earlier sessions that a reading is held against. */
const BEST = 5, LATELY = 300, HALF = 30, EARLIER = 60;
const STANDS: readonly { id: string; name: string }[] = SERIES.slice(FIRST_INDEX);
const GAUGE = 'It is worked out from how the index has been moving. Once options trade here, their prices take its place.';

/** Today's trades of one company, gathered as they come: by the minute, who arrived in each minute, and by the hundred. */
interface Today { bars: MinuteBars; seen: number; at: Map<number, number>; sides: Map<number, { bought: number; sold: number }>; counted: Candle[]; /** Trades in the last of those. */ many: number }

/** What a scene adds to the day: the words of its own lines, and what it puts on the calendar. */
export interface Staged { said?(id: number, first: number): string | undefined; due?(at: DayTime): Due[] }

/** The simulated market, seen through the feed contract. */
export class SimFeed {
  readonly about: About;
  private readonly market: Market;
  private readonly history: History;
  private readonly at: DayTime;
  private readonly today = new Map<string, Today>();
  private readonly minutes = new Map<string, Bar[]>();
  private readonly days = new Map<string, Bar[]>();
  private readonly turn: number;
  /** The indices through today. Only a day with all fifty has them. */
  private readonly indices: IndexDay | undefined;
  private ran = 0;
  /** The shares as one crowd, how far into each one's minutes it has read, and what their books looked like at each look lately. */
  private readonly breadth: Breadth;
  private whole: readonly Reading[] | undefined;
  private readonly read: number[];
  private looks: { minute: number; spread: number; depth: number }[] = [];

  private readonly staged: Staged;
  private readonly seed: string;
  private readonly archive: Archive | undefined;

  /** `staged` is what a scene adds to the day, and `archive` the days before it as they were traded. */
  constructor(market: Market, seed: string, staged: Staged = {}, archive?: Archive) {
    const { view } = market, { date } = view;
    this.market = market;
    this.staged = staged;
    this.seed = seed;
    this.archive = archive;
    this.history = openHistory(seed, date, archive?.record);
    this.at = timeOf(date);
    this.turn = dayNumber(date);
    const shares = view.instruments.map((i): Instrument => {
      const freeze = freezeQty(i.id);
      return { id: i.id, name: i.name, kind: 'share', industry: i.industry, tick: i.tick, lot: 1, previousClose: i.previousClose, weight: COMPANIES.find((c) => c.id === i.id)!.weight, ...(freeze < Infinity ? { freeze } : {}) };
    });
    const closes = new Map(shares.map((s) => [s.id, s.previousClose]));
    // An index needs all of its members, and a day that lists only some companies has none.
    this.indices = COMPANIES.every((c) => closes.has(c.id)) ? new IndexDay(date, COMPANIES.map((c) => closes.get(c.id)!), this.history.day(VIX.id, 1).close) : undefined;
    this.breadth = new Breadth(shares.map((x) => x.previousClose));
    this.read = shares.map(() => 0);
    const indices = this.indices ? STANDS.map(({ id, name }, i): Instrument => ({ id, name, kind: 'index', industry: '', tick: id === VIX.id ? 1 : INDEX_TICK, lot: 1, previousClose: this.indices!.before[i]!, ...(id === VIX.id ? { gauge: GAUGE } : { members: partsOf(INDICES[i]!, (c) => closes.get(c)!) }) })) : [];
    const calendar = [], today = fixturesOn(date), due: Due[] = [...(staged.due?.(timeOf(date)) ?? [])];
    if (today.includes('policy') && !staged.due) due.push({ time: this.at(HOURS.policy), what: 'policy' });
    if (today.includes('budget') && !staged.due) due.push({ time: this.at(HOURS.budget), what: 'budget' });
    if (today.includes('weekly expiry') || today.includes('monthly expiry')) due.push({ time: this.at(HOURS.settlement.from), what: 'settlement' });
    for (let day = date, i = 0; i < AHEAD; i++, day = tradingDay(day, 1)) for (const what of fixturesOn(day)) calendar.push({ date: day, what });
    this.about = {
      id: 'sim', simulated: true, traders: view.traders, calendar, due: due.sort((a, b) => a.time - b.time), instruments: [...indices, ...shares],
      cues: CUES.map(({ id, name, what, rises, unit, digits, own }) => { const { lifts, hurts } = linksOf(id), here = (ids: readonly string[]) => ids.filter((x) => closes.has(x)); return { id, name, what, rises, unit, digits, ...(own ? { own: true } : {}), usual: usualMove(id), lifts: here(lifts), hurts: here(hurts) }; }),
      day: [{ phase: 'pre-open', from: this.at(HOURS.preOpen.opens) }, { phase: 'trading', from: this.at(HOURS.opens) }, { phase: 'closing', from: this.at(HOURS.closes) }, { phase: 'after', from: this.at(HOURS.closing.matches) }],
      can: { depthLevels: Infinity, tradeSide: true, orderImpact: true, clockControl: true, chain: false, news: true, hiddenTruth: true, intervals: INTERVALS },
    };
  }

  clock(speed: number): Clock { const { date, tick, phase, taking } = this.market.view; return { date, time: this.at(tick), phase, taking, speed }; }

  /** What the wire has printed from a tick onwards. */
  news(since: number): Headline[] { return this.market.view.headlines(since).map((h) => ({ id: h.id, time: this.at(h.tick), ...(h.ticker === '*' ? {} : { instrument: h.ticker }), source: sourceOf(h), text: this.staged.said?.(h.id, STAGED) ?? wordsOf(h, this.turn) })); }

  /** The outside causes, no finer than they are shown, so that only a change somebody can see is told. */
  world(): World {
    const { view } = this.market, cues = view.cues().map(({ id, last, open, previousClose }, i) => { const ten = 10 ** CUES[i]!.digits, to = (n: number) => Math.round(n * ten) / ten; return { id, last: to(last), open: to(open), previousClose: to(previousClose) }; });
    return { cues, results: view.results().map(({ ticker, quarter, when, expected, actual }) => ({ instrument: ticker, quarter, when, expected: { ...expected }, ...(actual ? { actual: { ...actual } } : {}) })) };
  }

  /** The last session before this one. */
  yesterday(id: string): Bar | undefined { return this.isShare(id) ? this.kept(this.days, id, () => this.history.days(id, PAST.days)).at(-1) : this.history.day(id, 1); }

  /** What an instrument closed at so many sessions ago. */
  closed(id: string, ago: number): Paise { return this.history.day(id, ago).close; }

  /** Brings the indices up to now. */
  private follow(): void {
    const { view } = this.market, { tick } = view, since = this.ran;
    if (!this.indices || since === tick) return;
    this.ran = tick;
    this.indices.run(tick, (c) => view.trades(COMPANIES[c]!.id, since));
  }

  crowd(): Crowd {
    const { view } = this.market, shares = this.about.instruments.filter((i) => i.kind === 'share'), opens = HOURS.opens, whole = Math.max(0, Math.min(MINUTES, Math.floor((view.tick - opens) / MINUTE))), bars = shares.map((i) => this.live(i.id));
    for (let m = this.breadth.all.length; m < whole; m++) this.breadth.add(bars.map((all, c) => { const bar = all[this.read[c]!]; if (bar?.tick !== opens + m * MINUTE) return undefined; this.read[c]!++; return bar; }));
    // The closing auction belongs to the last minute, and matches after it.
    if (view.tick >= HOURS.closing.ends) this.whole ??= breadthOf(shares.map((i) => i.previousClose), bars);
    const books = this.books(shares, whole), leans = this.leans(shares);
    return { many: shares.length, times: Array.from({ length: whole }, (_, m) => this.at(opens + m * MINUTE)), minutes: [...this.whole ?? this.breadth.all], ...(books ? { books } : {}), leans, before: this.earlier(whole) };
  }
  /** How the books stand against what is usual at this hour, over the looks of the last half hour. */
  private books(shares: readonly Instrument[], minute: number): { spread: number; depth: number } | undefined {
    const { view } = this.market, half = Math.floor(minute / HALF), usual = this.archive?.record.usual;
    if (!usual) return undefined;
    if (view.phase === 'trading' && half < HALVES && this.looks.at(-1)?.minute !== minute) {
      const now = shares.flatMap(({ id }) => { const { bid, ask } = view.quote(id), mine = usual[COMPANIES.findIndex((c) => c.id === id)]![half]!, held = (['bids', 'asks'] as const).reduce((a, side) => a + view.depth(id, side, BEST).reduce((b, l) => b + l.qty, 0), 0); return bid && ask ? [{ spread: (ask - bid) / mine.spread, depth: held / mine.depth }] : []; });
      if (now.length) this.looks = [...this.looks.filter((l) => l.minute > minute - HALF), { minute, spread: middle(now.map((n) => n.spread)), depth: middle(now.map((n) => n.depth)) }];
    }
    const { looks } = this, mean = (of: 'spread' | 'depth') => looks.reduce((a, l) => a + l[of], 0) / looks.length;
    return looks.length ? { spread: mean('spread'), depth: mean('depth') } : undefined;
  }
  /** How much of the main index leans each way. Nobody can follow fifty books at every change, so it reads what waits now and who arrived lately, and not what is being taken back. */
  private leans(shares: readonly Instrument[]): Crowd['leans'] {
    const { view } = this.market, parts = new Map(this.about.instruments.find((i) => i.members)?.members!.map((m) => [m.id, m.part])), whole = shares.reduce((a, i) => a + i.weight!, 0);
    let buying = 0, selling = 0;
    for (const { id, weight } of shares) {
      const part = parts.get(id) ?? weight! / whole;
      let bought = 0, traded = 0;
      for (const { side, qty } of view.trades(id, Math.max(0, view.tick - LATELY))) if (side !== 'cross') { traded += qty; bought += side === 'buy' ? qty : -qty; }
      const way = wayOf((leanOf(view.depth(id, 'bids', BEST), view.depth(id, 'asks', BEST)) + (traded ? bought / traded : 0)) / 2);
      if (way > 0) buying += part; else if (way < 0) selling += part;
    }
    return { buying, selling };
  }
  /** The same minute of earlier days, between the half hours that were kept of each. */
  private earlier(minute: number): CrowdMark[] {
    if (minute < HALF || !this.archive) return [];
    const at = Math.min(MINUTES, minute) / HALF - 1, from = Math.floor(at), to = Math.min(HALVES - 1, from + 1), ends = Math.min(MINUTES / HALF - 1, to), share = ends > from ? (at - from) / (ends - from) : 0;
    return this.archive.record.marks(this.market.view.date, EARLIER).map((day) => { const a = day[from]!, b = day[to]!, part = (of: keyof Mark) => a[of] + (b[of] - a[of]) * share; return { up: part('up'), above: part('above'), apart: part('apart'), together: part('together'), spread: part('spread'), depth: part('depth') }; });
  }

  /** It is the same all day, so each is worked out once. */
  before(): Before[] { return this.about.instruments.map((i) => this.stood(i)); }
  /** Works them out one at a time, so that a market that has no record to read them from goes on meanwhile. */
  standing(): Promise<unknown> | undefined {
    const left = this.about.instruments.filter((i) => !this.wide.has(i.id));
    return left.length ? (async () => { for (const i of left) { this.stood(i); await new Promise((on) => { setTimeout(on); }); } })() : undefined;
  }
  private readonly wide = new Map<string, Before>();
  private stood({ id, kind }: Instrument): Before {
    const had = this.wide.get(id);
    if (had) return had;
    const span = (bars: readonly Bar[]) => ({ high: Math.max(...bars.map((b) => b.high)), low: Math.min(...bars.map((b) => b.low)) }), days = this.history.days(id, WIDE.year), recent = days.slice(-WIDE.usual), volume = recent.reduce((a, b) => a + b.volume, 0) / recent.length;
    const done = this.archive?.record.done[COMPANIES.findIndex((c) => c.id === id)] ?? (this.spread ??= this.spreadOf(this.about.instruments.find((i) => i.kind === 'share')!.id));
    const now = { id, closes: days.slice(-WIDE.closes).map((b) => b.close), month: span(days.slice(-WIDE.month)), year: span(days), usual: kind === 'share' ? [...COUNTED.map((by, i): [Time, number] => [this.at(HOURS.opens + by * MINUTE), done[i]! * volume]), [this.at(HOURS.closing.ends), volume] satisfies [Time, number]] : [] };
    const results = this.telling().get(id), whole = { ...now, ...(results ? { results } : {}) };
    this.wide.set(id, whole);
    return whole;
  }
  /** The next day on which each company tells its results, from this one on. */
  private telling(): ReadonlyMap<string, string> {
    if (!this.tells) { this.tells = new Map(); for (let n = 0, day = this.market.view.date; n < WIDE.results; n++, day = tradingDay(day, 1)) for (const id of resultsOn(this.seed, day)) if (!this.tells.has(id)) this.tells.set(id, day); }
    return this.tells;
  }
  private tells: Map<string, string> | undefined;
  /** How a day's trade is spread in one company, which stands for all of them when no record says it of each. */
  private spread: readonly number[] | undefined;
  private spreadOf(id: string): number[] { const days = new Map<string, Bar[]>(); for (const b of this.history.minutes(id, SPREAD)) { const mine = days.get(b.date); if (mine) mine.push(b); else days.set(b.date, [b]); } return doneIn([...days.values()]); }

  /** The evening papers of the sessions that the record knows, and today's once they are out. */
  papers(sessions: number): Papers[] {
    const { view } = this.market, { date } = view, known = this.archive?.record, past = known ? known.dates.filter((d) => d < date).slice(-sessions).map((d) => known.evening(d)!) : [], today = view.evening();
    return [...past, ...(today ? [today] : [])].slice(-Math.max(0, sessions)).map((e): Papers => ({
      date: e.date, flows: { foreign: { ...e.flows.foreign }, domestic: { ...e.flows.domestic } }, blocks: e.blocks.map(({ ticker, qty, px }) => ({ instrument: ticker, qty, px })), delivered: e.delivered.map(({ ticker, share }) => ({ instrument: ticker, share })), due: resultsOn(this.seed, tradingDay(e.date, 1)),
    }));
  }

  /** Brings the minutes that a question about bars needs, when they are in the record and not here yet. */
  fetch(id: string, interval: Interval, from: Time): Promise<unknown> | undefined {
    if (!this.archive || this.minutes.has(id) || from >= dayStart(this.at(0)) || interval === '1d' || interval === '1w' || interval === '100t') return undefined;
    const series = this.about.instruments.some((i) => i.id === id) ? SERIES.findIndex((c) => c.id === id) : -1;
    return series < 0 ? undefined : this.archive.fetch(series, this.market.view.date, this.back(from));
  }
  /** Sessions before today that a time reaches back over, as far as minutes are kept. */
  private back(from: Time): number { let n = 0; for (let day = tradingDay(this.market.view.date, -1); n < PAST.minutes && dayStart(timeOf(day)(0)) + 86_400 > from; day = tradingDay(day, -1)) n++; return n; }

  private standOf(id: string): number { return STANDS.findIndex((x) => x.id === id); }
  /** What a share last traded at, or where an index stands. */
  last(id: string): Paise { const i = this.standOf(id); if (i < 0) return this.market.view.quote(id).last; this.follow(); return this.indices!.last(i); }

  quote(id: string): Quote {
    const { view } = this.market, index = this.standOf(id);
    if (index >= 0) {
      const bars = this.live(id), { open, high, low, volume } = bars.length ? join(bars) : { open: 0, high: 0, low: 0, volume: 0 }, last = this.last(id);
      return { bid: 0, ask: 0, bidQty: 0, askQty: 0, last, open, high, low, close: view.tick >= HOURS.closing.ends ? last : 0, volume, value: 0, bandLow: 0, bandHigh: 0 };
    }
    const { previousClose: _, auction, ...q } = view.quote(id);
    return { ...q, ...(auction ? { auction: { px: auction.px, qty: auction.qty, left: auction.left } } : {}) };
  }

  depth(id: string, side: 'bids' | 'asks', levels: number): Level[] { return this.isShare(id) ? this.market.view.depth(id, side, levels) : []; }

  /** Every share that waits on each side of the book. */
  all(id: string): { bids: number; asks: number } { const sum = (side: 'bids' | 'asks') => this.depth(id, side, Infinity).reduce((a, l) => a + l.qty, 0); return { bids: sum('bids'), asks: sum('asks') }; }

  /** Today's trades between two times. */
  between(id: string, from: Time, to: Time): Print[] { return this.prints(id, Math.max(0, from - this.at(0))).filter((t) => t.time < to); }

  /** Trades from a tick onwards. */
  prints(id: string, since: number): Print[] { return this.isShare(id) ? this.market.view.trades(id, since).map(({ tick, px, qty, side }) => ({ time: this.at(tick), px, qty, side })) : []; }

  traded(id: string): TradedAt { this.live(id); return { until: this.at(this.market.view.tick), at: [...this.today.get(id)?.at ?? []] }; }

  candles(id: string, interval: Interval, from: Time, to: Time): Candle[] {
    if (!this.isShare(id) && interval === '100t') return [];
    if (interval === '100t') { this.live(id); return this.today.get(id)!.counted.filter((c) => c.time >= from && c.time < to).map((c) => ({ ...c })); }
    // Whoever asks for no more than today is not kept waiting while the past is drawn.
    const today = this.live(id), past = from < dayStart(this.at(0)), long = interval === '1d' || interval === '1w', bars = long
      ? [...this.kept(this.days, id, () => this.history.days(id, PAST.days)), ...(today.length ? [join(today)] : [])]
      : [...(past ? this.minutesFrom(id, from) : []), ...today];
    return grouped(bars, interval).map((g) => this.candle(g, id, long)).filter((c) => c.time >= from && c.time < to);
  }

  /** Minutes of the days before. Whoever asks for a few of them, as a scan of every name does, has them drawn and not kept, so that the charts' own stay. */
  private minutesFrom(id: string, from: Time): Bar[] { const n = this.back(from); return n < PAST.minutes && !this.minutes.has(id) ? this.history.minutes(id, n) : this.kept(this.minutes, id, () => this.history.minutes(id, PAST.minutes)); }

  /** The bar that is forming now, or the day's last one. With a time, it is every bar of today from the one that starts then. */
  forming(id: string, interval: Interval, since?: Time): Candle[] {
    const today = this.live(id);
    if (!today.length || (interval === '100t' && !this.isShare(id))) return [];
    if (interval === '100t') { const { counted } = this.today.get(id)!; return (since === undefined ? counted.slice(-1) : counted.filter((c) => c.time >= since)).map((c) => ({ ...c })); }
    if (interval === '1d') return [this.candle([join(today)], id, true)];
    if (interval === '1w') return [this.candle(grouped([...this.kept(this.days, id, () => this.history.days(id, PAST.days)).slice(-7), join(today)], interval).at(-1)!, id, true)];
    const bars = since === undefined ? today.slice(-LENGTHS[interval]) : today.filter((b) => this.at(b.tick) >= since);
    return grouped(bars, interval).slice(since === undefined ? -1 : 0).map((g) => this.candle(g, id, false));
  }

  private isShare(id: string): boolean {
    const i = this.about.instruments.find((x) => x.id === id);
    if (!i) throw new RangeError(`There is no instrument ${id}`);
    return i.kind === 'share';
  }

  private live(id: string): readonly Bar[] {
    if (!this.isShare(id)) { this.follow(); return this.indices!.bars(this.standOf(id)); }
    const { view } = this.market, mine: Today = this.today.get(id) ?? { bars: new MinuteBars(view.date), seen: 0, at: new Map(), sides: new Map(), counted: [], many: 0 };
    this.today.set(id, mine);
    for (const { tick, px, qty, side } of view.trades(id, mine.seen)) {
      mine.bars.add(tick, px, qty);
      mine.at.set(px, (mine.at.get(px) ?? 0) + qty);
      const starts = mine.bars.bars.at(-1)!.tick, sides = mine.sides.get(starts) ?? { bought: 0, sold: 0 }, bought = side === 'buy' ? qty : 0, sold = side === 'sell' ? qty : 0;
      mine.sides.set(starts, { bought: sides.bought + bought, sold: sides.sold + sold });
      let bar = mine.counted.at(-1);
      if (!bar || mine.many === TRADES) { bar = { time: Math.max(this.at(tick), (bar?.time ?? 0) + 0.001), open: px, high: px, low: px, close: px, volume: 0, bought: 0, sold: 0 }; mine.counted.push(bar); mine.many = 0; }
      Object.assign(bar, { high: Math.max(bar.high, px), low: Math.min(bar.low, px), close: px, volume: bar.volume + qty, bought: bar.bought! + bought, sold: bar.sold! + sold });
      mine.many++;
    }
    mine.seen = view.tick;
    return mine.bars.bars;
  }

  private kept(all: Map<string, Bar[]>, id: string, draw: () => Bar[]): Bar[] {
    const bars = all.get(id) ?? draw();
    all.delete(id);
    all.set(id, bars);
    if (all.size > KEPT) all.delete(all.keys().next().value!);
    return bars;
  }

  /** `whole` is a bar of a day or more, which holds all of today and not only the minute it starts in. */
  private candle(bars: Bar[], id: string, whole: boolean): Candle {
    const { date, tick, open, high, low, close, volume } = join(bars), sides = date === this.market.view.date ? this.today.get(id)?.sides : undefined, end = bars[bars.length - 1]!.tick;
    let bought = 0, sold = 0;
    if (sides) for (const [starts, s] of sides) if (whole || (starts >= tick && starts <= end)) { bought += s.bought; sold += s.sold; }
    return { time: timeOf(date)(tick), open, high, low, close, volume, ...(sides ? { bought, sold } : {}) };
  }
}

const dayStart = (time: Time): Time => time - time % 86_400;
/** What each member makes of an index at some prices. */
function partsOf(index: (typeof INDICES)[number], price: (id: string) => Paise): Member[] {
  const all = index.of.map((c) => { const { id, weight, level } = COMPANIES[c]!; return { id, part: weight * price(id) / level }; }), whole = all.reduce((sum, m) => sum + m.part, 0);
  return all.map(({ id, part }) => ({ id, part: part / whole }));
}

/** Bars that share an interval. Those inside a day are counted from the open, as the exchange's own charts do, and a week starts on Monday. */
function grouped(bars: readonly Bar[], interval: Exclude<Interval, '100t'>): Bar[][] {
  const place = (b: Bar): string | number => (interval === '1d' ? b.date : interval === '1w' ? dayNumber(b.date) - weekday(b.date) : `${b.date} ${Math.floor(minuteOf(b.tick) / LENGTHS[interval])}`), out: Bar[][] = [];
  let last: string | number | undefined;
  for (const b of bars) { const now = place(b); if (now === last) out[out.length - 1]!.push(b); else out.push([b]); last = now; }
  return out;
}
