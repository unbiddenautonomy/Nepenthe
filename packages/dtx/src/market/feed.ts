import {
  STAGED, COMPANIES, CUES, dayNumber, fixturesOn, freezeQty, HOURS, INDICES, join, linksOf, MinuteBars, minuteOf, openHistory, tradingDay, usualMove, weekday, type Bar, type History, type Market,
} from '@nepenthe/market-core';
import { INTERVALS, type About, type Candle, type Clock, type Due, type Headline, type Instrument, type Interval, type Level, type Paise, type Print, type Quote, type Time, type TradedAt, type World } from '../contract/feed.ts';
import { timeOf, type DayTime } from './time.ts';
import { sourceOf, wordsOf } from './wire.ts';

/** Sessions of days and of minutes that charts reach back. */
const PAST = { days: 500, minutes: 30 };
/** Companies whose past minutes are kept at hand. */
const KEPT = 8;
/** How far ahead the calendar looks, in sessions. */
const AHEAD = 60;
/** Trades in one bar of the interval that counts them. */
const TRADES = 100;
const LENGTHS: Record<Exclude<Interval, '1d' | '1w' | '100t'>, number> = { '1m': 1, '3m': 3, '5m': 5, '10m': 10, '15m': 15, '30m': 30, '1h': 60 };
const INDEX_TICK = 5;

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

  private readonly staged: Staged;

  /** `staged` is what a scene adds to the day. */
  constructor(market: Market, seed: string, staged: Staged = {}) {
    const { view } = market, { date } = view;
    this.market = market;
    this.staged = staged;
    this.history = openHistory(seed, date);
    this.at = timeOf(date);
    this.turn = dayNumber(date);
    const shares = view.instruments.map((i): Instrument => {
      const freeze = freezeQty(i.id);
      return { id: i.id, name: i.name, kind: 'share', industry: i.industry, tick: i.tick, lot: 1, previousClose: i.previousClose, weight: COMPANIES.find((c) => c.id === i.id)!.weight, ...(freeze < Infinity ? { freeze } : {}) };
    });
    const closes = new Map(shares.map((s) => [s.id, s.previousClose]));
    // An index needs all of its members, and a day that lists only some companies has none.
    const indices = INDICES.filter((x) => x.of.every((i) => closes.has(COMPANIES[i]!.id))).map((x): Instrument => ({ id: x.id, name: x.name, kind: 'index', industry: '', tick: INDEX_TICK, lot: 1, previousClose: levelOf(x, (id) => closes.get(id)!) }));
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

  /** The last session before this one. An index has none until it has books of figures of its own. */
  yesterday(id: string): Bar | undefined { return this.isShare(id) ? this.kept(this.days, id, () => this.history.days(id, PAST.days)).at(-1) : undefined; }

  /** What a share last traded at, or where an index stands. */
  last(id: string): Paise { const { view } = this.market, index = INDICES.find((x) => x.id === id); return index ? levelOf(index, (c) => view.quote(c).last) : view.quote(id).last; }

  quote(id: string): Quote {
    const { view } = this.market, index = INDICES.find((x) => x.id === id);
    // Until the indices have books of figures of their own, one says only where it stands.
    if (index) return { bid: 0, ask: 0, bidQty: 0, askQty: 0, last: this.last(id), open: 0, high: 0, low: 0, close: 0, volume: 0, value: 0, bandLow: 0, bandHigh: 0 };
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

  traded(id: string): TradedAt { if (this.isShare(id)) this.live(id); return { until: this.at(this.market.view.tick), at: [...this.today.get(id)?.at ?? []] }; }

  candles(id: string, interval: Interval, from: Time, to: Time): Candle[] {
    if (!this.isShare(id)) return [];
    if (interval === '100t') { this.live(id); return this.today.get(id)!.counted.filter((c) => c.time >= from && c.time < to).map((c) => ({ ...c })); }
    // Whoever asks for no more than today is not kept waiting while the past is drawn.
    const today = this.live(id), past = from < dayStart(this.at(0)), long = interval === '1d' || interval === '1w', bars = long
      ? [...this.kept(this.days, id, () => this.history.days(id, PAST.days)), ...(today.length ? [join(today)] : [])]
      : [...(past ? this.kept(this.minutes, id, () => this.history.minutes(id, PAST.minutes)) : []), ...today];
    return grouped(bars, interval).map((g) => this.candle(g, id, long)).filter((c) => c.time >= from && c.time < to);
  }

  /** The bar that is forming now, or the day's last one. With a time, it is every bar of today from the one that starts then. */
  forming(id: string, interval: Interval, since?: Time): Candle[] {
    const today = this.isShare(id) ? this.live(id) : [];
    if (!today.length) return [];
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

  private live(id: string): Bar[] {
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
/** The same shares of every company each day, so an index passes through its known level as its members pass through theirs. */
function levelOf({ level, of }: (typeof INDICES)[number], price: (id: string) => number): number {
  let sum = 0, weights = 0;
  for (const i of of) { const c = COMPANIES[i]!; sum += c.weight * price(c.id) / c.level; weights += c.weight; }
  return Math.round(level * sum / weights / INDEX_TICK) * INDEX_TICK;
}

/** Bars that share an interval. Those inside a day are counted from the open, as the exchange's own charts do, and a week starts on Monday. */
function grouped(bars: readonly Bar[], interval: Exclude<Interval, '100t'>): Bar[][] {
  const place = (b: Bar): string | number => (interval === '1d' ? b.date : interval === '1w' ? dayNumber(b.date) - weekday(b.date) : `${b.date} ${Math.floor(minuteOf(b.tick) / LENGTHS[interval])}`), out: Bar[][] = [];
  let last: string | number | undefined;
  for (const b of bars) { const now = place(b); if (now === last) out[out.length - 1]!.push(b); else out.push([b]); last = now; }
  return out;
}
