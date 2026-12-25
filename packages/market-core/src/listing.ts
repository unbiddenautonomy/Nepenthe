import type { Day } from './calendar.ts';
import { freeze } from './copy.ts';
import { COMPANIES, MOVING_BAND } from './rulebook.ts';
import type { Paise, Ticker } from './units.ts';
import { closeOf, tickOn } from './world/history.ts';
import type { Plan } from './world/tides.ts';
import type { World } from './world/world.ts';

/** An instrument as the exchange lists it for one day. */
export interface Listed {
  readonly id: Ticker; readonly name: string; readonly industry: string;
  /** Share of the main index on the day the levels are from, in percent. */
  readonly weight: number;
  /** Its share of the main index at yesterday's close. The index holds the same shares every day, so a company that has risen counts for more. */
  readonly share: number;
  /** How far it usually moves on a day as rough as this one, as a fraction. */
  readonly volatility: number;
  /** Rupees that usually change hands on a day like this one. */
  readonly turnover: number;
  /** Yesterday's close. */
  readonly close: Paise;
  /** The smallest step of a price today. */
  readonly tick: Paise;
}

/** The nearest price on the tick, no lower or no higher than asked. */
export const onTick = (px: number, tick: Paise, round: (x: number) => number = Math.round): Paise => round(px / tick) * tick;

/** What trades on a day of a world, and what its prices will follow. Naming some companies lists only those, which the tests and the tuning tools do. */
export function listFor(world: World, date: Day, only?: readonly Ticker[]): { listed: readonly Listed[]; plan: Plan } {
  const place = world.placeOf(date), { storm, market, industries, own, busy } = world.session(place);
  if (place === 0) throw new RangeError(`There is no session before ${date}`);
  const at = only ? only.map((id) => { const i = COMPANIES.findIndex((c) => c.id === id); if (i < 0) throw new RangeError(`There is no company ${id}`); return i; }) : COMPANIES.map((_, i) => i);
  return freeze({
    listed: at.map((i) => {
      const { id, name, industry, weight, level, volatility, turnover } = COMPANIES[i]!, close = closeOf(world, place - 1, i);
      return { id, name, industry, weight, share: weight * close / level, volatility: volatility * storm, turnover: turnover * busy[i]!, close, tick: tickOn(world, place, i) };
    }),
    plan: { seed: `${world.seed} ${date}`, storm, market, industries, companies: at.map((i) => ({ at: i, opens: world.worth(i, place, 'opens'), own: own[i]! })) },
  });
}

/** The first band of the day, a tenth either side of yesterday's close. */
export const firstBand = ({ close, tick }: Listed): [Paise, Paise] => [onTick(close * (1 - MOVING_BAND.start), tick, Math.ceil), onTick(close * (1 + MOVING_BAND.start), tick, Math.floor)];
