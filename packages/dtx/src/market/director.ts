import { HOURS, type Market, type Tick } from '@nepenthe/market-core';
import type { Cares, Cause, Paise, Tempo } from '../contract/feed.ts';
import type { SimBroker } from './broker.ts';
import type { SimFeed } from './feed.ts';
import { timeOf, type DayTime } from './time.ts';

/** Market seconds for each real one, at each tempo. */
export const TEMPO: Record<Tempo, number> = { quiet: 120, normal: 30, moment: 3, hold: 1 };
/** How the day is run. Everything is in market seconds unless it says otherwise. `npm run pace` measures what these give over many days. */
export const DIRECTING = {
  /** How long a moment lasts. Thirty real seconds are ninety of these. */
  moment: { headline: 90, level: 40, order: 60, auction: 20, open: 60, halt: 60, fill: 20 } satisfies Record<Exclude<Cause['of'], 'ticket'>, number>,
  /** An auction is slowed this long before it uncrosses. */
  before: 8,
  /** How long a fill holds the clock at one, and the most that one order may hold it for in all. */
  hold: { fill: 4, order: 24 },
  /** An order is near its price within this share of it, and has gone away again at three times as far. */
  near: 0.0008, away: 3,
  /** A price that was crossed is not crossed again for a while. */
  spent: 1800,
  /** Trading stays ordinary for a while after the open and after news, and before the close. */
  after: { open: 900, headline: 420 }, close: 600,
  /** Once it is ordinary it stays so for this long, so that the pace does not flutter. */
  least: 90,
  /** A name stirs when it goes this many times its usual five minutes' distance in five minutes. */
  stirs: 3.2, sample: 60, over: 5, samples: 12,
};

/** One name's price each minute, and how far it usually goes in five. */
interface Walk { px: Paise[]; far: number; many: number }

/**
 * Decides how fast the day runs. It reads the market, the visitor's orders and what they are watching, and turns only the
 * clock, so the tape is the same with it or without it.
 */
export class Director {
  private readonly market: Market;
  private readonly feed: SimFeed;
  private readonly broker: SimBroker;
  private readonly at: DayTime;
  private cares: Cares = { names: [], levels: [] };
  private now: { cause: Cause; until: Tick } | undefined;
  private hold: Tick = 0;
  private ordinary: Tick = 0;
  /** The first tick whose headlines have not been read. */
  private read: Tick;
  private fills = 0;
  private phase;
  /** Which side of each level the price was on, and the tick until which it is spent. */
  private readonly sides = new Map<string, { above: boolean; spent: Tick }>();
  /** Orders that are near their price, and how long each has held the clock. */
  private readonly nearing = new Set<number>();
  private readonly held = new Map<number, number>();
  private readonly walks = new Map<string, Walk>();
  private sampled = -1;
  private writes: { name: string; since: Tick } | undefined;

  constructor(market: Market, feed: SimFeed, broker: SimBroker) {
    this.market = market;
    this.feed = feed;
    this.broker = broker;
    this.at = timeOf(market.view.date);
    this.read = market.view.tick;
    this.phase = market.view.phase;
  }

  care(cares: Cares): void {
    this.cares = cares;
    const { writing } = cares;
    if (writing !== this.writes?.name) this.writes = writing === undefined ? undefined : { name: writing, since: this.market.view.tick };
  }

  /** Ends the moment, for a visitor who has seen enough of it. */
  goOn(): void { this.now = undefined; this.hold = 0; this.ordinary = 0; }

  get cause(): Cause | undefined { const { tick } = this.market.view; return this.now && tick < this.now.until ? this.now.cause : this.inHand() ? { of: 'ticket', time: this.at(this.writes!.since), id: this.writes!.name } : undefined; }

  tempo(): Tempo {
    const { tick, phase } = this.market.view, moment = this.now && tick < this.now.until, writing = this.inHand();
    if (tick < this.hold || (moment && writing)) return 'hold';
    if (moment || writing) return 'moment';
    if (phase !== 'trading') return phase === 'pre-open' && this.market.view.taking !== 'nothing' ? 'normal' : 'quiet';
    return tick < this.ordinary || tick >= HOURS.closes - DIRECTING.close ? 'normal' : 'quiet';
  }

  /** Reads what has happened since it last looked. Says whether something began that is worth slowing for. */
  look(): boolean {
    const { view } = this.market, { tick, phase } = view, was = this.now, { moment, after } = DIRECTING;
    const begin = (of: keyof typeof moment, more: Partial<Cause> = {}, lasts = moment[of]) => { this.now = { cause: { of, time: this.at(tick), ...more }, until: Math.max(tick + lasts, this.now?.until ?? 0) }; }, ordinary = (ticks: Tick) => { this.ordinary = Math.max(this.ordinary, tick + ticks); };
    const { waits, holds, fills, last } = this.broker.standing(), names = new Set([...this.cares.names, ...holds, ...waits.map((w) => w.instrument)]);

    this.stir(names, ordinary);
    if (holds.length) ordinary(DIRECTING.least);
    for (const l of this.levels()) {
      const key = `${l.id} ${l.px}`, px = view.quote(l.id).last, had = this.sides.get(key), above = px === l.px ? had?.above ?? false : px > l.px;
      if (!had) { this.sides.set(key, { above, spent: 0 }); continue; }
      if (above === had.above) continue;
      had.above = above;
      if (tick >= had.spent && phase === 'trading' && (l.only === undefined || l.only === above)) { had.spent = tick + DIRECTING.spent; begin('level', { id: l.id, px: l.px, way: above ? 'up' : 'down' }); }
    }
    for (const w of waits) {
      const far = Math.abs(view.quote(w.instrument).last - w.px) / w.px;
      if (far <= DIRECTING.near) { if (!this.nearing.has(w.id) && phase === 'trading') begin('order', { id: w.instrument, px: w.px }); this.nearing.add(w.id); } else if (far > DIRECTING.near * DIRECTING.away) this.nearing.delete(w.id);
    }
    for (const h of view.headlines(this.read)) if (h.ticker === '*' || names.has(h.ticker)) { begin('headline', h.ticker === '*' ? {} : { id: h.ticker }); ordinary(after.headline); }
    this.read = tick;
    if (tick >= HOURS.preOpen.matches - DIRECTING.before && tick < HOURS.preOpen.matches && was?.cause.of !== 'auction') begin('auction');
    if (tick >= HOURS.closing.matches - DIRECTING.before && tick < HOURS.closing.matches && was?.cause.of !== 'auction') begin('auction');
    if (phase !== this.phase) {
      if (phase === 'trading' && this.phase === 'pre-open') { begin('open'); ordinary(after.open); }
      if (phase === 'halt') begin('halt');
      this.phase = phase;
    }
    if (fills > this.fills && last) {
      const used = this.held.get(last.order) ?? 0, more = Math.min(DIRECTING.hold.fill, DIRECTING.hold.order - used);
      this.held.set(last.order, used + Math.max(0, more));
      if (more > 0) { this.hold = Math.max(this.hold, tick + more); begin('fill', { id: last.instrument, px: last.px }); }
    }
    this.fills = fills;
    return this.now !== was;
  }

  /** The visitor's own lines, and yesterday's high and low of the name in front of them, which count only when it leaves that range. */
  private *levels(): Iterable<{ id: string; px: Paise; only?: boolean }> {
    yield* this.cares.levels;
    const front = this.cares.names[0], before = front && this.feed.yesterday(front);
    if (before) { yield { id: front, px: before.high, only: true }; yield { id: front, px: before.low, only: false }; }
  }

  /** A ticket that nobody could send is no reason to wait. */
  private inHand(): boolean { return this.writes !== undefined && this.market.view.taking !== 'nothing'; }

  /** Keeps each name's price by the minute, and makes the pace ordinary while one goes further than it usually does. */
  private stir(names: ReadonlySet<string>, ordinary: (ticks: Tick) => void): void {
    const { view } = this.market, beat = Math.floor(view.tick / DIRECTING.sample), { over, samples, stirs } = DIRECTING;
    if (beat === this.sampled || view.phase !== 'trading') return;
    this.sampled = beat;
    for (const id of names) {
      const walk = this.walks.get(id) ?? { px: [], far: 0, many: 0 }, { last } = view.quote(id), then = walk.px.at(-over);
      this.walks.set(id, walk);
      if (then) {
        const far = Math.abs(last / then - 1);
        if (walk.many >= samples && far > stirs * walk.far / walk.many) ordinary(over * DIRECTING.sample / 2);
        walk.far += far;
        walk.many++;
      }
      walk.px.push(last);
      if (walk.px.length > over) walk.px.shift();
    }
  }
}
