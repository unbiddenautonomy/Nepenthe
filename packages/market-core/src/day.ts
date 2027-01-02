import { Book, MAX_PRICE, MAX_QTY, type Order, type Tape } from './book.ts';
import { copyState, freeze } from './copy.ts';
import { crowdSize, TickerCrowd } from './crowd/index.ts';
import { Desk } from './crowd/desk.ts';
import { Followers } from './crowd/followers.ts';
import { Pairs } from './crowd/pairs.ts';
import { CROWD, type CrowdSettings } from './crowd/settings.ts';
import { Spoofer } from './crowd/spoofer.ts';
import { Wildcard } from './crowd/wildcards.ts';
import { eveningOf } from './evening.ts';
import { Exchange } from './exchange.ts';
import { keep } from './internal.ts';
import { EVERYWHERE, FIRST_PAIR, Ledger, ownerOf, SPOOFER, watcherOf, WILD } from './ledger.ts';
import { firstBand, listFor, onTick, type Listed } from './listing.ts';
import { News } from './news/news.ts';
import { OrderRecord } from './orders.ts';
import type { Cue, DaySettings, Fill, Input, Market, OrderInput, PlacedOrder, PublicView, Refused, Result, Stamped, Trade } from './public.ts';
import { stream } from './random.ts';
import { COMPANIES, CUES, DAY_TICKS, HOURS } from './rulebook.ts';
import { TapeHash } from './tape-hash.ts';
import { TradeTape } from './trades.ts';
import type { Paise, Tick, Ticker, Way } from './units.ts';
import { LOADS } from './world/loads.ts';
import type { Program } from './world/institutions.ts';
import { Tides } from './world/tides.ts';
import { resultsAround, worldOf } from './world/world.ts';

/** Raised by any change to what a seed produces. A link from another ruleset is refused, never replayed as something else. */
export const RULESET = 9;
/** A copy of the whole day is kept this often. */
export const CHECKPOINT_EVERY: Tick = 1800;
const VISITOR = 0;

export class RulesetError extends Error {
  readonly ruleset: number;
  constructor(ruleset: number) {
    super(`This day was made under ruleset ${ruleset}, and the market now runs ruleset ${RULESET}`);
    this.ruleset = ruleset;
  }
}

/** What the ghost and the tuning tools may change. A day made with another crowd or other companies is not a day of this ruleset. */
export interface Making { inputs?: Stamped<Input>[]; crowd?: CrowdSettings | null; companies?: readonly Ticker[]; /** With only some companies running, the news is still that of all fifty, and these hear their part of it. Otherwise it is all about them. */ whole?: boolean; checkpoints?: boolean; /** Writes down every order of the day, makers' quotes and all. It changes nothing that happens, and takes a few hundred megabytes for the whole market. */ record?: 'all' | 'large'; /** Large orders to work on top of the day's own, which is how their mark on the price is measured. */ extra?: readonly Program[] }
interface Placed { input: OrderInput; order: Order | undefined; why: Refused | undefined }

/** The whole state of a day. It holds data and no functions, so that all of it can be copied. */
export class DayState implements Tape {
  readonly settings: DaySettings;
  readonly crowd: CrowdSettings | null;
  readonly listed: readonly Listed[];
  /** Where each cause stands at the open, in its own usual days, and what that comes to. */
  readonly causes: readonly { readonly id: Cue['id']; readonly stands: number; readonly open: number; readonly previousClose: number }[];
  /** Who tells their results around this session, and the numbers, told or not. */
  readonly results: readonly Result[];
  tick: Tick = 0;
  /** Every input so far, and those a replay still has to come. */
  log: Stamped<Input>[] = [];
  nextInput = 0;
  readonly books: Book[];
  readonly ledger: Ledger;
  readonly exchange: Exchange;
  readonly tides: Tides;
  readonly crowds: TickerCrowd[];
  readonly news: News;
  readonly tapes: TradeTape[];
  readonly hash = new TapeHash();
  readonly fills: Fill[] = [];
  /** The visitor's orders, by the number of the input that placed each. */
  readonly mine = new Map<number, Placed>();
  /** Who placed which order, and how it ended. It holds what large and day traders did, or everyone's orders when `record` asks for them. */
  readonly orders = new OrderRecord();
  readonly record: 'all' | 'large';
  readonly extra: readonly Program[];
  readonly whole: boolean;
  /** The companies the news can be about, and where each listed one stands among them. */
  readonly named: readonly Listed[];
  readonly namedAt: readonly number[];
  private readonly followers: Followers | undefined;
  private readonly pairs: Pairs | undefined;
  private readonly spoofer: Spoofer | undefined;
  private readonly wildcard: Wildcard | undefined;
  private readonly numberOf = new Map<Order, number>();
  private submitting = 0;

  constructor(settings: DaySettings, { crowd = CROWD, companies, whole = false, record = 'large', extra = [] }: Making = {}) {
    this.record = record;
    this.whole = whole;
    this.extra = extra;
    this.settings = freeze({ ...settings, ...(settings.off ? { off: [...settings.off] } : {}), ...(settings.closes ? { closes: checked(settings.closes) } : {}), ...(settings.script ? { script: settings.script.map((s) => ({ ...s, ...(s.early ? { early: { ...s.early } } : {}) })) } : {}) });
    this.crowd = freeze(crowd);
    const quiet = settings.off?.includes('fixtures') ?? false, tame = settings.off?.includes('wildcards') ?? false, world = worldOf(settings.seed), { listed, events, plan, programs, wild } = listFor(world, settings.date, companies, settings.closes), place = world.placeOf(settings.date), { stands } = world.session(place);
    this.listed = listed;
    this.causes = CUES.map((c, k) => ({ id: c.id, stands: stands.opens[k]!, open: world.cause(k, place, 'opens'), previousClose: world.cause(k, place - 1, 'closes') }));
    this.results = quiet ? [] : resultsAround(world, place).filter((r) => listed.some((l) => l.id === r.ticker));
    // Every stream of the day is named by the world and the date, so no two days of a world are alike.
    const { seed } = plan, size = crowd ? crowdSize(crowd) : 0;
    this.ledger = new Ledger(this.listed.length, size);
    this.books = this.listed.map((l, i) => { const [low, high] = firstBand(l); return new Book(i, onTick(l.close, l.tick), this, { tick: l.tick, low, high }); });
    const all = whole ? listFor(world, settings.date, undefined, settings.closes) : { listed, events, wild }, hearers: TickerCrowd[] = [], part = (of: readonly Listed[]) => of.reduce((a, l) => a + l.share, 0);
    this.named = all.listed;
    this.exchange = new Exchange(this.listed, this.books, seed, part(this.named) - part(listed));
    this.tides = new Tides({ ...plan, jumps: plan.jumps.filter((j) => !(j.wild ? tame : quiet)) });
    const desks = crowd ? this.listed.map((l, i) => new Desk(this.books[i]!, this.ledger, seed, l, crowd, plan.companies[i]!.at)) : [], deskOf = (company: number) => desks[plan.companies.findIndex((c) => c.at === company)];
    this.crowds = !crowd ? [] : desks.map((desk, i) => new TickerCrowd(desk, this.ledger.firstOf(i), crowd, plan.companies[i]!.opens, { programs: [...programs, ...extra].filter((p) => p.company === i), ownerOf, watcher: watcherOf(plan.companies[i]!.at) }));
    this.followers = crowd ? new Followers(crowd, this.crowds.map(({ desk, makers }, i) => { const { at } = plan.companies[i]!; return { desk, makers, industry: LOADS[at]!.industry, weight: COMPANIES[at]!.weight }; })) : undefined;
    this.pairs = crowd ? new Pairs(crowd, deskOf, FIRST_PAIR) : undefined;
    this.spoofer = crowd ? new Spoofer(crowd, seed, deskOf, SPOOFER) : undefined;
    this.namedAt = listed.map((l) => this.named.findIndex((n) => n.id === l.id));
    this.crowds.forEach((c, i) => { hearers[this.namedAt[i]!] = c; });
    this.news = new News(settings, seed, this.named, hearers, all.events.filter((e) => !(e.wild ? tame : quiet)), tame ? undefined : all.wild);
    this.wildcard = crowd && !tame && wild && wild.company >= 0 ? new Wildcard(wild, this.crowds[wild.company]!, crowd, seed, WILD) : undefined;
    this.tapes = this.listed.map(() => new TradeTape());
  }

  indexOf(ticker: Ticker): number {
    const i = this.listed.findIndex((l) => l.id === ticker);
    if (i < 0) throw new RangeError(`There is no company ${ticker}`);
    return i;
  }

  add(stamped: Stamped<Input>): void {
    const last = this.log[this.log.length - 1];
    this.check(stamped.input);
    if (!Number.isInteger(stamped.id) || stamped.id <= (last?.id ?? 0)) throw new RangeError('Inputs are numbered upwards');
    if (!Number.isInteger(stamped.tick) || stamped.tick < (last?.tick ?? 0)) throw new RangeError('Inputs are stamped in order');
    this.log.push(copyOf(stamped));
  }

  /** One second of the market. */
  act(): void {
    const { tick, exchange } = this;
    if (exchange.act(tick)) {
      for (const c of this.crowds) c.enter(tick, exchange.phase);
      if (exchange.phase === 'trading') { this.pairs?.open(); this.followers?.open(); } else this.spoofer?.stop();
    }
    while (this.nextInput < this.log.length && this.log[this.nextInput]!.tick === tick) this.apply(this.log[this.nextInput++]!);
    this.news.act(tick);
    this.tides.act(tick);
    this.crowds.forEach((c, i) => { c.value.quiet = this.tides.worth[i]!; if (exchange.phase === 'trading') c.makers.follow(this.crowd!.makers.sees * this.tides.seen[i]! * c.desk.close); });
    for (const c of this.crowds) c.act(tick, exchange.phase, exchange.taking);
    this.wildcard?.act(tick, exchange.phase, exchange.taking);
    if (exchange.phase === 'trading') { this.followers?.act(); this.pairs?.act(tick); this.spoofer?.act(tick); }
    this.tick++;
  }

  traded(book: Book, px: Paise, qty: number, taker: Order, maker: Order, auction: boolean): void {
    const { tick, hash } = this, buyer = auction || taker.way === 1 ? taker : maker, seller = buyer === taker ? maker : taker, way: Way | 0 = auction ? 0 : taker.way;
    this.ledger.trade(book.id, px, qty, buyer.owner, seller.owner);
    this.exchange.traded(book, px, qty, buyer.owner, seller.owner, tick);
    if (way !== 0) this.crowds[book.id]?.heard(way, qty, maker.owner);
    hash.add(tick); hash.add(book.id); hash.add(px); hash.add(qty); hash.add(way);
    this.tapes[book.id]!.add(tick, px, qty, way, buyer.owner, seller.owner);
    for (const o of [buyer, seller]) if (o.owner === VISITOR)
      this.fills.push({ orderId: this.numberOf.get(o) ?? this.submitting, tick, ticker: this.listed[book.id]!.id, side: o === buyer ? 'buy' : 'sell', px, qty });
  }

  placed(book: Book, order: Order): number { return this.record === 'all' || this.written(book.id, order.owner) ? this.orders.add(this.tick, book.id, order) : 0; }
  changed(_: Book, order: Order): void { this.orders.changed(this.tick, order); }
  ended(_: Book, order: Order): void { this.orders.ended(this.tick, order); }
  /** Whether a trader's orders are always written down. Those of makers and small traders are too many to keep while somebody plays. */
  private written(instrument: number, owner: number): boolean { return owner < EVERYWHERE || (this.crowd !== null && owner >= this.ledger.firstOf(instrument) + crowdSize(this.crowd) - this.crowd.intraday.count); }

  /** Why the exchange would turn an order away now, if it would. */
  refuses(input: OrderInput): Refused | undefined {
    const { taking } = this.exchange;
    if (taking === 'nothing') return 'closed';
    if (taking === 'limits' && input.kind === 'market') return 'limits only';
    return this.books[this.indexOf(input.ticker)]!.refuses(input);
  }

  private apply({ id, input }: Stamped<Input>): void {
    if (input.type === 'rumour') { this.news.rumour(id, input, this.tick); return; }
    if (input.type === 'order') {
      const why = this.refuses(input), placed: Placed = { input: { ...input }, order: undefined, why };
      this.mine.set(id, placed);
      if (why) return;
      this.submitting = id;
      const { side, kind, qty, px, stopPx, now, shows } = input;
      placed.order = this.books[this.indexOf(input.ticker)]!.submit({
        owner: VISITOR, way: side === 'buy' ? 1 : -1, kind, qty, ...(px === undefined ? {} : { px }), ...(stopPx === undefined ? {} : { stopPx }), ...(now ? { now } : {}), ...(shows ? { shows } : {}),
      });
      this.numberOf.set(placed.order, id);
      return;
    }
    const placed = this.mine.get(input.orderId), order = placed?.order, { taking } = this.exchange;
    // An auction's market orders stand once it takes only limits, and nothing changes once it takes nothing.
    if (!order || taking === 'nothing' || (order.state === 'held' && taking === 'limits')) return;
    const book = this.books[this.indexOf(placed.input.ticker)]!;
    if (input.type === 'cancel') { book.cancel(order); return; }
    const { qty = order.qty, px = order.px, stopPx = order.stopPx } = input;
    if (book.refuses({ kind: order.kind, qty, px, stopPx, now: order.now, shows: Math.min(order.shows, qty) }) || !book.replace(order, qty, px, stopPx)) return;
    if (input.px !== undefined) placed.input.px = px;
    if (input.stopPx !== undefined) placed.input.stopPx = stopPx;
  }

  /** Stops an input the market could not act on. Inputs also arrive from links, so nothing here is taken on trust. */
  private check(input: Input): void {
    const whole = (n: unknown, max: number, what: string) => {
      if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > max) throw new RangeError(`${what} must be a whole number from 1 to ${max}, not ${String(n)}`);
    };
    switch (input.type) {
      case 'order':
        this.indexOf(input.ticker);
        if (input.side !== 'buy' && input.side !== 'sell') throw new RangeError(`An order buys or sells, not ${String(input.side)}`);
        if (!['market', 'limit', 'stop', 'stop-limit'].includes(input.kind)) throw new RangeError(`There is no order kind ${String(input.kind)}`);
        whole(input.qty, MAX_QTY, 'Size');
        if (input.kind === 'limit' || input.kind === 'stop-limit') whole(input.px, MAX_PRICE, 'A limit');
        if (input.kind === 'stop' || input.kind === 'stop-limit') whole(input.stopPx, MAX_PRICE, 'A stop');
        if (input.shows !== undefined) whole(input.shows, input.qty, 'The part shown');
        return;
      case 'change':
        if (input.qty !== undefined) whole(input.qty, MAX_QTY, 'Size');
        if (input.px !== undefined) whole(input.px, MAX_PRICE, 'A limit');
        if (input.stopPx !== undefined) whole(input.stopPx, MAX_PRICE, 'A stop');
        whole(input.orderId, Number.MAX_SAFE_INTEGER, 'An order’s number');
        return;
      case 'cancel': whole(input.orderId, Number.MAX_SAFE_INTEGER, 'An order’s number'); return;
      case 'rumour': {
        if (input.ticker !== '*') this.indexOf(input.ticker);
        for (const [what, n, low] of [['A score', input.score, -100], ['Confidence', input.confidence, 0], ['Credibility', input.credibility, 0], ['Novelty', input.novelty, 0]] as const)
          if (!Number.isInteger(n) || n < low || n > 100) throw new RangeError(`${what} must be a whole number from ${low} to 100, not ${String(n)}`);
        return;
      }
      default: throw new RangeError(`There is no input ${String((input as { type: unknown }).type)}`);
    }
  }
}

export const openDay = (day: DaySettings, inputs: Stamped<Input>[] = []): Market => makeDay(day, { inputs });

export function makeDay(settings: DaySettings, making: Making = {}): Market {
  const { inputs = [], checkpoints = true } = making;
  if (settings.ruleset !== RULESET) throw new RulesetError(settings.ruleset);
  const state = new DayState(settings, making);
  for (const i of inputs) state.add(i);
  return handle(state, checkpoints ? [] : undefined);
}

/** A market over a day's state. `saved` holds its checkpoints, the oldest first, or nothing when it keeps none. */
function handle(state: DayState, saved: DayState[] | undefined): Market {
  const { listed, books, exchange, news } = state, badges = traderNumbers(state.settings, listed.length, state.ledger.cash.length), badge = (i: number, owner: number) => badges[owner < EVERYWHERE && owner ? state.ledger.cash.length + i * EVERYWHERE + owner : owner]!;
  const instruments = freeze(listed.map(({ id, name, industry, tick, close }) => ({ id, name, industry, tick, previousClose: close })));
  const view: PublicView = {
    get tick() { return state.tick; },
    date: state.settings.date,
    get phase() { return exchange.phase; },
    get taking() { return exchange.taking; },
    get indexMove() { return exchange.move; },
    instruments,
    traders: state.crowd ? crowdSize(state.crowd) * listed.length + SPOOFER : 0,
    quote(ticker) {
      const i = state.indexOf(ticker), b = books[i]!, { open, high, low, close, volume, value } = exchange.figures[i]!;
      return {
        bid: b.best(1), ask: b.best(-1), bidQty: b.bestQty(1), askQty: b.bestQty(-1), last: b.last, previousClose: listed[i]!.close,
        open, high, low, close, volume, value, bandLow: b.low, bandHigh: b.high, ...(b.phase === 'auction' ? { auction: { ...b.indicative(), reference: b.reference } } : {}),
      };
    },
    depth: (ticker, side, levels) => books[state.indexOf(ticker)]!.depth(side === 'bids' ? 1 : -1, levels),
    trades(ticker, since) {
      const at = state.indexOf(ticker), tape = state.tapes[at]!, out: Trade[] = [];
      for (let i = tape.since(since); i < tape.length; i++) {
        const { tick, px, qty, way, buyer, seller } = tape.at(i);
        out.push({ tick, px, qty, side: way === 1 ? 'buy' : way === -1 ? 'sell' : 'cross', buyer: badge(at, buyer), seller: badge(at, seller) });
      }
      return out;
    },
    headlines: (since) => from(news.headlines, since),
    flags: (since) => from(news.flags, since),
    trust: (source) => news.trust(source),
    cues() {
      const world = worldOf(state.settings.seed);
      return state.causes.map(({ id, stands, open, previousClose }, k): Cue => ({ id, open, previousClose, last: world.levelOf(k, stands + state.tides.cause(k, state.tick)) }));
    },
    results: () => state.results.map(({ actual, ...r }): Result => {
      const out = r.when === 'last evening' || (r.when === 'today' ? news.headlines.some((h) => h.kind === 'result' && h.ticker === r.ticker && h.figures) : state.tick >= HOURS.closing.ends);
      return { ...r, ...(out && actual ? { actual } : {}) };
    }),
    evening: () => (state.tick >= HOURS.closing.ends ? eveningOf(state.settings.date, listed, state.tapes, state.ledger, state.crowd) : undefined),
    orders: () => [...state.mine].map(([id, { input, order, why }]): PlacedOrder => {
      const reason = why ?? (order?.ended || undefined);
      return { id, input: { ...input }, filled: order?.filled ?? 0, left: order?.qty ?? input.qty, state: order?.state ?? 'refused', ...(reason ? { why: reason } : {}) };
    }),
    fills: (since) => from(state.fills, since),
  };

  const market: Market = {
    view,
    submit(input) {
      const last = state.log[state.log.length - 1];
      if (state.tick >= DAY_TICKS) throw new Error('The day is over');
      if ((last?.tick ?? 0) > state.tick) throw new Error('This day is replaying, and still has inputs of its own to come');
      const id = (last?.id ?? 0) + 1;
      state.add({ id, tick: state.tick, input });
      return id;
    },
    step(ticks) {
      for (const end = Math.min(DAY_TICKS, state.tick + ticks); state.tick < end;) {
        if (saved && state.tick % CHECKPOINT_EVERY === 0 && (saved[saved.length - 1]?.tick ?? -1) < state.tick) saved.push(copyState(state));
        state.act();
      }
    },
    inputs: () => state.log.map(copyOf),
    hash: () => state.hash.toString(),
    checkpoints: () => (saved ?? []).map((s) => s.tick),
    fork(at = state.tick) {
      if (!Number.isInteger(at) || at < 0 || at > state.tick) throw new RangeError(`This day cannot go back to tick ${at}`);
      const past = (saved ?? []).filter((s) => s.tick <= at), start = past[past.length - 1];
      let copy: DayState;
      if (at === state.tick) copy = copyState(state);
      else copy = start ? copyState(start) : new DayState(state.settings, { crowd: state.crowd, companies: listed.map((l) => l.id), whole: state.whole, record: state.record, extra: state.extra });
      copy.log = state.log.filter((i) => i.tick < at);
      while (copy.tick < at) copy.act();
      return handle(copy, saved && past);
    },
  };
  keep(market, { state, share: keep });
  return market;
}

/** The part of a list, in order of time, from a tick onwards. */
function from<T extends { tick: Tick }>(list: readonly T[], since: Tick): T[] {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid]!.tick < since) lo = mid + 1; else hi = mid; }
  return list.slice(lo);
}

/** Closes that came with a link or a file are not taken on trust. */
function checked(closes: readonly Paise[]): readonly Paise[] {
  if (closes.length !== COMPANIES.length || !closes.every((px) => Number.isInteger(px) && px >= 1 && px <= MAX_PRICE)) throw new RangeError(`The closes before a day are ${COMPANIES.length} whole prices`);
  return [...closes];
}

const copyOf = (s: Stamped<Input>): Stamped<Input> => ({ ...s, input: { ...s.input } });

/**
 * Shuffles four-digit badges over the crowd, so a trader's number says nothing about its kind. The visitor is 0. Those who trade the whole
 * market have another number in every company, which come after everyone's first, so nobody can follow them from one tape to the next.
 */
function traderNumbers({ seed, date }: DaySettings, instruments: number, traders: number): number[] {
  const draws = stream(`${seed} ${date}`, 'badges'), count = traders + instruments * EVERYWHERE, badges = Array.from({ length: 9000 }, (_, i) => 1000 + i);
  for (let i = 0; i < count - 1; i++) {
    const j = i + draws.below(badges.length - i), other = badges[j]!;
    badges[j] = badges[i]!;
    badges[i] = other;
  }
  return [VISITOR, ...badges.slice(0, count - 1)];
}
