import { DISCLOSED_LEAST, HOURS, type Market, type PlacedOrder } from '@nepenthe/market-core';
import type { Account, Ack, Book, Carried, Done, Exits, Fill, MarginQuote, Note, Order, OrderChange, OrderRequest, OrderState, Position, Product, Refusal, Rule, Side } from '../contract/broker.ts';
import type { Instrument, Paise, Time } from '../contract/feed.ts';
import { chargesOn, type Moved } from './charges.ts';
import { Holding, marginOf, type Working } from './holding.ts';
import { timeOf, type DayTime } from './time.ts';
import { count, rupees } from './words.ts';

/** One order of the visitor's, and the orders the exchange sees for it: several, when it is larger than the exchange takes at once. */
interface Kept { id: number; tick: number; request: OrderRequest; parts: number[]; filled: number; value: Paise; seen: Paise; squareOff: boolean; exit?: Leg; /** Where its trigger was first put. */ first?: Paise; /** Its exits have been set on the position. */ begun?: true }
type Leg = 'stop' | 'target';
/** What stands over a position: where it is to be left, the best price since, and the orders that wait there. `way` is 1 for a position that was bought. */
interface Guard { way: 1 | -1; exits: Exits; best: Paise; legs: Partial<Record<Leg, Kept>> }

const KINDS = { market: 'market', limit: 'limit', stop: 'stop', 'stop limit': 'stop-limit' } as const;
const no = (rule: Rule, says: string): Refusal => ({ rule, says }), stopped = (refusal: Refusal): { ok: false; refusal: Refusal } => ({ ok: false, refusal }), wayOf = (side: Side): 1 | -1 => (side === 'buy' ? 1 : -1);
const LEGS = ['stop', 'target'] as const;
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
  /** What the account was worth when the exchange last closed. */
  readonly start: Paise;
  /** Its money and what its shares were bought for, which everything since is counted from. */
  private readonly base: Paise;
  private readonly carried: readonly Carried[];
  private readonly instruments: ReadonlyMap<string, Instrument>;
  private readonly at: DayTime;
  readonly squareOff: Time;
  private readonly orders: Kept[] = [];
  private readonly partOf = new Map<number, Kept>();
  private readonly fills: Fill[] = [];
  private readonly holdings = new Map<string, { instrument: string; product: Product; holding: Holding }>();
  private readonly guards = new Map<string, Guard>();
  private readonly moved: (Moved & { instrument: string })[] = [];
  /** The first tick whose fills have not been taken into the account. */
  private seen = 0;
  private latest: ReadonlyMap<number, PlacedOrder> = new Map();
  private knownAt = -1;

  /** An account begins with money, or goes on from a book with the shares it holds. */
  constructor(market: Market, instruments: readonly Instrument[], from: Paise | Book) {
    const { cash, holds } = typeof from === 'number' ? { cash: from, holds: [] } : from;
    this.market = market;
    this.instruments = new Map(instruments.map((i) => [i.id, i]));
    this.carried = holds.map(({ instrument, qty }) => ({ instrument, qty, px: this.instruments.get(instrument)!.previousClose }));
    this.start = this.carried.reduce((sum, { qty, px }) => sum + qty * px, cash);
    this.base = holds.reduce((sum, { cost }) => sum + cost, cash);
    for (const { instrument, qty, cost, exits } of holds) {
      this.held(instrument, 'delivery').add(qty, cost);
      // What stood over them is set again, and goes to the exchange once it trades.
      if (exits && Object.keys(exits).length) this.guard(`${instrument} delivery`, 1, { ...exits }, this.instruments.get(instrument)!.previousClose);
    }
    this.at = timeOf(market.view.date);
    this.squareOff = this.at(HOURS.squareOff.shares);
  }

  place(request: OrderRequest): Ack {
    const refusal = this.refuses([request]);
    if (refusal) return stopped(refusal);
    this.standAside(request);
    return { ok: true, id: this.send(request).id };
  }

  change(id: number, change: OrderChange): Ack {
    const order = this.orders.find((o) => o.id === id), live = order ? this.live(order) : [];
    if (!order || !live.length) return stopped(no('gone', order ? 'That order has already ended.' : `There is no order ${id}.`));
    const { request } = order, next: OrderRequest = { ...request, ...change }, left = next.qty - order.filled;
    if ((change.price !== undefined && request.price === undefined) || (change.trigger !== undefined && request.trigger === undefined)) return stopped(no('price', `A ${request.type} order has no such price to change.`));
    if (order.exit && next.qty !== request.qty) return stopped(no('exit', 'A stop or a target stands for all of its position, and follows its size.'));
    if (next.qty !== request.qty && order.parts.length > 1) return stopped(no('size', 'An order that was cut into parts for the exchange keeps its size. Cancel it and send another.'));
    if (!Number.isInteger(next.qty) || left <= 0) return stopped(no('size', `${count(order.filled)} have already traded, so the order cannot be made that small.`));
    // A stop limit whose trigger has been reached is a limit order like any other.
    const refusal = this.refuses([{ ...next, qty: left, type: request.type === 'stop limit' && this.known().get(live[0]!)?.state === 'resting' ? 'limit' : request.type }], order);
    if (refusal) return stopped(refusal);
    for (const orderId of live) this.market.submit({
      type: 'change', orderId, ...(next.qty === request.qty ? {} : { qty: left }), ...(change.price === undefined ? {} : { px: change.price }), ...(change.trigger === undefined ? {} : { stopPx: change.trigger }),
    });
    order.request = next;
    const guard = order.exit && this.guardOf(order);
    if (guard && order.exit) {
      const to = (order.exit === 'stop' ? next.trigger : next.price)!;
      guard.exits = { ...guard.exits, [order.exit]: to };
      // A stop that follows the price goes on from where it was put.
      if (order.exit === 'stop' && guard.exits.trail) guard.best = to + guard.way * guard.exits.trail;
    }
    return { ok: true, id };
  }

  cancel(id: number): Ack {
    const order = this.orders.find((o) => o.id === id), live = order ? this.live(order) : [], guard = order?.exit && this.guardOf(order);
    if (guard && order?.exit) this.drop(guard, order.exit);
    if (!live.length) return stopped(no('gone', order ? 'That order has already ended.' : `There is no order ${id}.`));
    for (const orderId of live) this.market.submit({ type: 'cancel', orderId });
    return { ok: true, id };
  }

  margin(requests: OrderRequest[]): MarginQuote {
    const refusal = this.refuses(requests), possible = refusal && UNPRICED.has(refusal.rule) ? [] : requests, { used, free } = this.funds();
    const charges = chargesOn(possible.map((r) => ({ product: r.product, side: r.side, value: r.qty * this.judged(r) })));
    return { needs: this.used(possible) - used, free, charges, ...(refusal ? { refusal } : {}) };
  }

  protect(instrument: string, product: Product, exits: Exits): Done {
    const key = `${instrument} ${product}`, qty = this.holdings.get(key)?.holding.qty ?? 0;
    if (!qty) return stopped(no('position', 'Nothing is held there to protect.'));
    if (this.market.view.phase !== 'trading') return stopped(no('session', 'The exchange is not taking stops now.'));
    const way = qty > 0 ? 1 : -1, { last } = this.market.view.quote(instrument), refusal = this.badExits(instrument, way, last, exits);
    if (refusal) return stopped(refusal);
    this.guard(key, way, { ...exits }, last);
    this.tend();
    return { ok: true };
  }

  convert(instrument: string, from: Product, qty: number): Done {
    const to: Product = from === 'intraday' ? 'delivery' : 'intraday', key = `${instrument} ${from}`, held = this.holdings.get(key)?.holding, { lot = 1 } = this.instruments.get(instrument) ?? {};
    if (!held || held.qty <= 0) return stopped(no('position', held && held.qty < 0 ? 'Shares sold short cannot be delivered. Buy them back first.' : 'Nothing is held there to convert.'));
    if (!Number.isInteger(qty) || qty < 1 || qty > held.qty || qty % lot) return stopped(no('size', `You hold ${count(held.qty)}.`));
    const there = this.held(instrument, to);
    if (there.qty < 0) return stopped(no('position', 'You are short of the same shares there. Close that first.'));
    if (to === 'intraday' && this.market.view.tick >= HOURS.squareOff.shares) return stopped(no('session', 'Intraday has ended for today.'));
    // It is tried first on copies, so that nothing moves when there is not enough money for it.
    const was = this.funds(), before = [held.qty, held.cost, there.qty, there.cost] as const, cost = held.take(qty);
    there.add(qty, cost);
    const more = this.used() - was.used;
    if (more > 0 && more > was.free) { [held.qty, held.cost, there.qty, there.cost] = before; return stopped(no('margin', `Delivery is paid in full. This needs ${rupees(more)} more, and ${rupees(Math.max(0, was.free))} is free.`)); }
    this.moved.push({ instrument, from, to, value: cost });
    // What stood over the shares goes with the last of them.
    const guard = this.guards.get(key);
    if (guard && held.qty === 0) { this.release(key, guard); if (!this.guards.has(`${instrument} ${to}`)) this.guard(`${instrument} ${to}`, 1, guard.exits, guard.best); }
    return { ok: true };
  }

  note(): Note {
    const done = this.orders.filter((o) => o.filled > 0), charges = this.charges(), sum = (side: Side) => done.filter((o) => o.request.side === side).reduce((a, o) => a + o.value, 0), bought = sum('buy'), sold = sum('sell');
    const lines = done.map((o) => ({ order: o.id, time: this.at(o.tick), instrument: o.request.instrument, side: o.request.side, product: o.request.product, qty: o.filled, average: o.value / o.filled, value: o.value, brokerage: chargesOn([{ product: o.request.product, side: o.request.side, value: o.value }]).brokerage }));
    // Each was rounded by itself, so the last one takes what is left over.
    const paid = lines.findLast((l) => l.brokerage > 0);
    if (paid) paid.brokerage += charges.brokerage - lines.reduce((a, l) => a + l.brokerage, 0);
    return { lines, bought, sold, charges, net: sold - bought - charges.total };
  }

  /** Takes in what the market has done. It is asked after every step, and how long the steps are changes nothing. */
  follow(): void {
    const { view } = this.market;
    for (const { orderId, tick, ticker, side, px, qty } of view.fills(this.seen)) {
      const order = this.partOf.get(orderId)!, { product } = order.request;
      order.filled += qty;
      order.value += px * qty;
      this.fills.push({ order: order.id, time: this.at(tick), instrument: ticker, side, product, px, qty });
      const holding = this.held(ticker, product), way = wayOf(side), { exits } = order.request;
      holding.fill(side, px, qty);
      // An order that opens or adds to a position sets its exits as it begins to fill.
      if (exits && !order.begun && holding.qty * way > 0) { order.begun = true; const key = `${ticker} ${product}`, had = this.guards.get(key); this.guard(key, way, { ...(had?.way === way ? had.exits : {}), ...exits }, px); }
    }
    this.seen = view.tick;
  }

  /** What of the visitor's is still going on: orders that wait at a price, names they hold, and the latest fill. */
  standing(): { waits: { id: number; instrument: string; px: Paise }[]; holds: string[]; fills: number; last: Fill | undefined } {
    const waits = this.orders.flatMap((o) => { const live = this.live(o), px = o.request.trigger !== undefined && this.known().get(live[0] ?? 0)?.state !== 'resting' ? o.request.trigger : o.request.price; return live.length && px !== undefined ? [{ id: o.id, instrument: o.request.instrument, px }] : []; });
    return { waits, holds: [...new Set([...this.holdings.values()].filter((h) => h.holding.qty !== 0).map((h) => h.instrument))], fills: this.fills.length, last: this.fills.at(-1) };
  }

  /** The next tick on which the broker acts by itself, once this one is done. */
  acts(): number {
    const { tick } = this.market.view, from = HOURS.squareOff.shares;
    // While something stands over a position, or is about to, every tick is looked at.
    if (this.guards.size || this.orders.some((o) => o.request.exits && !o.begun && this.live(o).length)) return tick + 1;
    return tick < from ? from : this.intraday().some((h) => h.holding.qty !== 0) || this.orders.some((o) => o.request.product === 'intraday' && this.live(o).length) ? tick + 1 : Infinity;
  }

  /** From the hour the broker sets, working intraday orders are cancelled and positions are closed at whatever the market gives. */
  act(): void {
    const { tick, taking } = this.market.view;
    this.tend();
    if (tick < HOURS.squareOff.shares || taking !== 'all') return;
    for (const o of this.orders) if (o.request.product === 'intraday' && !o.squareOff && this.live(o).length) this.cancel(o.id);
    for (const { instrument, holding: { qty } } of this.intraday()) {
      if (qty === 0 || this.orders.some((o) => o.squareOff && o.request.instrument === instrument && this.live(o).length)) continue;
      this.send({ instrument, side: qty > 0 ? 'sell' : 'buy', product: 'intraday', type: 'market', qty: Math.abs(qty), validity: 'day' }, { squareOff: true });
    }
  }

  account(): Account {
    const { view } = this.market, positions: Position[] = [];
    for (const [key, { instrument, product, holding }] of this.holdings) {
      const { last } = view.quote(instrument), mine = (o: Kept) => o.request.instrument === instrument && o.request.product === product, exits = this.guards.get(key)?.exits;
      positions.push({
        instrument, product, qty: holding.qty, average: holding.qty ? holding.cost / Math.abs(holding.qty) : 0, last, realised: holding.realised, open: holding.open(last),
        charges: this.charges(mine, (m) => m.instrument === instrument && m.to === product).total, margin: marginOf(product, holding, this.working(mine)), ...(exits && Object.keys(exits).length ? { exits: { ...exits } } : {}),
      });
    }
    return { orders: this.orders.map((o) => this.shown(o)), fills: [...this.fills], positions, funds: this.funds(), ...(this.carried.length ? { carried: this.carried.map((c) => ({ ...c })) } : {}) };
  }

  /** What would be left if the session ended now: shares for delivery stay, and everything else is money at its last price. */
  book(): Book {
    const keeps = [...this.holdings].filter(([, { product, holding }]) => product === 'delivery' && holding.qty > 0), last = (id: string) => this.market.view.quote(id).last;
    return {
      cash: this.worth() - keeps.reduce((sum, [, { instrument, holding }]) => sum + holding.qty * last(instrument), 0),
      holds: keeps.map(([key, { instrument, holding: { qty, cost } }]) => { const exits = this.guards.get(key)?.exits; return { instrument, qty, cost, ...(exits && Object.keys(exits).length ? { exits: { ...exits } } : {}) }; }),
    };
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
      const bad = r.exits && this.badExits(r.instrument, up, this.judged(r), r.exits);
      if (bad) return bad;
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

  /** Whether a stop and a target stand where they can: each on its own side of a price, in the exchange's steps and inside the band. */
  private badExits(instrument: string, way: 1 | -1, from: Paise, { stop, target, trail }: Exits): Refusal | undefined {
    const { tick } = this.instruments.get(instrument)!, { bandLow, bandHigh } = this.market.view.quote(instrument);
    for (const [what, p] of [['stop', stop], ['target', target], ['distance', trail]] as const) if (p !== undefined && (!Number.isInteger(p) || p < 1 || p % tick)) return no('tick', `The ${what} moves in steps of ${rupees(tick)}, and ${rupees(p)} falls between two.`);
    for (const [what, p, side] of [['stop', stop, -way], ['target', target, way]] as const) {
      if (p === undefined) continue;
      if ((p - from) * side <= 0) return no('exit', `The ${what} of a position that is ${way === 1 ? 'bought' : 'sold short'} at ${rupees(from)} goes ${side === 1 ? 'above' : 'below'} it.`);
      if (p < bandLow || p > bandHigh) return no('band', `A ${what} at ${rupees(p)} is outside today’s band, which runs from ${rupees(bandLow)} to ${rupees(bandHigh)}.`);
    }
    return undefined;
  }

  private guardOf({ request, exit }: Kept): Guard | undefined { return exit && this.guards.get(`${request.instrument} ${request.product}`); }
  private guard(key: string, way: 1 | -1, exits: Exits, best: Paise): void { const had = this.guards.get(key); if (had && had.way !== way) this.release(key, had); this.guards.set(key, { way, exits, best, legs: had?.way === way ? had.legs : {} }); }
  /** One of the two is no longer wanted. */
  private drop(guard: Guard, leg: Leg): void { const { [leg]: _, ...rest } = guard.exits; if (leg === 'stop') delete rest.trail; guard.exits = rest; delete guard.legs[leg]; }
  private withdraw(leg: Kept | undefined): void { if (leg) for (const orderId of this.live(leg)) this.market.submit({ type: 'cancel', orderId }); }
  private release(key: string, guard: Guard): void { for (const leg of LEGS) this.withdraw(guard.legs[leg]); this.guards.delete(key); }

  /** An order that closes at once goes ahead of the stop and the target, so that the same shares are never sold twice. */
  private standAside({ instrument, product, side, type, validity, qty }: OrderRequest): void {
    const key = `${instrument} ${product}`, guard = this.guards.get(key), held = Math.abs(this.holdings.get(key)?.holding.qty ?? 0);
    if (!guard || wayOf(side) === guard.way || (type !== 'market' && validity !== 'now')) return;
    for (const leg of LEGS) { const order = guard.legs[leg]; if (!order) continue; if (qty >= held || order.parts.length > 1) this.withdraw(order); else for (const orderId of this.live(order)) this.market.submit({ type: 'change', orderId, qty: held - qty }); }
  }

  /** Keeps every stop and target as large as its position and where it should be, and takes them away with it. */
  private tend(): void {
    const { view } = this.market, { tick, taking, phase } = view;
    if (!this.guards.size || taking !== 'all' || phase !== 'trading') return;
    for (const [key, guard] of [...this.guards]) {
      const { instrument, product, holding: { qty } } = this.holdings.get(key)!, { way, legs } = guard, { last } = view.quote(instrument), step = this.instruments.get(instrument)!.tick, side: Side = way === 1 ? 'sell' : 'buy', many = Math.abs(qty);
      if (qty * way <= 0 || (product === 'intraday' && tick >= HOURS.squareOff.shares)) {
        // Both can trade within one second. What that sold too much of is bought back.
        if (qty * way < 0 && legs.stop?.filled && legs.target?.filled) this.send({ instrument, side: way === 1 ? 'buy' : 'sell', product, type: 'market', qty: many, validity: 'day' }, { exit: 'stop' });
        this.release(key, guard);
        continue;
      }
      guard.best = way === 1 ? Math.max(guard.best, last) : Math.min(guard.best, last);
      const { trail } = guard.exits, follows = trail && (way === 1 ? Math.floor((guard.best - trail) / step) : Math.ceil((guard.best + trail) / step)) * step;
      if (follows && (guard.exits.stop === undefined || (follows - guard.exits.stop) * way > 0)) guard.exits = { ...guard.exits, stop: follows };
      for (const leg of LEGS) {
        const px = guard.exits[leg], had = legs[leg], live = had ? this.live(had) : [];
        if (px === undefined) { this.withdraw(had); delete legs[leg]; continue; }
        if (had && live.length) {
          const was = leg === 'stop' ? had.request.trigger : had.request.price, resized = this.left(had) !== many, reached = this.known().get(live[0]!)?.state === 'resting' && leg === 'stop';
          if (reached || (!resized && was === px)) continue;
          if (resized && live.length > 1) { this.withdraw(had); continue; }
          for (const orderId of live) this.market.submit({ type: 'change', orderId, ...(resized ? { qty: many } : {}), ...(was === px ? {} : leg === 'stop' ? { stopPx: px } : { px }) });
          had.request = { ...had.request, qty: had.filled + many, ...(leg === 'stop' ? { trigger: px } : { price: px }) };
          continue;
        }
        // The exchange takes one away when the band moves past it, and the visitor is told so by the order itself.
        const why = had?.parts.map((id) => this.known().get(id)?.why).find((w) => w && w !== 'asked' && w !== 'unfilled');
        if (why) { this.drop(guard, leg); continue; }
        const passed = leg === 'stop' && (last - px) * way <= 0;
        legs[leg] = this.send({ instrument, side, product, type: leg === 'target' ? 'limit' : passed ? 'market' : 'stop', qty: many, validity: 'day', ...(leg === 'target' ? { price: px } : passed ? {} : { trigger: px }) }, { exit: leg });
      }
    }
  }

  /** Sends an order on, in as many parts as the exchange asks for. */
  private send(request: OrderRequest, own: { squareOff?: true; exit?: Leg } = {}): Kept {
    const { instrument, side, type, qty, price, trigger, validity, shows } = request, { lot, freeze = Infinity } = this.instruments.get(instrument)!, most = Math.max(lot, Math.floor(freeze / lot) * lot), { bid, ask, last } = this.market.view.quote(instrument);
    const order: Kept = { id: this.orders.length + 1, tick: this.market.view.tick, request: { ...request }, parts: [], filled: 0, value: 0, seen: bid && ask ? (bid + ask) / 2 : last, squareOff: own.squareOff === true, ...(own.exit ? { exit: own.exit } : {}), ...(trigger === undefined ? {} : { first: trigger }) };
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
    return order;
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

  /** A stop and a target only ever close, and never both, so they hold nothing back and lay claim to no shares. */
  private working(which: (o: Kept) => boolean): Working[] { return this.orders.filter((o) => !o.exit && which(o) && this.left(o) > 0).map((o) => ({ side: o.request.side, qty: this.left(o), px: this.judged(o.request) })); }

  /** Money held back for the whole account, and for some more orders if it is asked. */
  private used(more: readonly OrderRequest[] = [], instead?: Kept): Paise {
    const keys = new Set([...this.holdings.keys(), ...this.orders.map((o) => `${o.request.instrument} ${o.request.product}`), ...more.map((r) => `${r.instrument} ${r.product}`)]);
    return [...keys].reduce((sum, key) => {
      const [instrument, product] = key.split(' ') as [string, Product], mine = (r: OrderRequest) => r.instrument === instrument && r.product === product;
      const working = [...this.working((o) => o !== instead && mine(o.request)), ...more.filter(mine).map((r) => ({ side: r.side, qty: r.qty, px: this.judged(r) }))];
      return sum + marginOf(product, this.holdings.get(key)?.holding ?? { qty: 0, cost: 0 }, working);
    }, 0);
  }

  private charges(which: (o: Kept) => boolean = () => true, moves: (m: Moved & { instrument: string }) => boolean = () => true) { return chargesOn(this.orders.filter((o) => o.filled > 0 && which(o)).map((o) => ({ product: o.request.product, side: o.request.side, value: o.value })), this.moved.filter(moves)); }

  /** What the account would be worth with everything still open at its last price. */
  worth(): Paise { return this.funds().worth; }

  private funds() {
    const { view } = this.market, used = this.used(), charges = this.charges();
    let realised = 0, open = 0, losing = 0;
    for (const { instrument, product, holding } of this.holdings.values()) {
      const now = holding.open(view.quote(instrument).last);
      realised += holding.realised;
      open += now;
      if (product === 'intraday') losing += now;
    }
    const cash = this.base + realised - charges.total;
    // A loss on margin has to be covered as it grows. A profit is no use until it is taken.
    return { start: this.start, used, free: cash - used + Math.min(0, losing), realised, open, charges, worth: cash + open };
  }

  private shown(o: Kept): Order {
    const parts = o.parts.map((id) => this.known().get(id));
    const has = (s: PlacedOrder['state']) => parts.some((p) => p?.state === s), ended = parts.map((p) => p?.why).find((w) => w !== undefined && w !== 'asked');
    const state: OrderState = parts.includes(undefined) ? 'sent' : has('resting') ? (o.filled ? 'part filled' : 'open') : has('waiting') ? 'waiting' : has('held') ? 'held' : o.filled === o.request.qty ? 'filled' : parts.every((p) => p!.state === 'refused') ? 'refused' : 'cancelled';
    return {
      id: o.id, time: this.at(o.tick), request: { ...o.request }, state, filled: o.filled, left: this.left(o), average: o.filled ? o.value / o.filled : 0,
      ...((state === 'refused' || state === 'cancelled') && ended ? { why: { ...REASONS[ended] } } : {}), ...(o.squareOff ? { squareOff: true as const } : {}), ...(o.exit ? { exit: o.exit } : {}), seen: o.seen, ...(o.first === undefined ? {} : { first: o.first }),
      ...(o.filled ? { charges: chargesOn([{ product: o.request.product, side: o.request.side, value: o.value }]).total } : {}),
    };
  }
}
