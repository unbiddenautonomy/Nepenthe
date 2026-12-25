import type { Order } from '../book.ts';
import { NEWS } from '../news/settings.ts';
import { stream } from '../random.ts';
import type { Way } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

interface Side { /** The first price it may quote, in ticks. */ from: number; orders: Order[] }

/**
 * Market makers quote both sides all day. They cannot see what a share is worth, so they read the tape: every
 * share bought moves their middle up and every share sold moves it down, by as much as their own quotes hold.
 */
export class Makers {
  /** In paise, as are `half` and the lean. */
  private middle = 0;
  private flow = 0;
  /** How much of a stir there is, from 0 to 1. */
  private alarm = 0;
  private readonly desk: Desk;
  private readonly s: CrowdSettings['makers'];
  /** Shares that a paisa of movement absorbs. */
  private readonly depth: number;
  private readonly half: number;
  /** Ticks between one maker's prices, so that each has ticks of its own. */
  private readonly step: number;
  private readonly salt: number;
  private readonly makers: { owner: number; bids: Side; asks: Side }[];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.makers;
    this.depth = this.s.depth * desk.size / desk.unit;
    this.half = this.s.halfSpread * desk.unit;
    this.step = Math.max(this.s.count, Math.round(this.s.step * desk.unit / desk.book.tick));
    this.salt = stream(desk.seed, 'makers', desk.ticker).bits();
    this.makers = owners.map((owner) => ({ owner, bids: { from: 0, orders: [] }, asks: { from: 0, orders: [] } }));
  }

  /** Someone bought (1) or sold (-1) this many shares at the quotes. */
  heard(way: Way, qty: number): void { this.flow += way * qty; }

  /** Trading starts, at the auction's price. */
  open(): void { this.middle = this.desk.book.last; this.flow = 0; }

  /** News lands. Every quote comes down at once, and goes back wider and smaller until the makers have calmed. */
  startle(stir: number): void { this.alarm = Math.max(this.alarm, stir); this.withdraw(); }

  withdraw(): void {
    for (const m of this.makers) for (const side of [m.bids, m.asks]) {
      for (const o of side.orders) this.desk.book.cancel(o);
      side.orders.length = 0;
    }
  }

  act(): void {
    // A resting order that soaks up trades holds the price where it is, so the makers also drift toward the price they see.
    this.middle += (this.desk.middle() - this.middle) * this.s.heed + this.flow / this.depth;
    this.flow = 0;
    const { desk, s } = this, { tick } = desk.book, half = this.half * (1 + NEWS.makers.widen * this.alarm);
    // Every maker takes down old quotes before any puts up new ones, so they do not trade with each other's stale prices.
    for (const m of this.makers) {
      const centre = this.middle - Math.max(-s.leanLimit, Math.min(s.leanLimit, desk.holding(m.owner) / (s.lean * desk.size))) * desk.unit;
      this.pull(m.bids, 1, Math.floor((centre - half) / tick));
      this.pull(m.asks, -1, Math.ceil((centre + half) / tick));
    }
    for (let i = 0; i < this.makers.length; i++) {
      const m = this.makers[i]!;
      this.post(m.owner, i, m.bids, 1);
      this.post(m.owner, i, m.asks, -1);
    }
    this.alarm = Math.max(0, this.alarm - 1 / NEWS.makers.ease);
  }

  private pull(side: Side, way: Way, from: number): void {
    side.from = from;
    const { orders } = side, { book } = this.desk, worst = from * book.tick;
    let gone = 0;
    while (gone < orders.length && (orders[gone]!.state !== 'resting' || (orders[gone]!.px - worst) * way > 0)) book.cancel(orders[gone++]!);
    if (gone) orders.splice(0, gone);
  }

  /** One quote as near the middle as it may stand, then one in every `step` ticks behind it. Quotes that are still right are left alone. */
  private post(owner: number, index: number, side: Side, way: Way): void {
    const { step } = this, { count, levels } = this.s, { book } = this.desk, { orders } = side, { tick } = book;
    // Never trade to post a quote.
    const across = book.best(way === 1 ? -1 : 1) / tick;
    let at = !across ? side.from : way === 1 ? Math.min(side.from, across - 1) : Math.max(side.from, across + 1), kept = 0;
    for (let i = 0; i < levels; i++) {
      // Each maker has ticks of its own: one in every few at the front, and one in every `step` behind.
      const every = i === 0 ? count : step, off = ((at * way - Math.floor(index * every / count)) % every + every) % every, px = (at - off * way) * tick;
      at = px / tick - way;
      if (px < book.low || px > book.high) break;
      while (kept < orders.length && (orders[kept]!.px - px) * way > 0) book.cancel(orders.splice(kept, 1)[0]!);
      const want = this.size(px / tick, index, every) * (1 - NEWS.makers.thin * this.alarm), order = orders[kept], same = order?.px === px ? order : undefined;
      if (!same || same.qty * 2 < want) {
        if (same) book.cancel(same);
        orders.splice(kept, same ? 1 : 0, book.submit({ owner, way, kind: 'limit', qty: Math.max(1, Math.round(want)), px }));
      }
      kept++;
    }
    while (orders.length > kept) book.cancel(orders.pop()!);
  }

  /** A maker's size at a price that stands for so many ticks. It is always the same for one price, so nothing random is spent on requoting. */
  private size(at: number, index: number, ticks: number): number {
    let h = Math.imul(at ^ this.salt, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    const spread = 0.6 + 0.8 * (((h ^ (h >>> 13)) >>> 0) / 4294967296);
    return spread * this.depth * ticks * this.desk.book.tick / this.s.count;
  }
}
