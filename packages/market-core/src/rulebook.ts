import causes from '../rulebook/cues.json' with { type: 'json' };
import rulebook from '../rulebook/rulebook.json' with { type: 'json' };
import universe from '../rulebook/universe.json' with { type: 'json' };
import { BUDGET_AT, POLICY_AT, tradingDay, type Day } from './calendar.ts';
import type { Paise, Tick } from './units.ts';

/**
 * The exchange's rules and the companies it lists, read from the data files in `rulebook/`. Rates and hours are looked
 * up here and written nowhere else in the code. Where each came from is in `rulebook/sources.json`.
 */
export const paise = (rupees: number): Paise => Math.round(rupees * 100);

const secondsOf = (time: string): number => { const [h, m, s = 0] = time.split(':').map(Number) as [number, number, number?]; return h * 3600 + m * 60 + s; };
const { sessions, intraday, derivatives, charges } = rulebook, OPENS = secondsOf(sessions.preOpen.opens);
/** The tick on which a time of day falls, as `15:30`. A tick is a second, and the first is the start of the pre-open. */
export const tickAt = (time: string): Tick => secondsOf(time) - OPENS;

const auction = (s: { limitOnly: string; closesFrom: string; closesBy: string; matches: string; ends: string }, opens: string) => ({
  opens: tickAt(opens), limitOnly: tickAt(s.limitOnly), closesFrom: tickAt(s.closesFrom), closesBy: tickAt(s.closesBy), matches: tickAt(s.matches), ends: tickAt(s.ends),
});
/** The day's hours, in ticks. */
export const HOURS = {
  preOpen: auction(sessions.preOpen, sessions.preOpen.opens),
  opens: tickAt(sessions.continuous.opens), closes: tickAt(sessions.continuous.closes),
  closing: auction(sessions.closing, sessions.closing.opens),
  /** The window whose average price the closing auction starts from. */
  reference: { from: tickAt(sessions.closing.referenceFrom), to: tickAt(sessions.closing.referenceTo) },
  /** The window whose average price settles contracts on their last day. */
  settlement: { from: tickAt(derivatives.settlesFrom), to: tickAt(derivatives.settlesTo) },
  derivativesClose: tickAt(sessions.derivatives.closes), expiringIndexCloses: tickAt(sessions.derivatives.expiringIndexCloses),
  /** When the central bank says its rate, on a day that has one. */
  policy: tickAt(POLICY_AT),
  /** When the budget speech begins. */
  budget: tickAt(BUDGET_AT),
  squareOff: { shares: tickAt(intraday.squareOff.shares), derivatives: tickAt(intraday.squareOff.derivatives) },
} as const;
export const DAY_TICKS: Tick = tickAt(sessions.closing.ends);
/** How far from its reference price the closing auction may trade, as a fraction. */
export const CLOSING_BAND = sessions.closing.band;

export type TickRule = keyof typeof rulebook.ticks & ('shares' | 'indexFutures' | 'options');
/** The smallest step of a price. The exchange sets it once a month by the last close of the month before, so it holds all day. */
export function tickSize(rule: TickRule, price: Paise): Paise {
  const row = rulebook.ticks[rule].find((r) => r.below === null || price < paise(r.below))!;
  return paise(row.tick);
}

export interface Company {
  readonly id: string; readonly name: string; readonly industry: string;
  /** Share of the main index, in percent. */
  readonly weight: number;
  /** Where it closed on the day the levels are from, and where every world's prices pass. */
  readonly level: Paise;
  /** One day's movement, as a fraction. */
  readonly volatility: number;
  /** How far it goes for one percent of the whole market. Part is noise, and `world/settings.ts` says how far it is trusted. */
  readonly beta: number;
  /** Rupees that change hands in a usual day. */
  readonly turnover: number;
  /** Of a future's worth, to carry it overnight. */
  readonly margin: number;
  readonly lots: Readonly<Record<string, number>>;
}
/** The session at whose close every company stood at its `level`. */
export const LEVELS_ON: Day = universe.levelsOn;
export const COMPANIES: readonly Company[] = universe.companies.map((c) => ({ ...c, level: paise(c.level), turnover: c.turnover * 1e7 }));

/** How closely the companies of an industry move once the whole market is left out. */
export const TOGETHER: Readonly<Record<string, number>> = universe.together;

export type CueId = 'us' | 'crude' | 'rupee' | 'rates' | 'metals' | 'rural' | 'flows';
/** Something outside the market that moves it. */
export interface CueListed {
  readonly id: CueId; readonly name: string;
  /** In plain words, and what people in the market expect when it goes up. */
  readonly what: string; readonly rises: string;
  readonly unit: 'points' | 'dollars' | 'rupees' | 'percent' | 'gauge' | 'crore';
  readonly digits: number;
  /** Where it stood on the day the companies' levels are from. */
  readonly level: number;
  /** A gauge of the simulation's own, and nothing anyone could look up elsewhere. */
  readonly own: boolean;
}
export const CUES: readonly CueListed[] = causes.cues.map(({ id, name, what, rises, unit, digits, level, own }) => ({ id: id as CueId, name, what, rises, unit: unit as CueListed['unit'], digits, level, own: own === true }));

export interface Index { readonly id: string; readonly name: string; readonly level: Paise; /** Members, by place in `COMPANIES`. */ readonly of: readonly number[] }
export const INDICES: readonly Index[] = universe.indices.map(({ id, name, level, of }) => ({
  id, name, level: paise(level), of: COMPANIES.flatMap((c, i) => (of === 'all' || of.includes(c.id) ? [i] : [])),
}));

/** Shares in one contract of a company or index, by the month it expires. A month past the last one listed keeps its lot. */
export function lotSize(id: string, month: string): number {
  const lots = COMPANIES.find((c) => c.id === id)?.lots ?? (derivatives.lots as Record<string, Record<string, number>>)[id];
  if (!lots) throw new RangeError(`There are no contracts on ${id}`);
  const months = Object.keys(lots).sort();
  return lots[months.findLast((m) => m <= month) ?? months[0]!]!;
}
/** The least share of an order that may show in the book. */
export const DISCLOSED_LEAST = rulebook.orders.disclosedLeast;
/** The most one order may carry, or no limit when the exchange's is not known. */
export const freezeQty = (id: string): number => (rulebook.freeze.most as Record<string, number>)[id] ?? Infinity;

export type Product = keyof typeof charges.products;
export const CHARGES = charges;
export const MARGINS = rulebook.margins;
export const LEVERAGE = intraday.leverage;
/** When brokers close what was bought or sold on leverage for the day. */
export const SQUARE_OFF: Tick = tickAt(intraday.squareOff.shares);

export interface Halt { /** The index's move from yesterday's close, as a fraction. */ move: number; /** Ticks to wait, or the rest of the day. */ ticks: number | 'day'; /** Ticks of pre-open auction after it. */ auction: number }
/** What the exchange does when the index has moved this far at this time. Nothing, when the rule asks for nothing. */
export function haltFor(move: number, tick: Tick): Halt | undefined {
  const { levels, preOpenMinutes } = rulebook.breakers;
  // A move of exactly a tenth can come out a hair under it.
  const level = levels.findLast((l) => Math.abs(move) > l.move - 1e-9);
  if (!level) return undefined;
  const halt = level.halts.find((h) => tick < tickAt(h.before));
  if (halt) return { move: level.move, ticks: halt.minutes * 60, auction: preOpenMinutes * 60 };
  return level.after === 'day' ? { move: level.move, ticks: 'day', auction: 0 } : undefined;
}

export const MOVING_BAND = rulebook.movingBand;
/** How far a stock's band moves on its nth widening, and the ticks it waits first. The last step repeats. */
export function bandStep(n: number, tick: Tick): { widens: number; wait: Tick } {
  const step = MOVING_BAND.steps[Math.min(n, MOVING_BAND.steps.length - 1)]!;
  return { widens: step.widens, wait: 60 * (tick >= HOURS.closes - 1800 ? step.waitInLastHalfHour : step.waitMinutes) };
}

/** The session whose close sets a day's tick sizes: the last of the month before. */
export const tickSizeDay = (day: Day): Day => tradingDay(`${day.slice(0, 7)}-01`, -1);
