import { minuteOf } from '../bars.ts';
import type { Order } from '../book.ts';
import { NEWS } from '../news/settings.ts';
import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

interface Side {
  /** The first price it may quote, in ticks. */
  from: number;
  orders: Order[];
  /** Where the quotes began, and the band they kept to, when all of them were last put right. Nothing has to be done again until one of these changes or somebody trades with them. */
  right: number; low: number; high: number;
  /** All of its quotes stood, at their whole size, when it was last gone through. Then only the front can need anything. */
  whole: boolean;
}
const side = (): Side => ({ from: 0, orders: [], right: NaN, low: 0, high: 0, whole: false });

/**
 * Market makers quote both sides all day. They cannot see what a share is worth, so they read the tape: every
 * share bought moves their middle up and every share sold moves it down, by as much as their own quotes hold.
 */
export class Makers {
  /** In paise, as are `half` and the lean. */
  private middle = 0;
  private flow = 0;
  /** How far the last rush has pushed the quotes beyond where they will settle, in paise. */
  private push = 0;
  /** What they expect the next tick to bring, from what came lately. */
  private expected = 0;
  /** How much of a stir there is, from 0 to 1. */
  private alarm = 0;
  private readonly desk: Desk;
  private readonly s: CrowdSettings['makers'];
  /** Shares that a paisa of movement absorbs. */
  private readonly depth: number;
  /** How much of that they hold at this hour. */
  private hour = 1;
  private readonly half: number;
  /** Ticks between one maker's prices, so that each has ticks of its own. */
  private readonly step: number;
  private readonly salt: number;
  private readonly makers: { owner: number; bids: Side; asks: Side }[];
  /** What waits further out on each side, nearest first, and how many ticks lie between two of its prices. */
  private readonly below: Order[] = [];
  private readonly above: Order[] = [];
  private readonly stride: number;

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.makers;
    this.depth = this.s.depth * desk.size / desk.unit;
    this.half = this.s.halfSpread * desk.unit;
    this.step = Math.max(this.s.count, Math.round(this.s.step * desk.unit / desk.book.tick));
    this.stride = Math.max(1, Math.round(this.s.deep.step * desk.unit / desk.book.tick));
    this.salt = stream(desk.seed, 'makers', desk.ticker).bits();
    this.makers = owners.map((owner) => ({ owner, bids: side(), asks: side() }));
  }

  /** Someone bought (1) or sold (-1) this many shares from whoever `waited` there. */
  heard(way: Way, qty: number, waited: number): void {
    this.flow += way * qty;
    const maker = this.makers[waited - this.makers[0]!.owner];
    if (maker) (way === 1 ? maker.asks : maker.bids).right = NaN;
  }

  /** Another company has moved, and they bring their prices along by so many paise. */
  follow(by: number): void { this.middle += by; }

  /** Trading starts, at the auction's price. */
  open(): void { this.middle = this.desk.book.last; this.flow = 0; this.expected = 0; this.push = 0; }

  /** News lands. Every quote comes down at once, and goes back wider and smaller until the makers have calmed. */
  startle(stir: number): void { this.alarm = Math.max(this.alarm, stir); this.withdraw(); }

  /** Something keeps them away for now, and their quotes are as thin as after the worst of news. */
  thin(alarm: number): void { if (this.alarm < alarm) { this.alarm = alarm; this.withdraw(); } }

  withdraw(): void {
    for (const m of this.makers) for (const side of [m.bids, m.asks]) {
      for (const o of side.orders) this.desk.book.cancel(o);
      side.orders.length = 0;
      side.right = NaN;
      side.whole = false;
    }
  }

  act(tick: Tick): void {
    const s = this.s, surprise = this.flow - s.expects * this.expected;
    this.expected += (this.flow - this.expected) / s.recalls;
    const limit = s.expectsMost * this.desk.size;
    this.expected = Math.max(-limit, Math.min(limit, this.expected));
    const { desk } = this, { tick: step } = desk.book, minute = minuteOf(tick), most = s.learns * desk.unit, moved = Math.max(-most, Math.min(most, surprise / (this.depth * (this.hour = desk.hours.depth[minute]!))));
    // Their own reading leads, until it stands so far from the book that they must be wrong.
    const apart = this.middle + this.push - desk.middle(), doubt = s.doubts * desk.unit;
    this.middle += (1 - s.springs) * moved - (Math.abs(apart) > doubt ? (apart - Math.sign(apart) * doubt) / 4 : 0);
    this.push += s.springs * moved - this.push / s.settles;
    this.flow = 0;
    const wary = Math.max(1, 1 + s.wary * (desk.hours.moves[minute]! - 1)), half = this.half * wary * (1 + NEWS.makers.widen * this.alarm);
    // Every maker takes down old quotes before any puts up new ones, so they do not trade with each other's stale prices.
    for (const m of this.makers) {
      const centre = this.middle + this.push - Math.max(-s.leanLimit, Math.min(s.leanLimit, desk.holding(m.owner) / (s.lean * desk.size))) * desk.unit;
      this.pull(m.bids, 1, Math.floor((centre - half) / step));
      this.pull(m.asks, -1, Math.ceil((centre + half) / step));
    }
    this.sweep(tick);
    for (let i = 0; i < this.makers.length; i++) {
      const m = this.makers[i]!;
      this.post(m.owner, i, m.bids, 1);
      this.post(m.owner, i, m.asks, -1);
    }
    const centre = (this.middle + this.push) / step;
    this.wait(this.below, 1, centre);
    this.wait(this.above, -1, centre);
    this.alarm = Math.max(0, this.alarm - 1 / NEWS.makers.ease);
  }

  /**
   * Keeps the orders further out where they belong. Their prices stand a stride apart and do not move with the middle, so one goes up or
   * comes down only when the middle has come a whole stride.
   */
  private wait(orders: Order[], way: Way, centre: number): void {
    const { stride, desk: { book, unit } } = this, { from, levels } = this.s.deep, near = (centre * way - from * unit / book.tick) / stride, first = Math.floor(near), far = first - levels + 1;
    // The nearest may stand half a stride closer before it goes, so a price that wavers does not move it to and fro.
    while (orders.length && (orders[0]!.state !== 'resting' || this.placeOf(orders[0]!) > near + 0.5)) book.cancel(orders.shift()!);
    while (orders.length && this.placeOf(orders.at(-1)!) < far) book.cancel(orders.pop()!);
    for (let place = orders.length ? this.placeOf(orders[0]!) + 1 : far; place <= first; place++) { const o = this.leave(way, place); if (o) orders.unshift(o); }
    for (let place = orders.length ? this.placeOf(orders.at(-1)!) - 1 : far - 1; place >= far; place--) { const o = this.leave(way, place); if (!o) break; orders.push(o); }
  }
  /** Which of the prices further out an order stands on, counted so that a nearer one is higher on both sides. */
  private placeOf(order: Order): number { return order.px * order.way / this.desk.book.tick / this.stride; }
  private leave(way: Way, place: number): Order | undefined {
    const { stride, makers, desk: { book } } = this, at = place * way * stride, px = at * book.tick, index = Math.abs(place) % makers.length;
    return px < book.low || px > book.high ? undefined : book.submit({ owner: makers[index]!.owner, way, kind: 'limit', qty: Math.max(1, Math.round(this.s.deep.holds * makers.length * this.size(at, index, stride))), px });
  }

  /** The whole market has moved, and an order that did not move with it is a bargain. One of them takes it, and that tells them nothing new. */
  private sweep(tick: Tick): void {
    const { desk, flow } = this, { book } = desk, centre = this.middle + this.push, off = this.s.takes * desk.unit, { owner } = this.makers[tick % this.makers.length]!, ask = book.best(-1), bid = book.best(1);
    if (ask && ask < centre - off) desk.limit(owner, 1, desk.shares(this.s.takesMost), centre - off, { now: true });
    else if (bid && bid > centre + off) desk.limit(owner, -1, desk.shares(this.s.takesMost), centre + off, { now: true });
    this.flow = flow;
  }

  private pull(side: Side, way: Way, from: number): void {
    side.from = from;
    const { orders } = side, { book } = this.desk, worst = from * book.tick;
    let gone = 0;
    while (gone < orders.length && (orders[gone]!.state !== 'resting' || (orders[gone]!.px - worst) * way > 0)) book.cancel(orders[gone++]!);
    if (gone) { orders.splice(0, gone); side.right = NaN; }
  }

  /** One quote as near the middle as it may stand, then one in every `step` ticks behind it. Quotes that are still right are left alone. */
  private post(owner: number, index: number, side: Side, way: Way): void {
    const { step } = this, { count, levels } = this.s, { book } = this.desk, { orders } = side, { tick } = book;
    // Never trade to post a quote.
    const across = book.best(way === 1 ? -1 : 1) / tick;
    let at = !across ? side.from : way === 1 ? Math.min(side.from, across - 1) : Math.max(side.from, across + 1), kept = 0;
    if (at === side.right && this.alarm === 0 && side.low === book.low && side.high === book.high) return;
    const calm = this.alarm === 0, whole = calm && side.whole && side.low === book.low && side.high === book.high;
    side.right = calm ? at : NaN;
    side.whole = calm;
    side.low = book.low;
    side.high = book.high;
    for (let i = 0; i < levels; i++) {
      // Each maker has ticks of its own: one in every few at the front, and one in every `step` behind.
      const every = i === 0 ? count : step, off = ((at * way - Math.floor(index * every / count)) % every + every) % every, px = (at - off * way) * tick;
      at = px / tick - way;
      if (px < book.low || px > book.high) { side.whole = false; break; }
      while (kept < orders.length && (orders[kept]!.px - px) * way > 0) book.cancel(orders.splice(kept, 1)[0]!);
      const want = this.hour * this.size(px / tick, index, every) * (1 - NEWS.makers.thin * this.alarm), order = orders[kept], same = order?.px === px ? order : undefined;
      // Trades reach the front first, so behind a quote that is right the others are too, as long as none is missing at the end.
      if (whole && i > 0 && same && same.qty * 2 >= want && orders.length === levels) return;
      if (!same || same.qty * 2 < want) {
        if (same) book.cancel(same);
        orders.splice(kept, same ? 1 : 0, book.submit({ owner, way, kind: 'limit', qty: Math.max(1, Math.round(want)), px }));
      }
      kept++;
    }
    while (orders.length > kept) book.cancel(orders.pop()!);
  }

  /** A maker's size at a price that stands for so many ticks, in a usual hour. It is always the same for one price, so nothing random is spent on requoting. */
  private size(at: number, index: number, ticks: number): number {
    let h = Math.imul(at ^ this.salt, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    const spread = 0.6 + 0.8 * (((h ^ (h >>> 13)) >>> 0) / 4294967296);
    return spread * this.depth * ticks * this.desk.book.tick / this.s.count;
  }
}
