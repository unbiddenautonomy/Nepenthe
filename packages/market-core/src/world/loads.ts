import { COMPANIES, CUES } from '../rulebook.ts';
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
export const LOADS: readonly Load[] = COMPANIES.map(({ id, beta, volatility, industry }) => {
  const market = (beta + (1 - beta) * WORLD.betaPull) * WORLD.market, causes = CUES.map((c) => volatility * (CAUSES[c.id].companies[id] ?? CAUSES[c.id].industries[industry] ?? 0));
  const outside = spreadOf(causes.map((c, k) => c + market * MARKET_LOADS[k]!)), own = market * market;
  const rest = volatility * volatility - outside.whole - own * (MARKET_OWN.night * MARKET_OWN.night + MARKET_OWN.day * MARKET_OWN.day);
  if (rest <= 0) throw new RangeError(`${id} moves less than its share of the market and the causes`);
  const day = outside.day + own * MARKET_OWN.day * MARKET_OWN.day + rest * (1 - WORLD.overnight), night = outside.night + own * MARKET_OWN.night * MARKET_OWN.night + rest * WORLD.overnight;
  return { industry: INDUSTRIES.indexOf(industry), market, causes, shared: Math.sqrt(WORLD.industry * rest), own: Math.sqrt((1 - WORLD.industry) * rest), day: day / (day + night) };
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
