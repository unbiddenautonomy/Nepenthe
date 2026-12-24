import { Book, MAX_PRICE, MAX_QTY, type Order, type OrderState } from './book.ts';
import { crowdSize, TickerCrowd } from './crowd/index.ts';
import { CROWD, type CrowdSettings } from './crowd/settings.ts';
import { keep, open } from './internal.ts';
import { Ledger } from './ledger.ts';
import { News } from './news/news.ts';
import type { AccountOrder, DaySettings, Fill, Headline, Input, Market, OrderInput, PublicView, Stamped, Trade } from './public.ts';
import { stream } from './random.ts';
import { TapeHash } from './tape-hash.ts';
import { DAY_TICKS, OPEN_PRICE, TICKERS, type Tick, type Ticker } from './units.ts';

/** Raised by any change to what a seed produces. A link from another ruleset is refused, never replayed as something else. */
export const RULESET = 3;
/** What the visitor starts the day with, in cents: a million, on paper. */
export const STARTING_CASH = 100_000_000;
const VISITOR = 0;

export class RulesetError extends Error {
  readonly ruleset: number;
  constructor(ruleset: number) {
    super(`This day was made under ruleset ${ruleset}, and the market now runs ruleset ${RULESET}`);
    this.ruleset = ruleset;
  }
}

const indexOf = (ticker: Ticker): number => {
  const i = TICKERS.findIndex((t) => t.id === ticker);
  if (i < 0) throw new RangeError(`There is no ticker ${ticker}`);
  return i;
};

/** Stops an input the market could not act on. Inputs also arrive from links, so nothing here is taken on trust. */
function check(input: Input): void {
  const whole = (n: unknown, max: number, what: string) => {
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > max) throw new RangeError(`${what} must be a whole number from 1 to ${max}, not ${String(n)}`);
  };
  switch (input.type) {
    case 'order':
      indexOf(input.ticker);
      if (input.side !== 'buy' && input.side !== 'sell') throw new RangeError(`An order buys or sells, not ${String(input.side)}`);
      if (!['market', 'limit', 'stop', 'stop-limit'].includes(input.kind)) throw new RangeError(`There is no order kind ${String(input.kind)}`);
      whole(input.qty, MAX_QTY, 'Size');
      if (input.kind === 'limit' || input.kind === 'stop-limit') whole(input.px, MAX_PRICE, 'A limit');
      if (input.kind === 'stop' || input.kind === 'stop-limit') whole(input.stopPx, MAX_PRICE, 'A stop');
      return;
    case 'cancel':
      if (!Number.isInteger(input.orderId)) throw new RangeError('A cancel names an order by its number');
      return;
    case 'rumour': {
      if (input.ticker !== '*') indexOf(input.ticker);
      for (const [what, n, low] of [['A score', input.score, -100], ['Confidence', input.confidence, 0], ['Credibility', input.credibility, 0], ['Novelty', input.novelty, 0]] as const)
        if (!Number.isInteger(n) || n < low || n > 100) throw new RangeError(`${what} must be a whole number from ${low} to 100, not ${String(n)}`);
      return;
    }
    default: throw new RangeError(`There is no input ${String((input as { type: unknown }).type)}`);
  }
}

export const openDay = (day: DaySettings, inputs: Stamped<Input>[] = []): Market => makeDay(day, { inputs });

/** What the ghost and the tuning tools need beyond `openDay`. A day made with another crowd is not a day of this ruleset. */
export function makeDay(day: DaySettings, { inputs = [], crowd = CROWD, leaveOutLine = () => false }: {
  inputs?: Stamped<Input>[]; crowd?: CrowdSettings | null; leaveOutLine?: (h: Headline) => boolean;
} = {}): Market {
  if (day.ruleset !== RULESET) throw new RulesetError(day.ruleset);
  const log: Stamped<Input>[] = [];
  let lastId = 0, nextInput = 0, tick: Tick = 0;
  const add = (stamped: Stamped<Input>) => {
    check(stamped.input);
    if (!Number.isInteger(stamped.id) || stamped.id <= lastId) throw new RangeError('Inputs are numbered upwards');
    if (!Number.isInteger(stamped.tick) || stamped.tick < (log[log.length - 1]?.tick ?? 0)) throw new RangeError('Inputs are stamped in order');
    lastId = stamped.id;
    log.push(copyOf(stamped));
  };
  for (const i of inputs) add(i);

  const size = crowd ? crowdSize(crowd) : 0;
  const ledger = new Ledger(1 + size * TICKERS.length, TICKERS.length);
  ledger.cash[VISITOR] = STARTING_CASH;
  const hash = new TapeHash();
  const tapes: Trade[][] = TICKERS.map(() => []), volumes = TICKERS.map(() => 0);
  const badges = traderNumbers(day.seed, ledger.cash.length);
  const fills: Fill[] = [];
  const mine = new Map<number, { input: OrderInput; order?: Order; refused: boolean }>();
  const idOf = new Map<Order, number>();
  let submitting = 0;

  const books = TICKERS.map((t, i) => new Book(OPEN_PRICE, (px, qty, taker, maker, auction) => {
    const buyer = auction || taker.way === 1 ? taker : maker, seller = buyer === taker ? maker : taker;
    ledger.trade(i, px, qty, buyer.owner, seller.owner);
    volumes[i]! += qty;
    const way = auction ? 0 : taker.way;
    if (way !== 0) crowds[i]?.heard(way, qty);
    hash.add(tick); hash.add(i); hash.add(px); hash.add(qty); hash.add(way);
    tapes[i]!.push({ tick, px, qty, side: way === 1 ? 'buy' : way === -1 ? 'sell' : 'cross', buyer: badges[buyer.owner]!, seller: badges[seller.owner]! });
    for (const o of [buyer, seller]) if (o.owner === VISITOR)
      fills.push({ orderId: idOf.get(o) ?? submitting, tick, ticker: t.id, side: o === buyer ? 'buy' : 'sell', px, qty });
  }));
  const crowds: TickerCrowd[] = !crowd ? [] : TICKERS.map((t, i) => new TickerCrowd(
    { book: books[i]!, seed: day.seed, ticker: t.id, volatility: t.volatility, holding: (owner) => ledger.shares[i]![owner]! }, 1 + i * size, crowd));
  const news = new News(day, crowds, leaveOutLine);

  /** No borrowing: everything held or on order, long or short, must fit inside what the account is worth. */
  const affordable = (input: OrderInput): boolean => {
    const way = input.side === 'buy' ? 1 : -1, at = indexOf(input.ticker);
    let worth = ledger.cash[VISITOR]!, exposure = 0;
    books.forEach((b, i) => {
      const held = ledger.shares[i]![VISITOR]!;
      worth += held * b.last;
      let buys = 0, sells = 0;
      for (const { input: o, order } of mine.values()) {
        if (!order || indexOf(o.ticker) !== i || ['filled', 'cancelled'].includes(order.state)) continue;
        if (order.way === 1) buys += order.qty; else sells += order.qty;
      }
      if (i === at) { if (way === 1) buys += input.qty; else sells += input.qty; }
      const px = i === at ? Math.max(b.last, input.px ?? 0, input.stopPx ?? 0) : b.last;
      exposure += Math.max(Math.abs(held + buys), Math.abs(held - sells)) * px;
    });
    if (exposure <= worth) return true;
    // An order that only closes a position is always allowed.
    const held = ledger.shares[at]![VISITOR]!;
    return held * way < 0 && input.qty <= Math.abs(held);
  };

  const apply = ({ id, input }: Stamped<Input>): void => {
    if (input.type === 'cancel') {
      const order = mine.get(input.orderId)?.order;
      if (order) books[indexOf(mine.get(input.orderId)!.input.ticker)]!.cancel(order);
      return;
    }
    if (input.type === 'rumour') { news.rumour(id, input, tick); return; }
    if (!affordable(input)) { mine.set(id, { input, refused: true }); return; }
    submitting = id;
    const order = books[indexOf(input.ticker)]!.submit({
      owner: VISITOR, way: input.side === 'buy' ? 1 : -1, kind: input.kind, qty: input.qty,
      ...(input.px === undefined ? {} : { px: input.px }), ...(input.stopPx === undefined ? {} : { stopPx: input.stopPx }),
    });
    idOf.set(order, id);
    mine.set(id, { input, order, refused: false });
  };

  const stateOf = (state: OrderState): AccountOrder['state'] => (state === 'filled' || state === 'cancelled' ? state : 'open');
  const view: PublicView = {
    get tick() { return tick; },
    quote(ticker) {
      const i = indexOf(ticker), b = books[i]!;
      return {
        bid: b.best(1), ask: b.best(-1), bidQty: b.bestQty(1), askQty: b.bestQty(-1), bids: b.depth(1, 5), asks: b.depth(-1, 5),
        last: b.last, open: OPEN_PRICE, volume: volumes[i]!, halted: b.halted,
      };
    },
    trades: (ticker, since) => from(tapes[indexOf(ticker)]!, since),
    headlines: (since) => from(news.headlines, since),
    flags: (since) => from(news.flags, since),
    trust: (source) => news.trust(source),
    account: () => ({
      cash: ledger.cash[VISITOR]!,
      shares: Object.fromEntries(TICKERS.map((t, i) => [t.id, ledger.shares[i]![VISITOR]!])) as Record<Ticker, number>,
      orders: [...mine].map(([id, { input, order, refused }]) => ({ id, input, filled: order?.filled ?? 0, state: refused || !order ? 'refused' : stateOf(order.state) })),
      fills: [...fills],
    }),
  };

  const result: Market = {
    view,
    submit(input) {
      if (tick >= DAY_TICKS) throw new Error('The day is over');
      if ((log[log.length - 1]?.tick ?? 0) > tick) throw new Error('This day is replaying, and still has inputs of its own to come');
      add({ id: lastId + 1, tick, input });
    },
    step(ticks) {
      for (let end = Math.min(DAY_TICKS, tick + ticks); tick < end; tick++) {
        while (nextInput < log.length && log[nextInput]!.tick === tick) apply(log[nextInput++]!);
        news.act(tick);
        for (const c of crowds) c.act(tick);
      }
    },
    inputs: () => log.map(copyOf),
    hash: () => hash.toString(),
  };
  keep(result, { day, settings: crowd, books, ledger, crowd: crowds, news, log, add, share: (handle, of) => keep(handle, open(of)) });
  return result;
}

/** The part of a list, in order of time, from a tick onwards. */
function from<T extends { tick: Tick }>(list: readonly T[], since: Tick): T[] {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid]!.tick < since) lo = mid + 1; else hi = mid; }
  return list.slice(lo);
}

const copyOf = (s: Stamped<Input>): Stamped<Input> => ({ ...s, input: { ...s.input } });

/** Shuffles three-digit badges over the crowd, so a trader's number says nothing about its kind. The visitor is 0. */
function traderNumbers(seed: string, count: number): number[] {
  const draws = stream(seed, 'badges'), badges = Array.from({ length: 900 }, (_, i) => 100 + i);
  for (let i = badges.length - 1; i > 0; i--) {
    const j = draws.below(i + 1), other = badges[j]!;
    badges[j] = badges[i]!;
    badges[i] = other;
  }
  return [0, ...badges.slice(0, count - 1)];
}
