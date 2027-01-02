import type { Account, Order } from '../contract/broker.ts';
import type { Paise, Print, Time } from '../contract/feed.ts';
import { wayOf } from './plan.ts';

/**
 * The scorecard of a session, worked out from the account and the tape alone, so any feed and any broker can fill it. A trade
 * runs from the first share held in a name to the last. One that is still open is counted as if it closed now, at the last price.
 */

/** The last price of each second in which a name traded, in order. */
export type Seconds = readonly (readonly [time: Time, px: Paise])[];
export function secondsOf(prints: readonly Print[]): Seconds {
  const out: [Time, Paise][] = [];
  for (const { time, px } of prints) { const last = out.at(-1); if (last?.[0] === time) last[1] = px; else out.push([time, px]); }
  return out;
}

export interface Leg { time: Time; way: 1 | -1; qty: number; px: Paise; /** Its share of what its order cost. */ charges: number; order: number }
export interface Trip {
  instrument: string;
  /** 1 when it was bought first, and -1 when it was sold short. */
  way: 1 | -1;
  from: Time; to: Time;
  /** Not closed yet. */
  still: boolean;
  /** The most shares it held. */
  qty: number;
  /** What it cost to get in, and what it left at, each share on average. */
  entry: number; exit: number;
  /** Profit before charges, what it was charged, and what is left. */
  gross: Paise; charges: number; net: number;
  /** Whether a stop ever stood under it, and what it would have lost at the first one. */
  stop: boolean; risk?: Paise;
  /** The best and the worst its profit stood at while it was open, before charges. */
  best: Paise; worst: Paise;
  legs: Leg[];
}

type Open = Pick<Trip, 'instrument' | 'way' | 'legs'>;
/** Cuts a session's fills into trades. A fill that turns a position round ends one and begins the next. */
function cut(account: Account, opens: Time): Open[] {
  const orders = new Map(account.orders.map((o) => [o.id, o])), open = new Map<string, { trip: Open; held: number }>(), all: Open[] = [];
  let spare = account.funds.charges.total;
  // Shares from before are this session's from its first moment, at what they stood at then. Their cost belongs to the days it was paid on.
  for (const { instrument, qty, px } of account.carried ?? []) { const trip: Open = { instrument, way: 1, legs: [{ time: opens, way: 1, qty, px, charges: 0, order: 0 }] }; all.push(trip); open.set(instrument, { trip, held: qty }); }
  for (const f of account.fills) {
    const o = orders.get(f.order), whole = o && o.filled ? (o.charges ?? 0) * f.px * f.qty / (o.average * o.filled) : 0, way = wayOf(f.side);
    spare -= whole;
    for (let left = f.qty; left > 0;) {
      const now = open.get(f.instrument), closes = now && now.trip.way !== way, qty = closes ? Math.min(left, now.held) : left, leg: Leg = { time: f.time, way, qty, px: f.px, charges: whole * qty / f.qty, order: f.order };
      left -= qty;
      if (!now) { const trip: Open = { instrument: f.instrument, way, legs: [leg] }; all.push(trip); open.set(f.instrument, { trip, held: qty }); continue; }
      now.trip.legs.push(leg);
      now.held += closes ? -qty : qty;
      if (!now.held) open.delete(f.instrument);
    }
  }
  // The day's charges are rounded once and an order's by themselves, and moving shares between products is charged to no order.
  const last = all.at(-1)?.legs.at(-1);
  if (last) last.charges += spare;
  return all;
}

/** The first stop that stood under a trade. One sent with the order that opened it is as good as one put there after. */
function stopOf({ instrument, way, legs }: Open, to: Time, entry: number, orders: readonly Order[]): number | undefined {
  const first = orders.find((o) => o.id === legs[0]!.order), sent = first?.request.exits;
  if (sent?.stop !== undefined) return sent.stop;
  if (sent?.trail !== undefined) return entry - way * sent.trail;
  const stood = orders.find((o) => o.request.instrument === instrument && wayOf(o.request.side) === -way && (o.exit === 'stop' || (!o.exit && o.request.trigger !== undefined)) && o.time >= (first?.time ?? 0) && o.time <= to);
  return stood && (stood.first ?? stood.request.trigger);
}

const sum = (all: readonly number[]): number => all.reduce((a, b) => a + b, 0);
/** Every trade of the session, the oldest first. `prices` holds each name's from its first fill to now. */
/** `opens` is when the session began. */
export function tripsOf(account: Account, prices: ReadonlyMap<string, Seconds>, now: Time, opens: Time = 0): Trip[] {
  return cut(account, opens).map(({ instrument, way, legs }): Trip => {
    const ins = legs.filter((l) => l.way === way), outs = legs.filter((l) => l.way !== way), shares = (all: Leg[]) => sum(all.map((l) => l.qty)), value = (all: Leg[]) => sum(all.map((l) => l.qty * l.px));
    const left = shares(ins) - shares(outs), last = account.positions.find((p) => p.instrument === instrument)?.last ?? legs.at(-1)!.px, still = left > 0, from = legs[0]!.time, to = still ? now : legs.at(-1)!.time;
    const entry = value(ins) / shares(ins), gross = way * (value(outs) + left * last - value(ins)), charges = sum(legs.map((l) => l.charges)), at = stopOf({ instrument, way, legs }, to, entry, account.orders);
    let held = 0, cash = 0, most = 0, best = Math.max(0, gross), worst = Math.min(0, gross), next = 0;
    for (const [time, px] of prices.get(instrument) ?? []) {
      if (time < from) continue;
      if (time > to) break;
      for (; next < legs.length && legs[next]!.time <= time; next++) { const l = legs[next]!; held += l.way * l.qty; cash -= l.way * l.qty * l.px; most = Math.max(most, Math.abs(held)); }
      const profit = cash + held * px;
      best = Math.max(best, profit);
      worst = Math.min(worst, profit);
    }
    for (; next < legs.length; next++) { held += legs[next]!.way * legs[next]!.qty; most = Math.max(most, Math.abs(held)); }
    const risk = at === undefined ? 0 : Math.round((entry - at) * way * most);
    return { instrument, way, from, to, still, qty: most, entry, exit: (value(outs) + left * last) / shares(ins), gross, charges, net: gross - charges, stop: at !== undefined, ...(risk > 0 ? { risk } : {}), best, worst, legs };
  });
}

/** What the account was worth at the end of each second in which it changed, after charges. */
export function worthOver(account: Account, trips: readonly Trip[], prices: ReadonlyMap<string, Seconds>, now: Time): [Time, number][] {
  const legs = trips.flatMap((t) => t.legs.map((l) => ({ ...l, instrument: t.instrument }))).sort((a, b) => a.time - b.time), from = legs[0]?.time;
  if (from === undefined) return [];
  const ticks = [...prices].flatMap(([instrument, all]) => all.filter(([t]) => t >= from && t <= now).map(([time, px]) => ({ time, px, instrument }))).sort((a, b) => a.time - b.time), last = new Map<string, Paise>(), held = new Map<string, number>(), out: [Time, number][] = [[from, account.funds.start]];
  let cash = account.funds.start, l = 0, p = 0;
  while (l < legs.length || p < ticks.length) {
    const time = Math.min(legs[l]?.time ?? Infinity, ticks[p]?.time ?? Infinity);
    for (; legs[l]?.time === time; l++) { const x = legs[l]!; cash -= x.way * x.qty * x.px + x.charges; held.set(x.instrument, (held.get(x.instrument) ?? 0) + x.way * x.qty); last.set(x.instrument, x.px); }
    for (; ticks[p]?.time === time; p++) last.set(ticks[p]!.instrument, ticks[p]!.px);
    let worth = cash;
    for (const [id, qty] of held) worth += qty * last.get(id)!;
    out.push([time, worth]);
  }
  return out;
}

/** An average, and how many cases it is of. */
export interface Mean { of: number; cases: number }
/** Fewer cases than this say little, and every rate and average says so. */
export const ENOUGH = 30;
const mean = (all: readonly number[]): Mean | undefined => (all.length ? { of: sum(all) / all.length, cases: all.length } : undefined);

export interface Score {
  trips: Trip[];
  /** After charges, before them, and the charges. */
  net: Paise; gross: Paise; charges: Paise;
  /** Charges as a share of what the winning trades made before them. */
  costs?: number;
  /** Trades that made money after charges. */
  wins: number;
  /** What the winners made for each rupee that the losers lost. Nothing when there is no loser to count against. */
  factor?: number;
  /** What a trade makes on average, and the same in units of what was risked. Only trades with a stop have those. */
  each?: Mean; units?: Mean;
  win?: Mean; loss?: Mean;
  /** The furthest the account fell from its highest point, how long it stood below one, and out of how long. */
  drawdown: { most: number; under: number; of: number };
  /** The trade that lost the most, after charges. */
  largest?: Trip;
  stops: number;
  /** How much was kept of the best that the trades stood at, out of how much, and in how many of them. */
  kept?: { share: number; best: Paise; cases: number };
  /** The worst open loss of any trade. */
  heat: Paise;
  /** Seconds that winners and losers were held for. */
  held: { winners?: Mean; losers?: Mean };
  /** What the account was worth, from the first fill on. */
  path: [Time, number][];
}

export function scoreOf(account: Account, prices: ReadonlyMap<string, Seconds>, now: Time, opens: Time = 0): Score {
  const trips = tripsOf(account, prices, now, opens), won = trips.filter((t) => t.net > 0), lost = trips.filter((t) => t.net <= 0), { charges: { total: charges }, worth, start } = account.funds, gross = worth - start + charges;
  const made = sum(trips.map((t) => Math.max(0, t.gross))), losses = -sum(lost.map((t) => t.net)), risked = trips.flatMap((t) => (t.risk ? [t.net / t.risk] : [])), up = trips.filter((t) => t.best > 0), best = sum(up.map((t) => t.best));
  const path = worthOver(account, trips, prices, now), out = <K extends string, V>(key: K, value: V | undefined) => (value === undefined ? {} : { [key]: value }) as { [k in K]?: V };
  let peak = account.funds.start, most = 0, under = 0;
  path.forEach(([time, worth], i) => { peak = Math.max(peak, worth); most = Math.max(most, peak - worth); if (worth < peak) under += (path[i + 1]?.[0] ?? now) - time; });
  return {
    trips, net: gross - charges, gross, charges, wins: won.length, stops: trips.filter((t) => t.stop).length, heat: Math.min(0, ...trips.map((t) => t.worst)),
    ...out('costs', made > 0 ? charges / made : undefined), ...out('factor', losses > 0 ? sum(won.map((t) => t.net)) / losses : undefined),
    ...out('each', mean(trips.map((t) => t.net))), ...out('units', mean(risked)), ...out('win', mean(won.map((t) => t.net))), ...out('loss', mean(lost.map((t) => t.net))),
    path, drawdown: { most, under, of: path.length ? now - path[0]![0] : 0 }, ...out('largest', lost.length ? lost.reduce((a, t) => (t.net < a.net ? t : a)) : undefined),
    ...out('kept', up.length ? { share: Math.max(0, sum(up.map((t) => t.gross))) / best, best, cases: up.length } : undefined),
    held: { ...out('winners', mean(won.map((t) => t.to - t.from))), ...out('losers', mean(lost.map((t) => t.to - t.from))) },
  };
}
