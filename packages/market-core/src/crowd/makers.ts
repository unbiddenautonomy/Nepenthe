import type { Order } from '../book.ts';
import { NEWS } from '../news/settings.ts';
import { stream } from '../random.ts';
import { OPEN_PRICE, type Way } from '../units.ts';
import { limit, middle, type Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/**
 * Market makers quote both sides all day. They cannot see what a share is worth, so they read the tape: every
 * share bought moves their middle up and every share sold moves it down, by as much as their own quotes hold.
 */
export class Makers {
  private middle = OPEN_PRICE;
  private flow = 0;
  /** How much of a stir there is, from 0 to 1. */
  private alarm = 0;
  private readonly desk: Desk;
  private readonly s: CrowdSettings['makers'];
  private readonly depth: number;
  private readonly half: number;
  private readonly salt: number;
  private readonly makers: { owner: number; sides: Record<Way, { from: number; orders: Order[] }> }[];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.makers;
    this.depth = this.s.depth / desk.volatility;
    this.half = this.s.halfSpread + this.s.halfSpreadVolatility * desk.volatility;
    this.salt = stream(desk.seed, 'makers', desk.ticker).bits();
    this.makers = owners.map((owner) => ({ owner, sides: { 1: { from: 0, orders: [] }, [-1]: { from: 0, orders: [] } } as Record<Way, { from: number; orders: Order[] }> }));
  }

  /** Someone bought (1) or sold (-1) this many shares at the quotes. */
  heard(way: Way, qty: number): void { this.flow += way * qty; }

  /** News lands. Every quote comes down at once, and goes back wider and smaller until the makers have calmed. */
  startle(stir: number): void {
    this.alarm = Math.max(this.alarm, stir);
    for (const m of this.makers) for (const side of [m.sides[1], m.sides[-1]]) {
      for (const o of side.orders) this.desk.book.cancel(o);
      side.orders.length = 0;
    }
  }

  act(): void {
    // A resting order that soaks up trades holds the price where it is, so the makers also drift toward the price they see.
    this.middle += (middle(this.desk.book) - this.middle) * this.s.heed + this.flow / this.depth;
    this.flow = 0;
    const { lean, leanLimit } = this.s, half = this.half * (1 + NEWS.makers.widen * this.alarm);
    // Every maker takes down old quotes before any puts up new ones, so they do not trade with each other's stale prices.
    for (const m of this.makers) {
      const centre = this.middle - Math.max(-leanLimit, Math.min(leanLimit, this.desk.holding(m.owner) / lean));
      this.pull(m.sides[1], 1, Math.floor(centre - half));
      this.pull(m.sides[-1], -1, Math.ceil(centre + half));
    }
    for (let i = 0; i < this.makers.length; i++) {
      const m = this.makers[i]!;
      this.post(m.owner, i, m.sides[1], 1);
      this.post(m.owner, i, m.sides[-1], -1);
    }
    this.alarm = Math.max(0, this.alarm - 1 / NEWS.makers.ease);
  }

  private pull(side: { from: number; orders: Order[] }, way: Way, from: number): void {
    side.from = from;
    const { orders } = side;
    let gone = 0;
    while (gone < orders.length && (orders[gone]!.state !== 'resting' || (orders[gone]!.px - from) * way > 0)) this.desk.book.cancel(orders[gone++]!);
    if (gone) orders.splice(0, gone);
  }

  private post(owner: number, index: number, side: { from: number; orders: Order[] }, way: Way): void {
    const { step, levels } = this.s, { book } = this.desk, { orders } = side;
    // Never trade to post a quote.
    const across = book.best(way === 1 ? -1 : 1);
    const from = !across ? side.from : way === 1 ? Math.min(side.from, across - 1) : Math.max(side.from, across + 1);
    // Each maker has one price in every `step` cents, and the three start two apart.
    const off = (((from - index * 2) % step) + step) % step;
    let px = way === 1 ? from - off : from + (step - off) % step;
    for (let i = 0; i < levels; i++, px -= way * step) {
      const want = this.size(px, index) * (1 - NEWS.makers.thin * this.alarm), order = orders[i];
      const at = order?.px === px ? order : undefined;
      if (at && at.qty * 2 >= want) continue;
      if (at) book.cancel(at);
      const fresh = limit(this.desk, owner, way, 10 * Math.ceil(want / 10), px);
      if (!fresh) break;
      orders.splice(i, at ? 1 : 0, fresh);
    }
    while (orders.length > levels) book.cancel(orders.pop()!);
  }

  /** A maker's size at a price: always the same for one price, so nothing random is spent on requoting. */
  private size(px: number, index: number): number {
    let h = Math.imul(px ^ this.salt, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    const spread = 0.6 + 0.8 * (((h ^ (h >>> 13)) >>> 0) / 4294967296);
    return Math.max(10, 10 * Math.round(spread * this.depth * this.s.step / this.makers.length / 10));
  }
}
