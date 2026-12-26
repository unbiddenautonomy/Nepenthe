import {
  COMPANIES, dayNumber, fixturesOn, freezeQty, HOURS, INDICES, join, MinuteBars, minuteOf, openHistory, tradingDay, weekday, type Bar, type History, type Market,
} from '@nepenthe/market-core';
import { INTERVALS, type About, type Candle, type Clock, type Instrument, type Interval, type Level, type Print, type Quote, type Time } from '../contract/feed.ts';
import { timeOf, type DayTime } from './time.ts';

/** Sessions of days and of minutes that charts reach back. */
const PAST = { days: 500, minutes: 30 };
/** Companies whose past minutes are kept at hand. */
const KEPT = 8;
/** How far ahead the calendar looks, in sessions. */
const AHEAD = 60;
const LENGTHS: Record<Exclude<Interval, '1d' | '1w'>, number> = { '1m': 1, '3m': 3, '5m': 5, '10m': 10, '15m': 15, '30m': 30, '1h': 60 };
const INDEX_TICK = 5;

/** The simulated market, seen through the feed contract. */
export class SimFeed {
  readonly about: About;
  private readonly market: Market;
  private readonly history: History;
  private readonly at: DayTime;
  private readonly today = new Map<string, { bars: MinuteBars; seen: number }>();
  private readonly minutes = new Map<string, Bar[]>();
  private readonly days = new Map<string, Bar[]>();

  constructor(market: Market, seed: string) {
    const { view } = market, { date } = view;
    this.market = market;
    this.history = openHistory(seed, date);
    this.at = timeOf(date);
    const shares = view.instruments.map((i): Instrument => {
      const freeze = freezeQty(i.id);
      return { id: i.id, name: i.name, kind: 'share', industry: i.industry, tick: i.tick, lot: 1, previousClose: i.previousClose, weight: COMPANIES.find((c) => c.id === i.id)!.weight, ...(freeze < Infinity ? { freeze } : {}) };
    });
    const closes = new Map(shares.map((s) => [s.id, s.previousClose]));
    // An index needs all of its members, and a day that lists only some companies has none.
    const indices = INDICES.filter((x) => x.of.every((i) => closes.has(COMPANIES[i]!.id))).map((x): Instrument => ({ id: x.id, name: x.name, kind: 'index', industry: '', tick: INDEX_TICK, lot: 1, previousClose: levelOf(x, (id) => closes.get(id)!) }));
    const calendar = [];
    for (let day = date, i = 0; i < AHEAD; i++, day = tradingDay(day, 1)) for (const what of fixturesOn(day)) calendar.push({ date: day, what });
    this.about = {
      id: 'sim', simulated: true, calendar, instruments: [...indices, ...shares],
      day: [{ phase: 'pre-open', from: this.at(HOURS.preOpen.opens) }, { phase: 'trading', from: this.at(HOURS.opens) }, { phase: 'closing', from: this.at(HOURS.closes) }, { phase: 'after', from: this.at(HOURS.closing.matches) }],
      can: { depthLevels: Infinity, tradeSide: true, orderImpact: true, clockControl: true, chain: false, news: false, hiddenTruth: true, intervals: INTERVALS },
    };
  }

  clock(speed: number): Clock { const { date, tick, phase, taking } = this.market.view; return { date, time: this.at(tick), phase, taking, speed }; }

  quote(id: string): Quote {
    const { view } = this.market, index = INDICES.find((x) => x.id === id);
    // Until the indices have books of figures of their own, one says only where it stands.
    if (index) return { bid: 0, ask: 0, bidQty: 0, askQty: 0, last: levelOf(index, (c) => view.quote(c).last), open: 0, high: 0, low: 0, close: 0, volume: 0, value: 0, bandLow: 0, bandHigh: 0 };
    const { previousClose: _, auction, ...q } = view.quote(id);
    return { ...q, ...(auction ? { auction: { px: auction.px, qty: auction.qty, left: auction.left } } : {}) };
  }

  depth(id: string, side: 'bids' | 'asks', levels: number): Level[] { return this.isShare(id) ? this.market.view.depth(id, side, levels) : []; }

  /** Every share that waits on each side of the book. */
  all(id: string): { bids: number; asks: number } { const sum = (side: 'bids' | 'asks') => this.depth(id, side, Infinity).reduce((a, l) => a + l.qty, 0); return { bids: sum('bids'), asks: sum('asks') }; }

  /** Trades from a tick onwards. */
  prints(id: string, since: number): Print[] { return this.isShare(id) ? this.market.view.trades(id, since).map(({ tick, px, qty, side }) => ({ time: this.at(tick), px, qty, side })) : []; }

  candles(id: string, interval: Interval, from: Time, to: Time): Candle[] {
    if (!this.isShare(id)) return [];
    // Whoever asks for no more than today is not kept waiting while the past is drawn.
    const today = this.live(id), past = from < dayStart(this.at(0)), bars = interval === '1d' || interval === '1w'
      ? [...this.kept(this.days, id, () => this.history.days(id, PAST.days)), ...(today.length ? [join(today)] : [])]
      : [...(past ? this.kept(this.minutes, id, () => this.history.minutes(id, PAST.minutes)) : []), ...today];
    return grouped(bars, interval).map((g) => this.candle(g)).filter((c) => c.time >= from && c.time < to);
  }

  /** The bar that is forming now, or the day's last one. With a time, it is every bar of today from the one that starts then. */
  forming(id: string, interval: Interval, since?: Time): Candle[] {
    const today = this.isShare(id) ? this.live(id) : [];
    if (!today.length) return [];
    if (interval === '1d') return [this.candle([join(today)])];
    if (interval === '1w') return [this.candle(grouped([...this.kept(this.days, id, () => this.history.days(id, PAST.days)).slice(-7), join(today)], interval).at(-1)!)];
    const bars = since === undefined ? today.slice(-LENGTHS[interval]) : today.filter((b) => this.at(b.tick) >= since);
    return grouped(bars, interval).slice(since === undefined ? -1 : 0).map((g) => this.candle(g));
  }

  private isShare(id: string): boolean {
    const i = this.about.instruments.find((x) => x.id === id);
    if (!i) throw new RangeError(`There is no instrument ${id}`);
    return i.kind === 'share';
  }

  private live(id: string): Bar[] {
    const { view } = this.market, mine = this.today.get(id) ?? { bars: new MinuteBars(view.date), seen: 0 };
    this.today.set(id, mine);
    for (const t of view.trades(id, mine.seen)) mine.bars.add(t.tick, t.px, t.qty);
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

  private candle(bars: Bar[]): Candle {
    const { date, tick, open, high, low, close, volume } = join(bars);
    return { time: timeOf(date)(tick), open, high, low, close, volume };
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
function grouped(bars: readonly Bar[], interval: Interval): Bar[][] {
  const place = (b: Bar): string | number => (interval === '1d' ? b.date : interval === '1w' ? dayNumber(b.date) - weekday(b.date) : `${b.date} ${Math.floor(minuteOf(b.tick) / LENGTHS[interval])}`), out: Bar[][] = [];
  let last: string | number | undefined;
  for (const b of bars) { const now = place(b); if (now === last) out[out.length - 1]!.push(b); else out.push([b]); last = now; }
  return out;
}
