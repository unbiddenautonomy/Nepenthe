import type { DayState } from './day.ts';
import type { Market } from './public.ts';

/** The whole of a market, hidden parts included. The build rules keep it to the day runner, the ghost, hidden.ts and xray.ts. */
export interface Insides { state: DayState; /** Lets a second handle open the same insides. */ share(handle: Market, insides: Insides): void }
const insides = new WeakMap<Market, Insides>();
export const keep = (market: Market, inside: Insides): void => { insides.set(market, inside); };
export function open(market: Market): Insides {
  const inside = insides.get(market);
  if (!inside) throw new Error('That is not a market this package made');
  return inside;
}
