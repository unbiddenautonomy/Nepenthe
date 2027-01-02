import type { Paise, Way } from './units.ts';

/**
 * One instrument's order book: price-time priority, four kinds of order, part-hidden orders, cancel and replace, a price
 * band, and call auctions. It has no clock and no randomness: the same orders in the same sequence give the same trades.
 * It holds plain data and no functions, so the whole of it can be copied for a checkpoint.
 */
export type Kind = 'market' | 'limit' | 'stop' | 'stop-limit';
/** `waiting` is a stop that has not been reached. `held` is a market order collected in an auction. */
export type OrderState = 'resting' | 'waiting' | 'held' | 'filled' | 'cancelled';
/** Why an order was cancelled: its owner asked, nobody was left to trade with, it met an order of the same owner, the band left it outside, or the session ended. */
export type Ended = '' | 'asked' | 'unfilled' | 'own order' | 'band' | 'session';

export interface Order {
  readonly owner: number;
  readonly way: Way;
  kind: Kind;
  /** Shares still to trade. */
  qty: number;
  filled: number;
  /** The limit. Unused by a market or stop order. */
  px: Paise;
  stopPx: Paise;
  /** Trades at once what it can, and is cancelled for the rest. */
  readonly now: boolean;
  /** The most it shows in the book at a time, or 0 to show it all. */
  readonly shows: number;
  /** Shares the book shows for it now, while it rests. */
  shown: number;
  state: OrderState;
  ended: Ended;
  /** Place in time. A replaced order goes to the back unless it only got smaller. */
  seq: number;
  /** The larger order its owner is working with it, or 0. The book makes nothing of it. */
  readonly plan: number;
  /** Its number in the record, or 0 when nobody writes it down. */
  entry: number;
}

export interface OrderSpec { owner: number; way: Way; kind: Kind; qty: number; px?: Paise; stopPx?: Paise; now?: boolean; shows?: number; plan?: number }

/** What a book tells of its trades. `taker` is the order that arrived and `maker` the one that was resting. In an auction, the buyer and the seller. */
export interface Tape {
  traded(book: Book, px: Paise, qty: number, taker: Order, maker: Order, auction: boolean): void;
  /** An order came in. Whoever writes it down gives the number it is known by, and hears of that one again when it is changed and when it ends. */
  placed?(book: Book, order: Order): number;
  changed?(book: Book, order: Order): void;
  ended?(book: Book, order: Order): void;
}

/** Why a book will not take an order. */
export type Refusal = 'size' | 'price' | 'tick' | 'band' | 'shown' | 'auction' | 'shut';

/** Every order here shows something, so a level is empty when it shows nothing. */
interface Level { px: Paise; shown: number; orders: Order[]; first: number }
export interface Cross { px: Paise; qty: number; /** Shares left over at that price, more buyers than sellers when above 0. */ left: number }

export const MAX_PRICE: Paise = 100_000_000;
export const MAX_QTY = 10_000_000;
const whole = (n: number | undefined, max: number): n is number => Number.isInteger(n) && n! >= 1 && n! <= max;
const limited = (kind: Kind): boolean => kind === 'limit' || kind === 'stop-limit';
const stopped = (kind: Kind): boolean => kind === 'stop' || kind === 'stop-limit';

export class Book {
  /** Which book this is, for whoever hears its trades. */
  readonly id: number;
  /** The smallest step of a price. */
  readonly tick: Paise;
  last: Paise;
  /** Nothing trades or rests outside these. */
  low: Paise;
  high: Paise;
  phase: 'open' | 'auction' | 'shut' = 'open';
  /** What an auction falls back on when several prices would do. */
  reference: Paise;
  // Best level at the end, so taking from the top and stepping the top are cheap.
  private readonly bids: Level[] = [];
  private readonly asks: Level[] = [];
  // Next to trigger at the end.
  private readonly buyStops: Order[] = [];
  private readonly sellStops: Order[] = [];
  private held: Order[] = [];
  private readonly triggered: Order[] = [];
  private seq = 0;
  private readonly tape: Tape;

  constructor(id: number, last: Paise, tape: Tape, { tick = 1, low = tick, high = MAX_PRICE }: { tick?: Paise; low?: Paise; high?: Paise } = {}) {
    this.id = id;
    this.tick = tick;
    this.last = last;
    this.reference = last;
    this.low = low;
    this.high = high;
    this.tape = tape;
  }

  /** The best price on a side, or 0 when it is empty. */
  best(way: Way): Paise {
    const side = way === 1 ? this.bids : this.asks;
    return side.length ? side[side.length - 1]!.px : 0;
  }

  bestQty(way: Way): number {
    const side = way === 1 ? this.bids : this.asks;
    return side.length ? side[side.length - 1]!.shown : 0;
  }

  /** What a side shows in its best few levels, in shares. */
  weight(way: Way, levels: number): number {
    const side = way === 1 ? this.bids : this.asks;
    let sum = 0;
    for (let i = side.length - 1, last = Math.max(0, side.length - levels); i >= last; i--) sum += side[i]!.shown;
    return sum;
  }

  /** The levels of a side, the best first, with what each shows. */
  depth(way: Way, levels: number): { px: Paise; qty: number; orders: number }[] {
    const side = way === 1 ? this.bids : this.asks, out = [];
    for (let i = side.length - 1; i >= 0 && out.length < levels; i--) {
      const { px, shown, orders, first } = side[i]!;
      out.push({ px, qty: shown, orders: orders.length - first });
    }
    return out;
  }

  /** Why this book would not take an order now, if it would not. */
  refuses({ kind, qty, px, stopPx, now = false, shows = 0 }: Omit<OrderSpec, 'owner' | 'way'>): Refusal | undefined {
    if (this.phase === 'shut') return 'shut';
    if (!whole(qty, MAX_QTY)) return 'size';
    if (shows !== 0 && (!whole(shows, qty) || !limited(kind) || now)) return 'shown';
    if (this.phase === 'auction' && (stopped(kind) || now || shows !== 0)) return 'auction';
    for (const [asked, p] of [[limited(kind), px], [stopped(kind), stopPx]] as const) if (asked) {
      if (!whole(p, MAX_PRICE)) return 'price';
      if (p % this.tick !== 0) return 'tick';
      if (p < this.low || p > this.high) return 'band';
    }
    return undefined;
  }

  submit(spec: OrderSpec): Order {
    const no = this.refuses(spec);
    if (no) throw new RangeError(`The book refuses ${JSON.stringify(spec)}: ${no}`);
    const { owner, way, kind, qty, now = false, shows = 0, plan = 0 } = spec;
    const order: Order = {
      owner, way, kind, qty, filled: 0, px: limited(kind) ? spec.px! : 0, stopPx: stopped(kind) ? spec.stopPx! : 0,
      now, shows, shown: 0, state: 'waiting', ended: '', seq: this.seq++, plan, entry: 0,
    };
    order.entry = this.tape.placed?.(this, order) ?? 0;
    this.place(order);
    return order;
  }

  /** Takes an order out of the market. False when it has already filled or gone. */
  cancel(order: Order, why: Ended = 'asked'): boolean {
    if (order.state === 'filled' || order.state === 'cancelled') return false;
    this.take(order);
    this.end(order, why);
    return true;
  }

  /** Changes an order that rests or waits. A resting one keeps its place in the queue only when its price stands and its size does not grow. */
  replace(order: Order, qty: number, px: Paise = order.px, stopPx: Paise = order.stopPx): boolean {
    if (order.state !== 'resting' && order.state !== 'waiting') return false;
    const { kind, now } = order, no = this.refuses({ kind, qty, px, stopPx, now, shows: Math.min(order.shows, qty) });
    if (no) throw new RangeError(`An order cannot be changed to ${qty} at ${px || stopPx}: ${no}`);
    if (order.state === 'resting' && px === order.px && qty <= order.qty) {
      const shown = Math.min(order.shown, qty);
      this.levelOf(order).shown -= order.shown - shown;
      order.qty = qty;
      order.shown = shown;
      if (order.entry) this.tape.changed?.(this, order);
      return true;
    }
    const resting = order.state === 'resting';
    this.take(order);
    order.qty = qty;
    order.px = px;
    order.stopPx = stopPx;
    order.seq = this.seq++;
    if (order.entry) this.tape.changed?.(this, order);
    if (resting) { this.enter(order); this.settle(); } else this.place(order);
    return true;
  }

  /** Moves the band, whose ends are prices on the tick. Orders it leaves outside are cancelled. */
  setBand(low: Paise, high: Paise): void {
    this.low = low;
    this.high = high;
    this.reference = Math.max(low, Math.min(high, this.reference));
    this.cancelAll((o) => (limited(o.kind) && (o.px < low || o.px > high)) || (o.state === 'waiting' && (o.stopPx < low || o.stopPx > high)), 'band');
  }

  /** Cancels every live order that a rule picks out. */
  cancelAll(which: (o: Order) => boolean, why: Ended): void {
    const live = [this.bids, this.asks].flatMap((side) => side.flatMap((l) => l.orders.slice(l.first)));
    for (const o of [...live, ...this.buyStops, ...this.sellStops, ...this.held]) if (which(o)) this.cancel(o, why);
  }

  /** Trading stops, and nothing new is taken until an auction or `open`. Orders stay where they are. */
  shut(): void { this.phase = 'shut'; }
  open(): void { this.phase = 'open'; }

  /** Orders are collected until `uncross`. Stops and part-hidden orders cannot wait in an auction, and are cancelled. */
  startAuction(reference: Paise, low: Paise = this.low, high: Paise = this.high): void {
    this.phase = 'auction';
    this.reference = Math.round(reference / this.tick) * this.tick;
    this.cancelAll((o) => o.state === 'waiting' || o.shows !== 0, 'session');
    this.setBand(low, high);
  }

  /** The price an auction would trade at now, and how much. */
  indicative(): Cross {
    // Demand and supply only step at a limit, so the limits, their neighbours and the reference cover every case.
    const prices = new Set<Paise>([this.reference]);
    for (const side of [this.bids, this.asks]) for (const { px } of side) prices.add(px).add(px + this.tick).add(px - this.tick);
    const up = [...prices].filter((p) => p >= this.low && p <= this.high).sort((a, b) => a - b), sells: number[] = [];
    let sum = 0, at = this.asks.length - 1;
    for (const h of this.held) if (h.way === -1) sum += h.qty;
    for (const px of up) {
      for (; at >= 0 && this.asks[at]!.px <= px; at--) sum += this.asks[at]!.shown;
      sells.push(sum);
    }
    let best: Cross = { px: this.reference, qty: -1, left: 0 };
    sum = 0;
    at = this.bids.length - 1;
    for (const h of this.held) if (h.way === 1) sum += h.qty;
    for (let i = up.length - 1; i >= 0; i--) {
      const px = up[i]!;
      for (; at >= 0 && this.bids[at]!.px >= px; at--) sum += this.bids[at]!.shown;
      const qty = Math.min(sum, sells[i]!), left = sum - sells[i]!;
      // Most shares, then least left over, then nearest the reference. Two prices either side of it never tie: it would beat both.
      const order = best.qty - qty || Math.abs(left) - Math.abs(best.left) || Math.abs(px - this.reference) - Math.abs(best.px - this.reference);
      if (order < 0) best = { px, qty, left };
    }
    return best;
  }

  /**
   * Trades everything collected at one price: market orders first, then limits by price and time. What is left is
   * carried into trading, market orders as limits at that price, or cancelled.
   */
  uncross(leftovers: 'carry' | 'cancel'): Cross {
    const cross = this.indicative(), buys = this.held.filter((o) => o.way === 1), sells = this.held.filter((o) => o.way === -1);
    this.held = [];
    let left = cross.qty, b = 0, s = 0;
    while (left > 0) {
      const buy = buys[b] ?? this.front(this.bids), sell = sells[s] ?? this.front(this.asks), qty = Math.min(left, buy.qty, sell.qty);
      this.fill(buy, qty);
      this.fill(sell, qty);
      if (buys[b]?.qty === 0) b++;
      if (sells[s]?.qty === 0) s++;
      left -= qty;
      this.tape.traded(this, cross.px, qty, buy, sell, true);
    }
    if (cross.qty > 0) this.last = cross.px;
    this.phase = 'open';
    const over = [...buys, ...sells].filter((o) => o.qty > 0);
    if (leftovers === 'cancel') {
      for (const o of over) this.end(o, 'unfilled');
      this.cancelAll(() => true, 'unfilled');
    } else if (over.length) {
      for (const o of over) { o.kind = 'limit'; o.px = cross.px; this.rest(o); }
      // They keep the time they arrived at.
      const level = this.levelOf(over[0]!);
      level.orders = level.orders.slice(level.first).sort((x, y) => x.seq - y.seq);
      level.first = 0;
    }
    return cross;
  }

  /** Puts a new order where it belongs, then runs any stops its trades reached. */
  private place(order: Order): void {
    if (stopped(order.kind) && (order.way === 1 ? this.last < order.stopPx : this.last > order.stopPx)) { this.park(order); return; }
    this.enter(order);
    this.settle();
  }

  private enter(order: Order): void {
    const has = limited(order.kind), { way } = order;
    if (this.phase === 'auction') { this.collect(order, has); return; }
    // A market order goes no further than the band.
    const side = way === 1 ? this.asks : this.bids, worst = has ? order.px : way === 1 ? this.high : this.low;
    while (order.qty > 0 && side.length) {
      const { px } = side[side.length - 1]!;
      if ((px - worst) * way > 0) break;
      const maker = this.front(side);
      if (maker.owner === order.owner) { this.cancel(maker, 'own order'); continue; }
      const qty = Math.min(order.qty, maker.shown);
      this.fill(maker, qty);
      order.qty -= qty;
      order.filled += qty;
      this.last = px;
      if (order.qty === 0) this.done(order);
      this.tape.traded(this, px, qty, order, maker, false);
    }
    if (order.qty === 0) return;
    if (has && !order.now) this.rest(order);
    else this.end(order, 'unfilled');
  }

  /** In an auction an order waits for the end of it. One that could meet its own owner's is turned away. */
  private collect(order: Order, has: boolean): void {
    const { way, owner } = order, side = way === 1 ? this.asks : this.bids;
    let own = this.held.some((o) => o.owner === owner && o.way !== way);
    for (let i = side.length - 1; i >= 0 && !own && (!has || (side[i]!.px - order.px) * way <= 0); i--)
      own = side[i]!.orders.some((o, at) => at >= side[i]!.first && o.owner === owner);
    if (own) this.end(order, 'own order');
    else if (has) this.rest(order);
    else { order.state = 'held'; this.held.push(order); }
  }

  /** Runs every stop the last price has reached, the nearest first, until none is left. */
  private settle(): void {
    if (this.phase !== 'open') return;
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
    order.shown = order.shows ? Math.min(order.shows, order.qty) : order.qty;
    const side = order.way === 1 ? this.bids : this.asks, i = this.find(side, order.way, order.px), level = side[i];
    if (level?.px === order.px) { level.shown += order.shown; level.orders.push(order); }
    else side.splice(i, 0, { px: order.px, shown: order.shown, orders: [order], first: 0 });
  }

  /** Where a price is, or would go, in a side. */
  private find(side: Level[], way: Way, px: Paise): number {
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
    return level.orders[level.first]!;
  }

  /** Trades part or all of what the front order of a side shows, or of a held order. */
  private fill(order: Order, qty: number): void {
    order.qty -= qty;
    order.filled += qty;
    if (order.state === 'held') { if (order.qty === 0) this.done(order); return; }
    const side = order.way === 1 ? this.bids : this.asks, level = side[side.length - 1]!;
    order.shown -= qty;
    level.shown -= qty;
    if (order.shown > 0) return;
    // Its next part joins the back of the queue.
    level.first++;
    if (order.qty === 0) this.done(order);
    else {
      order.shown = Math.min(order.shows, order.qty);
      order.seq = this.seq++;
      level.shown += order.shown;
      level.orders.push(order);
    }
    if (level.shown === 0) side.pop();
    else if (level.first > 32 && level.first * 2 > level.orders.length) { level.orders.splice(0, level.first); level.first = 0; }
  }

  private take(order: Order): void {
    if (order.state === 'resting') {
      const side = order.way === 1 ? this.bids : this.asks, i = this.find(side, order.way, order.px), level = side[i]!;
      level.shown -= order.shown;
      if (level.shown === 0) side.splice(i, 1);
      else level.orders.splice(level.orders.indexOf(order, level.first), 1);
    } else {
      const list = order.state === 'held' ? this.held : order.way === 1 ? this.buyStops : this.sellStops;
      list.splice(list.indexOf(order), 1);
    }
  }

  private done(order: Order): void {
    order.state = 'filled';
    if (order.entry) this.tape.ended?.(this, order);
  }

  private end(order: Order, why: Ended): void {
    order.state = 'cancelled';
    order.ended = why;
    order.shown = 0;
    if (order.entry) this.tape.ended?.(this, order);
  }
}
