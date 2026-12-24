import type { Cents, Way } from './units.ts';

/**
 * One ticker's order book: price-time priority, four kinds of order, cancel and replace, and a call auction
 * for halts. It has no clock and no randomness: the same orders in the same sequence give the same trades.
 */
export type Kind = 'market' | 'limit' | 'stop' | 'stop-limit';
/** `waiting` is a stop that has not been reached. `held` is a market order collected during a halt. */
export type OrderState = 'resting' | 'waiting' | 'held' | 'filled' | 'cancelled';

export interface Order {
  readonly owner: number;
  readonly way: Way;
  readonly kind: Kind;
  /** Shares still to trade. */
  qty: number;
  filled: number;
  /** The limit. Unused by a market or stop order. */
  px: Cents;
  readonly stopPx: Cents;
  state: OrderState;
  /** Place in time. A replaced order goes to the back unless it only got smaller. */
  seq: number;
}

export interface OrderSpec { owner: number; way: Way; kind: Kind; qty: number; px?: Cents; stopPx?: Cents }

/** `taker` is the order that arrived and `maker` the one that was resting. In an auction, the buyer and the seller. */
export type OnTrade = (px: Cents, qty: number, taker: Order, maker: Order, auction: boolean) => void;

interface Level { px: Cents; qty: number; orders: Order[]; first: number }

export const MAX_PRICE: Cents = 1_000_000;
export const MAX_QTY = 1_000_000;
const whole = (n: number | undefined, max: number): n is number => Number.isInteger(n) && n! >= 1 && n! <= max;

export class Book {
  last: Cents;
  halted = false;
  // Best level at the end, so taking from the top and stepping the top are cheap.
  private readonly bids: Level[] = [];
  private readonly asks: Level[] = [];
  // Next to trigger at the end.
  private readonly buyStops: Order[] = [];
  private readonly sellStops: Order[] = [];
  private readonly held: Order[] = [];
  private readonly triggered: Order[] = [];
  private seq = 0;
  private readonly onTrade: OnTrade;

  constructor(last: Cents, onTrade: OnTrade) {
    this.last = last;
    this.onTrade = onTrade;
  }

  /** The best price on a side, or 0 when it is empty. */
  best(way: Way): Cents {
    const side = way === 1 ? this.bids : this.asks;
    return side.length ? side[side.length - 1]!.px : 0;
  }

  bestQty(way: Way): number {
    const side = way === 1 ? this.bids : this.asks;
    return side.length ? side[side.length - 1]!.qty : 0;
  }

  depth(way: Way, levels: number): { px: Cents; qty: number }[] {
    const side = way === 1 ? this.bids : this.asks, out = [];
    for (let i = side.length - 1; i >= 0 && out.length < levels; i--) out.push({ px: side[i]!.px, qty: side[i]!.qty });
    return out;
  }

  submit(spec: OrderSpec): Order {
    const limited = spec.kind === 'limit' || spec.kind === 'stop-limit', stopped = spec.kind === 'stop' || spec.kind === 'stop-limit';
    if (!whole(spec.qty, MAX_QTY)) throw new RangeError(`An order's size must be a whole number of shares, not ${spec.qty}`);
    if (limited && !whole(spec.px, MAX_PRICE)) throw new RangeError(`A limit must be a whole number of cents, not ${spec.px}`);
    if (stopped && !whole(spec.stopPx, MAX_PRICE)) throw new RangeError(`A stop must be a whole number of cents, not ${spec.stopPx}`);
    const order: Order = {
      owner: spec.owner, way: spec.way, kind: spec.kind, qty: spec.qty, filled: 0,
      px: limited ? spec.px! : 0, stopPx: stopped ? spec.stopPx! : 0, state: 'waiting', seq: this.seq++,
    };
    this.place(order);
    return order;
  }

  /** Takes an order out of the market. False when it has already filled or gone. */
  cancel(order: Order): boolean {
    if (order.state === 'filled' || order.state === 'cancelled') return false;
    this.take(order);
    order.state = 'cancelled';
    return true;
  }

  /** Changes a limit order's size or price. It keeps its place in the queue only when the price stands and the size does not grow. */
  replace(order: Order, qty: number, px: Cents): boolean {
    if (order.state !== 'resting') return false;
    if (!whole(qty, MAX_QTY) || !whole(px, MAX_PRICE)) throw new RangeError(`An order cannot be changed to ${qty} at ${px}`);
    if (px === order.px && qty <= order.qty) {
      this.levelOf(order).qty -= order.qty - qty;
      order.qty = qty;
      return true;
    }
    this.take(order);
    order.qty = qty;
    order.px = px;
    order.seq = this.seq++;
    this.enter(order);
    this.settle();
    return true;
  }

  /** Trading stops. Orders are collected until `reopen`. */
  halt(): void { this.halted = true; }

  /** The price a halted book would reopen at now, and the shares that would trade there. */
  indicative(): { px: Cents; qty: number } {
    const heldBuys = this.heldQty(1), heldSells = this.heldQty(-1);
    // Demand and supply only step at a limit price, so the limits, their neighbours and the last price cover every case.
    const prices = new Set<Cents>([this.last]);
    for (const side of [this.bids, this.asks]) for (const { px } of side) prices.add(px).add(px + 1).add(px - 1);
    let best = { px: this.last, qty: -1 }, bestGap = 0;
    for (const px of prices) {
      if (px < 1) continue;
      let buys = heldBuys, sells = heldSells;
      for (let i = this.bids.length - 1; i >= 0 && this.bids[i]!.px >= px; i--) buys += this.bids[i]!.qty;
      for (let i = this.asks.length - 1; i >= 0 && this.asks[i]!.px <= px; i--) sells += this.asks[i]!.qty;
      const qty = Math.min(buys, sells), gap = Math.abs(buys - sells), away = Math.abs(px - this.last), bestAway = Math.abs(best.px - this.last);
      // Most shares, then least left over, then nearest the last price. Two prices either side of the last never tie: it would beat both.
      if (qty > best.qty || (qty === best.qty && (gap < bestGap || (gap === bestGap && away < bestAway)))) {
        best = { px, qty };
        bestGap = gap;
      }
    }
    return best;
  }

  /** Matches everything collected at one clearing price, and trading goes on from there. */
  reopen(): { px: Cents; qty: number } {
    const cross = this.indicative();
    const heldBuys = this.held.filter((o) => o.way === 1), heldSells = this.held.filter((o) => o.way === -1);
    this.held.length = 0;
    let left = cross.qty, b = 0, s = 0;
    while (left > 0) {
      const buy = heldBuys[b] ?? this.front(this.bids), sell = heldSells[s] ?? this.front(this.asks);
      const qty = Math.min(left, buy.qty, sell.qty);
      this.fill(buy, qty);
      this.fill(sell, qty);
      if (buy === heldBuys[b] && buy.qty === 0) b++;
      if (sell === heldSells[s] && sell.qty === 0) s++;
      left -= qty;
      this.onTrade(cross.px, qty, buy, sell, true);
    }
    for (const o of [...heldBuys, ...heldSells]) if (o.qty > 0) o.state = 'cancelled';
    if (cross.qty > 0) this.last = cross.px;
    this.halted = false;
    this.settle();
    return cross;
  }

  /** Puts a new order where it belongs, then runs any stops its trades reached. */
  private place(order: Order): void {
    if (order.kind === 'stop' || order.kind === 'stop-limit') {
      if (order.way === 1 ? this.last < order.stopPx : this.last > order.stopPx) { this.park(order); return; }
    }
    this.enter(order);
    this.settle();
  }

  private enter(order: Order): void {
    const limited = order.kind === 'limit' || order.kind === 'stop-limit';
    if (this.halted) {
      if (limited) this.rest(order);
      else { order.state = 'held'; this.held.push(order); }
      return;
    }
    const side = order.way === 1 ? this.asks : this.bids;
    while (order.qty > 0 && side.length) {
      const { px } = side[side.length - 1]!;
      if (limited && (order.way === 1 ? px > order.px : px < order.px)) break;
      const maker = this.front(side), qty = Math.min(order.qty, maker.qty);
      this.fill(maker, qty);
      order.qty -= qty;
      order.filled += qty;
      this.last = px;
      if (order.qty === 0) order.state = 'filled';
      this.onTrade(px, qty, order, maker, false);
    }
    if (order.qty === 0) return;
    if (limited) this.rest(order);
    else order.state = 'cancelled';
  }

  /** Runs every stop the last price has reached, the nearest first, until none is left. */
  private settle(): void {
    if (this.halted) return;
    for (;;) {
      while (this.buyStops.length && this.buyStops[this.buyStops.length - 1]!.stopPx <= this.last) this.triggered.push(this.buyStops.pop()!);
      while (this.sellStops.length && this.sellStops[this.sellStops.length - 1]!.stopPx >= this.last) this.triggered.push(this.sellStops.pop()!);
      const next = this.triggered.shift();
      if (!next) return;
      // A stop joins the queue when it triggers, behind orders already in the book.
      next.seq = this.seq++;
      this.enter(next);
    }
  }

  private park(order: Order): void {
    order.state = 'waiting';
    const list = order.way === 1 ? this.buyStops : this.sellStops;
    let i = list.length;
    // Later orders at one stop price sit further from the end, so they trigger after earlier ones.
    while (i > 0 && (order.way === 1 ? list[i - 1]!.stopPx <= order.stopPx : list[i - 1]!.stopPx >= order.stopPx)) i--;
    list.splice(i, 0, order);
  }

  private rest(order: Order): void {
    order.state = 'resting';
    const side = order.way === 1 ? this.bids : this.asks, i = this.find(side, order.way, order.px);
    const level = side[i];
    if (level?.px === order.px) { level.qty += order.qty; level.orders.push(order); }
    else side.splice(i, 0, { px: order.px, qty: order.qty, orders: [order], first: 0 });
  }

  /** Where a price is, or would go, in a side. */
  private find(side: Level[], way: Way, px: Cents): number {
    let lo = 0, hi = side.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1, at = side[mid]!.px;
      if (way === 1 ? at < px : at > px) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  private levelOf(order: Order): Level {
    const side = order.way === 1 ? this.bids : this.asks;
    return side[this.find(side, order.way, order.px)]!;
  }

  /** The order that is next to trade on a side. */
  private front(side: Level[]): Order {
    const level = side[side.length - 1]!;
    while (level.orders[level.first]!.state !== 'resting') level.first++;
    return level.orders[level.first]!;
  }

  private fill(order: Order, qty: number): void {
    order.qty -= qty;
    order.filled += qty;
    if (order.state === 'held') { if (order.qty === 0) order.state = 'filled'; return; }
    const side = order.way === 1 ? this.bids : this.asks, level = side[side.length - 1]!;
    level.qty -= qty;
    if (order.qty === 0) order.state = 'filled';
    if (level.qty === 0) side.pop();
  }

  private take(order: Order): void {
    if (order.state === 'resting') {
      const side = order.way === 1 ? this.bids : this.asks, i = this.find(side, order.way, order.px), level = side[i]!;
      level.qty -= order.qty;
      if (level.qty === 0) side.splice(i, 1);
      else {
        const at = level.orders.indexOf(order, level.first);
        level.orders.splice(at, 1);
      }
    } else {
      const list = order.state === 'held' ? this.held : order.way === 1 ? this.buyStops : this.sellStops;
      list.splice(list.indexOf(order), 1);
    }
  }

  private heldQty(way: Way): number {
    let sum = 0;
    for (const o of this.held) if (o.way === way) sum += o.qty;
    return sum;
  }
}
