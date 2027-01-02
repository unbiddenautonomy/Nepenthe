import { openGhost, type Market, type Tick } from '@nepenthe/market-core';
import { xray, type Kind as Trader, type Plan, type Pulls, type Sent, type Told, type Weather as Drawn, type Xray as Known } from '@nepenthe/market-core/xray';
import type { Fill, Order } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';
import type { Against, Cost, Large, Met, Pull, Question, Settled, Traced, Wall, Weather, Xray } from '../contract/xray.ts';
import type { SimBroker } from './broker.ts';
import type { SimFeed } from './feed.ts';
import { guesses } from './guesses.ts';
import { timeOf, type DayTime } from './time.ts';
import { rupees } from './words.ts';
import { sourceOf } from './wire.ts';

/** Ticks between two points of the line that shows what a share was worth. */
const EVERY = 5;
/** The most names a report is about. Any other can still be traced. */
const NAMES = 6;

/** The part of a day a report is about. `names` are those of a scene, and `only` leaves out what was said of any other. */
export interface Part { from: Tick; to: Tick; names: readonly string[]; only: boolean }
interface Look { alone: number; half: number; worth: number }

/**
 * What was really going on in a session. This is the one place on the desk that knows it. It keeps a note of what every share
 * is worth while the day runs, and works the rest out once the day is over. Whoever holds it answers for telling nobody before.
 */
export class Truth {
  private readonly market: Market;
  private readonly feed: SimFeed;
  private readonly broker: SimBroker;
  private readonly at: DayTime;
  private readonly known: Known;
  private readonly place: ReadonlyMap<string, number>;
  /** What every share was worth, once in so many ticks. */
  private readonly worths: Float64Array[];
  /** The same day without the visitor, and the moments of it that have been looked at. */
  private ghost: { market: Market; known: Known } | undefined;
  private plan: Tick[] | undefined;
  private next = 0;
  private readonly looked = new Map<string, Look>();
  /** What the large and the day traders sent, as it stood at a tick. */
  private sent: { tick: Tick; all: readonly Sent[] } | undefined;

  constructor(market: Market, feed: SimFeed, broker: SimBroker) {
    this.market = market;
    this.feed = feed;
    this.broker = broker;
    this.at = timeOf(market.view.date);
    this.known = xray(market);
    this.place = new Map(market.view.instruments.map((i, n) => [i.id, n]));
    this.worths = [Float64Array.from(this.known.worths())];
  }

  /** The next tick on which it takes a note. */
  looks(tick: Tick): Tick { return tick + EVERY - (tick % EVERY); }
  look(tick: Tick): void { if (tick % EVERY === 0) this.worths[tick / EVERY] = Float64Array.from(this.known.worths()); }

  /** Runs the day without the visitor on by so many ticks. Gives how much of what has to be measured is done, from 0 to 1. */
  measure(ticks: number): number {
    const { fills, orders } = this.broker.account(), filled = new Set(fills.map((f) => f.order));
    this.plan ??= [...new Set([...fills.map((f) => this.tickOf(f.time)), ...orders.filter((o) => filled.has(o.id)).map((o) => this.tickOf(o.time))])].sort((a, b) => a - b);
    const { plan } = this, last = plan.at(-1);
    if (last === undefined) return 1;
    if (!this.ghost) { const market = openGhost(this.market, (i) => i.input.type !== 'rumour', undefined, false); this.ghost = { market, known: xray(market) }; }
    const { market, known } = this.ghost, names = [...new Set(fills.map((f) => f.instrument))];
    for (const until = market.view.tick + ticks; this.next < plan.length; this.next++) {
      const at = plan[this.next]!;
      market.step(Math.min(at, until) - market.view.tick);
      if (market.view.tick < at) break;
      const worths = known.worths();
      for (const id of names) {
        const { bid, ask, last: px, auction } = market.view.quote(id);
        this.looked.set(`${at} ${id}`, { alone: auction ? auction.px || px : bid && ask ? (bid + ask) / 2 : px, half: !auction && bid && ask ? (ask - bid) / 2 : 0, worth: worths[this.place.get(id)!]! });
      }
    }
    return this.next >= plan.length ? 1 : (market.view.tick - plan[0]!) / (last - plan[0]!);
  }

  /** The questions, without their answers. */
  questions(part: Part): Question[] { return this.guess(part).map(({ id, asks, options }) => ({ id, asks, options })); }

  /** Everything there is to tell. What had not been measured yet is measured first. */
  report(part: Part): Xray {
    while (this.measure(Infinity) < 1);
    const { fills, orders } = this.broker.account(), met = this.met(fills), cost: Cost = { spread: 0, pushed: 0, drift: 0 }, against = new Map<Met['kind'], Against>();
    let gross = 0, moved = 0;
    const apart = { buy: { gap: 0, value: 0 }, sell: { gap: 0, value: 0 } };
    fills.forEach((f, i) => {
      const m = met[i]!, way = f.side === 'buy' ? 1 : -1, { half } = this.lookAt(f), result = (this.last(f.instrument) - f.px) * way * f.qty, spread = (m.came ? half : -half) * f.qty;
      cost.spread += spread;
      cost.pushed += (f.px - m.alone) * way * f.qty - spread;
      if (m.came) cost.drift += this.drift(f, orders[f.order - 1]!) * way * f.qty;
      gross += result;
      moved += (this.worthAt(f.instrument) - m.worth) * way * f.qty;
      const a = against.get(m.kind) ?? { kind: m.kind, fills: 0, qty: 0, value: 0, result: 0 };
      against.set(m.kind, { ...a, fills: a.fills + 1, qty: a.qty + f.qty, value: a.value + f.qty * f.px, result: a.result + result });
      const side = apart[f.side];
      side.gap += (m.worth - f.px) * way * f.qty;
      side.value += m.worth * f.qty;
    });
    const { regime, held, kind, storm, shock, wild } = this.known.weather();
    return {
      weather: { regime, held, kind, rough: Math.round(storm * 100) / 100, ...(shock ? { shock } : {}), ...(wild ? { rare: this.rare(wild) } : {}) },
      from: this.at(part.from), to: this.at(part.to), names: this.names(part), met, cost: { spread: Math.round(cost.spread), pushed: Math.round(cost.pushed), drift: Math.round(cost.drift) },
      answers: this.guess(part).map(({ id, right, because }) => ({ id, right, because })), lines: this.settled(part),
      against: [...against.values()].sort((a, b) => b.qty - a.qty),
      worth: { moved: Math.round(moved), price: gross - Math.round(moved), ...(apart.buy.value ? { bought: apart.buy.gap / apart.buy.value } : {}), ...(apart.sell.value ? { sold: apart.sell.gap / apart.sell.value } : {}) },
    };
  }

  /** One name's price beside its worth, from the start of the day. */
  traced(id: string, part: Part): Traced {
    const place = this.place.get(id), worth: number[] = [], price: Paise[] = [];
    if (place === undefined) throw new RangeError(`There is nothing to know of ${id}.`);
    const prints = this.market.view.trades(id, 0);
    let px = this.market.view.instruments[place]!.previousClose, n = 0;
    for (let i = 0; i < this.worths.length; i++) {
      for (; n < prints.length && prints[n]!.tick < i * EVERY; n++) px = prints[n]!.px;
      price.push(px);
      worth.push(Math.round(this.worths[i]![place]! * 10) / 10);
    }
    return { from: this.at(0), every: EVERY, price, worth, pulls: pullsOf(this.known.pulls(id)), ended: { price: this.last(id), worth: Math.round(this.worthAt(id) * 10) / 10 }, net: this.net(id, part), ...this.behind(id) };
  }

  /** The large orders in a name, and what was shown there and never meant. */
  private behind(id: string): Pick<Traced, 'large' | 'walls' | 'stops'> {
    const { tick } = this.market.view;
    if (this.sent?.tick !== tick) this.sent = { tick, all: this.known.orders() };
    const mine = this.sent.all.filter((o) => o.ticker === id), stops = mine.filter((o) => o.by === 'day' && o.kind === 'stop'), walls: Wall[] = [];
    // A wall is two orders or more sent at once on one side. The one order that is meant goes to the other.
    const sides = new Map<string, Sent[]>();
    for (const o of mine) if (o.by === 'spoofer' && o.kind === 'limit') { const key = `${o.tick} ${o.way}`, all = sides.get(key); if (all) all.push(o); else sides.set(key, [o]); }
    for (const all of sides.values()) if (all.length > 1) walls.push({ time: this.at(all[0]!.tick), until: this.at(Math.max(...all.map((o) => o.ended ?? tick))), side: all[0]!.way === 1 ? 'buy' : 'sell', qty: all.reduce((a, o) => a + o.qty, 0), px: all[0]!.px });
    return { large: this.known.plans().filter((p) => p.ticker === id && (p.done > 0 || p.before > 0)).map(largeOf).sort((a, b) => b.total - a.total), walls, stops: { set: stops.length, hit: stops.filter((o) => (o.filled ?? 0) > 0).length } };
  }

  private rare({ kind, tick, ticker, way }: NonNullable<Drawn['wild']>): NonNullable<Weather['rare']> {
    return { time: this.at(tick), ...(ticker === '*' ? {} : { instrument: ticker }), says: RARE[kind](`{${ticker}}`, way === 1) };
  }

  private guess(part: Part) {
    return guesses({
      names: this.names(part), told: this.told(part), net: (id) => this.known.flow(id, part.from, part.to), at: this.at, says: (id) => this.feed.news(0).find((h) => h.id === id)?.text,
      ends: (id) => ({ px: this.last(id), worth: this.worthAt(id), was: this.worths[Math.floor(part.from / EVERY)]![this.place.get(id)!]! }),
    });
  }

  private tickOf(time: number): Tick { return time - this.at(0); }
  private last(id: string): Paise { return this.market.view.quote(id).last; }
  private worthAt(id: string): number { return this.known.worths()[this.place.get(id)!]!; }
  private lookAt({ time, instrument }: Pick<Fill, 'time' | 'instrument'>): Look { return this.looked.get(`${this.tickOf(time)} ${instrument}`)!; }
  private net(id: string, { from, to }: Part): Record<Trader, number> { return this.known.flow(id, from, to); }

  /** How far the price went by itself while an order was on its way. A stop, a target and an order that waited at its price do so on purpose, so nothing is counted for them. */
  private drift(f: Fill, order: Order): number { return order.exit || order.request.trigger !== undefined ? 0 : this.lookAt(f).alone - this.lookAt({ time: order.time, instrument: f.instrument }).alone; }

  private met(fills: readonly Fill[]): Met[] {
    const prints = new Map(this.known.lines().map((l) => [l.id, this.at(l.tick)]));
    return this.known.met().map(({ kind, line, came }, i) => { const { alone, worth } = this.lookAt(fills[i]!); return { kind, came, alone, worth: Math.round(worth * 10) / 10, ...(line === undefined ? {} : { knew: prints.get(line) ?? this.at(0) }) }; });
  }

  /** What was traded, with the most money in it first, and after that what the session was about. */
  private names({ names }: Part): string[] {
    const value = new Map<string, number>();
    for (const f of this.broker.account().fills) value.set(f.instrument, (value.get(f.instrument) ?? 0) + f.px * f.qty);
    return [...new Set([...[...value].sort(([, a], [, b]) => b - a).map(([id]) => id), ...names])].filter((id) => this.place.has(id)).slice(0, NAMES);
  }
  private told(part: Part): Told[] { const names = this.names(part); return this.known.lines().filter((l) => l.tick >= part.from && l.tick < part.to && (!part.only || l.ticker === '*' || names.includes(l.ticker))); }

  /** What was said in the session. Lines of word of mouth that say one thing of one name are told as one. */
  private settled(part: Part): Settled[] {
    const out: Settled[] = [], quiet = new Map<string, Settled>(), stories = new Set<number>();
    for (const l of this.told(part)) {
      const time = this.at(l.tick), moves = l.story !== undefined && stories.has(l.story) ? 0 : l.moves, key = `${l.ticker} ${l.true}`, same = l.quiet ? quiet.get(key) : undefined;
      if (l.story !== undefined) stories.add(l.story);
      if (same) { same.until = time; same.many = (same.many ?? 1) + 1; same.moves = (1 + same.moves) * (1 + moves) - 1; continue; }
      const line: Settled = { ...(l.quiet ? {} : { id: l.id }), time, ...(l.ticker === '*' ? {} : { instrument: l.ticker }), source: sourceOf(l), way: l.way, moves, ...(l.true === undefined ? {} : { true: l.true }), ...(l.early ? { early: { from: this.at(l.early.from), qty: l.early.qty } } : {}) };
      if (l.quiet) quiet.set(key, line);
      out.push(line);
    }
    return out;
  }
}

/** What happened on a session that drew something rare. `up` is the way it pushed. */
const RARE: Record<NonNullable<Drawn['wild']>['kind'], (name: string, up: boolean) => string> = {
  mistake: (name, up) => `Somebody typed a nought too many in ${name}, and ${up ? 'bought all the way up' : 'sold all the way down'}. They traded it back over the next quarter of an hour.`,
  outside: () => 'News from outside that was on nobody’s calendar moved the whole market at once.',
  block: (name) => `Two large holders of ${name} met in the opening auction and passed a block between them, so a great deal traded and the price hardly knew.`,
  hoax: (name) => `A rumour about ${name} went round that had nothing behind it, and it was denied twenty minutes later.`,
  squeeze: (name) => `People who had sold ${name} without owning it all had to buy it back before the close, and chased their own price up.`,
  hole: (name) => `The makers of ${name} stepped back for a few minutes. The book was thin, and small orders moved the price.`,
  policy: () => 'The central bank moved its rate on a day when nobody was waiting for it.',
  fright: () => 'A fright ran through every company at once. Nothing was worth less for it.',
};
const WHO: Record<Plan['who']['kind'], string> = { 'foreign fund': 'Foreign fund', 'domestic fund': 'Domestic fund', insurer: 'Insurer', 'index fund': 'Index fund', 'quant fund': 'Quant fund', 'trading desk': 'Trading desk' };
/** Why an institution bought, and why it sold. */
const WHY: Record<Plan['why'], readonly [string, string]> = {
  risk: ['The world looked safer', 'The world looked riskier'], rotation: ['Moved here from another company', 'Moved on to another company'], 'monthly money': ['Savers’ money for the month had come in', 'Savers’ money had gone out'],
  dip: ['It had fallen, and they buy what falls', 'It had fallen'], profits: ['It had run', 'It had run, and they took some off'], cheap: ['Cheap against its own past', 'Cheap against its own past'], dear: ['Dear against its own past', 'Dear against its own past'],
  'money in and out': ['Savers put money into the index', 'Savers took money out of the index'], rebalance: ['The index gave it more weight', 'The index gave it less weight'], momentum: ['It had been rising', 'It had been falling'], stretched: ['It had fallen too far, too fast', 'It had run too far, too fast'],
};
function largeOf({ who, way, why, style, total, before, done, day, sessions, limit }: Plan): Large {
  const how = { steady: 'spread over the hours', patient: 'waited at the best price, and hurried only when it fell behind', level: `waited at ${limit === undefined ? 'one price' : rupees(limit)} with most of it hidden`, close: 'all of it in the closing auction' }[style];
  return { who: `${WHO[who.kind]} ${who.number}`, side: way === 1 ? 'buy' : 'sell', why: WHY[why][way === 1 ? 0 : 1], how, total, before, done, day, days: sessions };
}

/** Logarithms add up and percentages do not, so each part takes its share of the whole move. */
function pullsOf({ night, day }: { night: Pulls; day: Pulls }): Pull[] {
  const parts = (p: Pulls): Omit<Pull, 'night' | 'day'>[] => [...Object.keys(p.causes).map((cue) => ({ of: 'cue' as const, cue })), ...(['market', 'industry', 'company', 'fixtures', 'stories'] as const).map((of) => ({ of }))];
  const at = (p: Pulls, { of, cue }: Omit<Pull, 'night' | 'day'>): number => (of === 'cue' ? p.causes[cue as keyof Pulls['causes']] : p[of]), all = parts(night), whole = all.reduce((a, x) => a + at(night, x) + at(day, x), 0), by = Math.abs(whole) < 1e-9 ? 1 : Math.expm1(whole) / whole;
  return all.map((x) => ({ ...x, night: at(night, x) * by, day: at(day, x) * by })).filter((x) => x.night || x.day).sort((a, b) => Math.abs(b.night + b.day) - Math.abs(a.night + a.day));
}
