import { COMPANIES } from '../rulebook.ts';
import { WORLD } from './settings.ts';

export const INDUSTRIES: readonly string[] = [...new Set(COMPANIES.map((c) => c.industry))];

/** How far a company goes, as a logarithm, for one usual day of the market, of its industry and of its own. Their squares add up to its daily variance. */
export interface Load { readonly industry: number; readonly market: number; readonly shared: number; readonly own: number }
export const LOADS: readonly Load[] = COMPANIES.map(({ id, beta, volatility, industry }) => {
  const market = (beta + (1 - beta) * WORLD.betaPull) * WORLD.market, rest = volatility * volatility - market * market;
  if (rest <= 0) throw new RangeError(`${id} moves less than its share of the market`);
  return { industry: INDUSTRIES.indexOf(industry), market, shared: Math.sqrt(WORLD.industry * rest), own: Math.sqrt((1 - WORLD.industry) * rest) };
});
