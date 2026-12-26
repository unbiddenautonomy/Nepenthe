import { DISCLOSED_LEAST, HOURS, type Market, type PlacedOrder } from '@nepenthe/market-core';
import type { Account, Ack, Fill, MarginQuote, Order, OrderChange, OrderRequest, OrderState, Position, Product, Refusal, Rule } from '../contract/broker.ts';
import type { Instrument, Paise, Time } from '../contract/feed.ts';
import { chargesOn } from './charges.ts';
import { Holding, marginOf, type Working } from './holding.ts';
import { timeOf, type DayTime } from './time.ts';
import { count, rupees } from './words.ts';

/** One order of the visitor's, and the orders the exchange sees for it: several, when it is larger than the exchange takes at once. */
interface Kept { id: number; tick: number; request: OrderRequest; parts: number[]; filled: number; value: Paise; squareOff: boolean }

const KINDS = { market: 'market', limit: 'limit', stop: 'stop', 'stop limit': 'stop-limit' } as const;
const no = (rule: Rule, says: string): Refusal => ({ rule, says }), stopped = (refusal: Refusal): Ack => ({ ok: false, refusal });
/** Rules an order can break so badly that nothing about it can be worked out. */
const UNPRICED = new Set<Rule>(['instrument', 'size', 'price']);
const LIVE = new Set<PlacedOrder['state']>(['resting', 'waiting', 'held']);

/** What the exchange says when it turns an order away, or ends one that its owner did not. */
const REASONS: Record<Exclude<NonNullable<PlacedOrder['why']>, 'asked'>, Refusal> = {
  size: { rule: 'size', says: 'The exchange does not take an order of that size.' },
  price: { rule: 'price', says: 'The exchange does not take that price.' },
  tick: { rule: 'tick', says: 'The price is between two ticks.' },
  band: { rule: 'band', says: 'The band had moved, and the price was outside it.' },
  shown: { rule: 'shown', says: 'The exchange does not take an order that shows so little.' },
  auction: { rule: 'auction', says: 'An auction takes no stops, no part-hidden orders and none that must trade at once.' },
  shut: { rule: 'session', says: 'The exchange was not taking orders when this one arrived.' },
  closed: { rule: 'session', says: 'The exchange was not taking orders when this one arrived.' },
  'limits only': { rule: 'auction', says: 'The auction had stopped taking market orders.' },
  unfilled: { rule: 'unfilled', says: 'Nobody was left to trade with at that price, and the order could not wait.' },
  'own order': { rule: 'own order', says: 'It met another order of yours, and nobody may trade with themselves.' },
  session: { rule: 'session', says: 'The session ended before it traded.' },
};

/**
 * The paper broker of the simulated market. An order passes its checks, reaches the book on the next tick and moves the price
 * like any other. The account is worked out from its fills and from nothing else, so the same orders give the same account.
 */
export class SimBroker {
  private readonly market: Market;
  private readonly start: Paise;
  private readonly instruments: ReadonlyMap<string, Instrument>;
  private readonly at: DayTime;
  readonly squareOff: Time;
  private readonly orders: Kept[] = [];
  private readonly partOf = new Map<number, Kept>();
  private readonly fills: Fill[] = [];
  private readonly holdings = new Map<string, { instrument: string; product: Product; holding: Holding }>();
  /** The first tick whose fills have not been taken into the account. */
  private seen = 0;
  private latest: ReadonlyMap<number, PlacedOrder> = new Map();
  private knownAt = -1;

  constructor(market: Market, instruments: readonly Instrument[], start: Paise) {
    this.market = market;
    this.start = start;
    this.instruments = new Map(instruments.map((i) => [i.id, i]));
    this.at = timeOf(market.view.date);
    this.squareOff = this.at(HOURS.squareOff.shares);
  }

  place(request: OrderRequest): Ack {
    const refusal = this.refuses([request]);
    return refusal ? stopped(refusal) : { ok: true, id: this.send(request, false) };
  }

  change(id: number, change: OrderChange): Ack {
    const order = this.orders.find((o) => o.id === id), live = order ? this.live(order) : [];
    if (!order || !live.length) return stopped(no('gone', order ? 'That order has already ended.' : `There is no order ${id}.`));
    const { request } = order, next: OrderRequest = { ...request, ...change }, left = next.qty - order.filled;
    if ((change.price !== undefined && request.price === undefined) || (change.trigger !== undefined && request.trigger === undefined)) return stopped(no('price', `A ${request.type} order has no such price to change.`));
    if (next.qty !== request.qty && order.parts.length > 1) return stopped(no('size', 'An order that was cut into parts for the exchange keeps its size. Cancel it and send another.'));
    if (!Number.isInteger(next.qty) || left <= 0) return stopped(no('size', `${count(order.filled)} have already traded, so the order cannot be made that small.`));
    // A stop limit whose trigger has been reached is a limit order like any other.
    const refusal = this.refuses([{ ...next, qty: left, type: request.type === 'stop limit' && this.known().get(live[0]!)?.state === 'resting' ? 'limit' : request.type }], order);
    if (refusal) return stopped(refusal);
    for (const orderId of live) this.market.submit({
      type: 'change', orderId, ...(next.qty === request.qty ? {} : { qty: left }), ...(change.price === undefined ? {} : { px: change.price }), ...(change.trigger === undefined ? {} : { stopPx: change.trigger }),
    });
    order.request = next;
    return { ok: true, id };
  }

  cancel(id: number): Ack {
    const order = this.orders.find((o) => o.id === id), live = order ? this.live(order) : [];
    if (!live.length) return stopped(no('gone', order ? 'That order has already ended.' : `There is no order ${id}.`));
    for (const orderId of live) this.market.submit({ type: 'cancel', orderId });
    return { ok: true, id };
  }

  margin(requests: OrderRequest[]): MarginQuote {
    const refusal = this.refuses(requests), possible = refusal && UNPRICED.has(refusal.rule) ? [] : requests, { used, free } = this.funds();
    const charges = chargesOn(possible.map((r) => ({ product: r.product, side: r.side, value: r.qty * this.judged(r) })));
    return { needs: this.used(possible) - used, free, charges, ...(refusal ? { refusal } : {}) };
  }

  /** Takes in what the market has done. It is asked after every step, and how long the steps are changes nothing. */
  follow(): void {
    const { view } = this.market;
    for (const { orderId, tick, ticker, side, px, qty } of view.fills(this.seen)) {
      const order = this.partOf.get(orderId)!, { product } = order.request;
      order.filled += qty;
      order.value += px * qty;
      this.fills.push({ order: order.id, time: this.at(tick), instrument: ticker, side, product, px, qty });
      this.held(ticker, product).fill(side, px, qty);
    }
    this.seen = view.tick;
  }

  /** The next tick on which the broker acts by itself, once this one is done. */
  acts(): number {
    const { tick } = this.market.view, from = HOURS.squareOff.shares;
    return tick < from ? from : this.intraday().some((h) => h.holding.qty !== 0) || this.orders.some((o) => o.request.product === 'intraday' && this.live(o).length) ? tick + 1 : Infinity;
  }

  /** From the hour the broker sets, working intraday orders are cancelled and positions are closed at whatever the market gives. */
  act(): void {
    const { tick, taking } = this.market.view;
    if (tick < HOURS.squareOff.shares || taking !== 'all') return;
    for (const o of this.orders) if (o.request.product === 'intraday' && !o.squareOff && this.live(o).length) this.cancel(o.id);
    for (const { instrument, holding: { qty } } of this.intraday()) {
      if (qty === 0 || this.orders.some((o) => o.squareOff && o.request.instrument === instrument && this.live(o).length)) continue;
      this.send({ instrument, side: qty > 0 ? 'sell' : 'buy', product: 'intraday', type: 'market', qty: Math.abs(qty), validity: 'day' }, true);
    }
  }

  account(): Account {
    const { view } = this.market, positions: Position[] = [];
    for (const { instrument, product, holding } of this.holdings.values()) {
      const { last } = view.quote(instrument), mine = (o: Kept) => o.request.instrument === instrument && o.request.product === product;
      positions.push({
        instrument, product, qty: holding.qty, average: holding.qty ? holding.cost / Math.abs(holding.qty) : 0, last, realised: holding.realised, open: holding.open(last),
        charges: this.charges(mine).total, margin: marginOf(product, holding, this.working(mine)),
      });
    }
    return { orders: this.orders.map((o) => this.shown(o)), fills: [...this.fills], positions, funds: this.funds() };
  }

  /** The five checks a broker makes before an order leaves. `instead` is an order this one replaces. */
  private refuses(requests: readonly OrderRequest[], instead?: Kept): Refusal | undefined {
    const { view } = this.market;
    for (const r of requests) {
      const i = this.instruments.get(r.instrument), priced = r.type === 'limit' || r.type === 'stop limit', waits = r.type === 'stop' || r.type === 'stop limit';
      if (!i || i.kind !== 'share') return no('instrument', i ? 'An index cannot be bought or sold itself.' : `There is no ${r.instrument}.`);
      // 1. Size and price come in the exchange's steps.
      if (!Number.isInteger(r.qty) || r.qty < 1) return no('size', 'An order is for a whole number of shares, and at least one.');
      if (r.qty % i.lot !== 0) return no('lot', `This trades in lots of ${count(i.lot)}.`);
      for (const [asked, p, what] of [[priced, r.price, 'price'], [waits, r.trigger, 'trigger']] as const) {
        if (!asked) continue;
        if (p === undefined || !Number.isInteger(p) || p < 1) return no('price', `A ${r.type} order needs a ${what}.`);
        if (p % i.tick !== 0) return no('tick', `Its price moves in steps of ${rupees(i.tick)}, and ${rupees(p)} falls between two.`);
      }
      const q = view.quote(r.instrument), up = r.side === 'buy' ? 1 : -1;
      if (waits && (r.trigger! - q.last) * up <= 0) return no('price', `A stop to ${r.side} waits ${up === 1 ? 'above' : 'below'} the last price, which is ${rupees(q.last)}.`);
      if (r.type === 'stop limit' && (r.price! - r.trigger!) * up < 0) return no('price', `Once its trigger is reached, a stop to ${r.side} needs a limit no ${up === 1 ? 'lower' : 'higher'} than ${rupees(r.trigger!)}.`);
      if (r.shows !== undefined && (r.type !== 'limit' || r.validity === 'now' || !Number.isInteger(r.shows) || r.shows > r.qty || r.shows < r.qty * DISCLOSED_LEAST))
        return no('shown', `Only a limit order that waits can hide a part, and it shows at least ${count(Math.ceil(r.qty * DISCLOSED_LEAST))} of ${count(r.qty)}.`);
      // 2. The price is inside the band.
      for (const p of [priced ? r.price! : undefined, waits ? r.trigger! : undefined]) if (p !== undefined && (p < q.bandLow || p > q.bandHigh)) return no('band', `${rupees(p)} is outside today’s band, which runs from ${rupees(q.bandLow)} to ${rupees(q.bandHigh)}.`);
      if (view.taking === 'nothing') return no('session', 'The exchange is not taking orders now.');
      if (view.phase !== 'trading' && (waits || r.validity === 'now' || r.shows !== undefined)) return { ...REASONS.auction };
      if (view.taking === 'limits' && r.type === 'market') return no('auction', 'The auction has stopped taking market orders. A limit still goes in.');
      if (r.product === 'intraday' && view.tick >= HOURS.squareOff.shares) return no('session', 'Intraday orders have ended for today, and what was open has been closed.');
      // 3. An order over the exchange's limit is cut into parts when it is sent, so it is never refused here.
    }
    // 4. There is margin enough, with everything else that is working.
    const { used, free } = this.funds(), needs = this.used(requests, instead) - used;
    if (needs > 0 && needs > free) return no('margin', `This needs ${rupees(needs)} more, and ${rupees(Math.max(0, free))} is free.`);
    // 5. A delivery sale has the shares.
    for (const id of new Set(requests.filter((r) => r.product === 'delivery' && r.side === 'sell').map((r) => r.instrument))) {
      const mine = (o: Kept) => o !== instead && o.request.instrument === id && o.request.product === 'delivery', have = this.holdings.get(`${id} delivery`)?.holding.qty ?? 0;
      const selling = [...this.working(mine), ...requests.filter((r) => r.instrument === id && r.product === 'delivery')].filter((w) => w.side === 'sell').reduce((a, w) => a + w.qty, 0);
      if (selling > have) return no('shares', `Delivery needs the shares. You hold ${count(have)} and would be selling ${count(selling)}.`);
    }
    return undefined;
  }

  /** Sends an order on, in as many parts as the exchange asks for. */
  private send(request: OrderRequest, squareOff: boolean): number {
    const { instrument, side, type, qty, price, trigger, validity, shows } = request, { lot, freeze = Infinity } = this.instruments.get(instrument)!, most = Math.max(lot, Math.floor(freeze / lot) * lot);
    const order: Kept = { id: this.orders.length + 1, tick: this.market.view.tick, request: { ...request }, parts: [], filled: 0, value: 0, squareOff };
    for (let left = qty; left > 0; left -= most) {
      const part = Math.min(left, most);
      const id = this.market.submit({
        type: 'order', ticker: instrument, side, kind: KINDS[type], qty: part, ...(price === undefined ? {} : { px: price }), ...(trigger === undefined ? {} : { stopPx: trigger }),
        ...(validity === 'now' && type !== 'market' ? { now: true } : {}), ...(shows === undefined ? {} : { shows: Math.min(part, shows) }),
      });
      order.parts.push(id);
      this.partOf.set(id, order);
    }
    this.orders.push(order);
    return order.id;
  }

  private held(instrument: string, product: Product): Holding {
    const key = `${instrument} ${product}`, found = this.holdings.get(key) ?? { instrument, product, holding: new Holding() };
    this.holdings.set(key, found);
    return found.holding;
  }
  private intraday() { return [...this.holdings.values()].filter((h) => h.product === 'intraday'); }

  /** The visitor's orders as the exchange last had them. They change only when a tick is done. */
  private known(): ReadonlyMap<number, PlacedOrder> {
    const { view } = this.market;
    if (this.knownAt !== view.tick) { this.latest = new Map(view.orders().map((o) => [o.id, o])); this.knownAt = view.tick; }
    return this.latest;
  }
  /** The parts of an order that can still trade. One the exchange has not heard of yet can. */
  private live(order: Kept): number[] { return order.parts.filter((id) => { const o = this.known().get(id); return !o || LIVE.has(o.state); }); }
  private left(order: Kept): number {
    const parts = order.parts.map((id) => this.known().get(id));
    return parts.includes(undefined) ? order.request.qty - order.filled : parts.reduce((a, p) => a + (LIVE.has(p!.state) ? p!.left : 0), 0);
  }

  /** The price an order is judged by before it trades. */
  private judged({ type, price, trigger, instrument }: OrderRequest): Paise { return (type === 'stop' ? trigger : type === 'market' ? undefined : price) ?? this.market.view.quote(instrument).last; }

  private working(which: (o: Kept) => boolean): Working[] { return this.orders.filter((o) => which(o) && this.left(o) > 0).map((o) => ({ side: o.request.side, qty: this.left(o), px: this.judged(o.request) })); }

  /** Money held back for the whole account, and for some more orders if it is asked. */
  private used(more: readonly OrderRequest[] = [], instead?: Kept): Paise {
    const keys = new Set([...this.holdings.keys(), ...this.orders.map((o) => `${o.request.instrument} ${o.request.product}`), ...more.map((r) => `${r.instrument} ${r.product}`)]);
    return [...keys].reduce((sum, key) => {
      const [instrument, product] = key.split(' ') as [string, Product], mine = (r: OrderRequest) => r.instrument === instrument && r.product === product;
      const working = [...this.working((o) => o !== instead && mine(o.request)), ...more.filter(mine).map((r) => ({ side: r.side, qty: r.qty, px: this.judged(r) }))];
      return sum + marginOf(product, this.holdings.get(key)?.holding ?? { qty: 0, cost: 0 }, working);
    }, 0);
  }

  private charges(which: (o: Kept) => boolean = () => true) { return chargesOn(this.orders.filter((o) => o.filled > 0 && which(o)).map((o) => ({ product: o.request.product, side: o.request.side, value: o.value }))); }

  private funds() {
    const { view } = this.market, used = this.used(), charges = this.charges();
    let realised = 0, open = 0, losing = 0;
    for (const { instrument, product, holding } of this.holdings.values()) {
      const now = holding.open(view.quote(instrument).last);
      realised += holding.realised;
      open += now;
      if (product === 'intraday') losing += now;
    }
    const cash = this.start + realised - charges.total;
    // A loss on margin has to be covered as it grows. A profit is no use until it is taken.
    return { start: this.start, used, free: cash - used + Math.min(0, losing), realised, open, charges, worth: cash + open };
  }

  private shown(o: Kept): Order {
    const parts = o.parts.map((id) => this.known().get(id));
    const has = (s: PlacedOrder['state']) => parts.some((p) => p?.state === s), ended = parts.map((p) => p?.why).find((w) => w !== undefined && w !== 'asked');
    const state: OrderState = parts.includes(undefined) ? 'sent' : has('resting') ? (o.filled ? 'part filled' : 'open') : has('waiting') ? 'waiting' : has('held') ? 'held' : o.filled === o.request.qty ? 'filled' : parts.every((p) => p!.state === 'refused') ? 'refused' : 'cancelled';
    return {
      id: o.id, time: this.at(o.tick), request: { ...o.request }, state, filled: o.filled, left: this.left(o), average: o.filled ? o.value / o.filled : 0,
      ...((state === 'refused' || state === 'cancelled') && ended ? { why: { ...REASONS[ended] } } : {}), ...(o.squareOff ? { squareOff: true as const } : {}),
    };
  }
}
