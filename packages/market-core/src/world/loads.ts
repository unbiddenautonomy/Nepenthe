import { COMPANIES, CUES, TOGETHER } from '../rulebook.ts';
import { MARKET_LOADS, MARKET_OWN, spreadOf } from './causes.ts';
import { CAUSES, WORLD } from './settings.ts';

export const INDUSTRIES: readonly string[] = [...new Set(COMPANIES.map((c) => c.industry))];

/**
 * How far a company goes, as a logarithm, for one usual day of the market, of each outside cause by itself, of its industry and of its own.
 * The causes also move the market, and it follows that as well. Together they add up to its daily variance.
 */
export interface Load {
  readonly industry: number; readonly market: number; readonly causes: readonly number[]; readonly shared: number; readonly own: number;
  /** Share of its variance that comes between the open and the close. */
  readonly day: number;
}
const parts = COMPANIES.map(({ id, beta, volatility, industry }) => {
  const market = (beta + (1 - beta) * WORLD.betaPull) * WORLD.market, causes = CUES.map((c) => volatility * (CAUSES[c.id].companies[id] ?? CAUSES[c.id].industries[industry] ?? 0));
  const outside = spreadOf(causes.map((c, k) => c + market * MARKET_LOADS[k]!)), own = market * market;
  const rest = volatility * volatility - outside.whole - own * (MARKET_OWN.night * MARKET_OWN.night + MARKET_OWN.day * MARKET_OWN.day);
  if (rest <= 0) throw new RangeError(`${id} moves less than its share of the market and the causes`);
  const day = outside.day + own * MARKET_OWN.day * MARKET_OWN.day + rest * (1 - WORLD.overnight.rest), night = outside.night + own * MARKET_OWN.night * MARKET_OWN.night + rest * WORLD.overnight.rest;
  return { industry, volatility, market, causes, rest, day: day / (day + night) };
});
/** The share of the rest that an industry's companies have in common, so that they move together as closely as real ones do. The causes they share do part of it. */
const COMMON = INDUSTRIES.map((name) => {
  const of = parts.filter((p) => p.industry === name), pairs = of.flatMap((a, i) => of.slice(i + 1).map((b) => {
    const left = (p: typeof a) => p.rest + spreadOf(p.causes).whole, linked = spreadOf(a.causes.map((x, k) => x + b.causes[k]!)).whole - spreadOf(a.causes).whole - spreadOf(b.causes).whole;
    return ((TOGETHER[name] ?? 0) * Math.sqrt(left(a) * left(b)) - linked / 2) / Math.sqrt(a.rest * b.rest);
  })), [least, most] = WORLD.industry;
  return Math.max(least, Math.min(most, pairs.reduce((a, b) => a + b, 0) / Math.max(1, pairs.length)));
});
export const LOADS: readonly Load[] = parts.map(({ industry, market, causes, rest, day }) => {
  const at = INDUSTRIES.indexOf(industry), common = COMMON[at]!;
  return { industry: at, market, causes, shared: Math.sqrt(common * rest), own: Math.sqrt((1 - common) * rest), day };
});

/** Moves of everything that a company follows, in usual days of each. `market` is the part that no cause explains. */
export interface Moves { readonly market: number; readonly causes: readonly number[]; readonly industries: readonly number[]; readonly own: readonly number[] }

/** How far one cause takes a company, as a logarithm, through the market and by itself. Shares follow the market more closely when it is `tight`. */
export const byCause = (load: Load, cause: number, tight: number): number => load.causes[cause]! + load.market * tight * MARKET_LOADS[cause]!;
/** How far a company goes with all of it, as a logarithm. */
export function moveOf(company: number, { market, causes, industries, own }: Moves, tight: number): number {
  const load = LOADS[company]!;
  let sum = load.market * market + load.shared * industries[load.industry]! + load.own * own[company]!;
  for (let k = 0; k < causes.length; k++) sum += byCause(load, k, tight) * causes[k]!;
  return sum;
}

/** How rough a day is for a company, when the market, its industry and its own affairs are each so rough. */
export function roughnessOf(company: number, storm: number, mild: number, stir: number): number {
  const { shared, own } = LOADS[company]!, { volatility } = COMPANIES[company]!, all = volatility * volatility, [a, b] = [shared * shared / all, own * own / all];
  return Math.sqrt((1 - a - b) * storm * storm + a * mild * mild + b * stir * stir);
}
