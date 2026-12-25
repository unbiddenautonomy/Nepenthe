import type { Day } from './calendar.ts';
import { freeze } from './copy.ts';
import { COMPANIES, MOVING_BAND, tickSize, type Company } from './rulebook.ts';
import type { Paise, Ticker } from './units.ts';

/** An instrument as the exchange lists it for one day. */
export interface Listed {
  readonly id: Ticker; readonly name: string; readonly industry: string;
  /** Share of the main index, in percent. */
  readonly weight: number;
  /** One day's usual movement, as a fraction. */
  readonly volatility: number;
  /** Rupees that change hands in a usual day. */
  readonly turnover: number;
  /** Yesterday's close. */
  readonly close: Paise;
  /** The smallest step of a price today. */
  readonly tick: Paise;
}

/** The close of a company on the last session before a day. Until the world's path is built it is where the company starts. */
const closeBefore = (company: Company, _day: Day): Paise => company.level;

/** The nearest price on the tick, no lower or no higher than asked. */
export const onTick = (px: number, tick: Paise, round: (x: number) => number = Math.round): Paise => round(px / tick) * tick;

/** What trades today. Naming some companies lists only those, which the tests and the tuning tools do. */
export function listFor(day: Day, only?: readonly Ticker[]): readonly Listed[] {
  const companies = only ? only.map((id) => { const c = COMPANIES.find((x) => x.id === id); if (!c) throw new RangeError(`There is no company ${id}`); return c; }) : COMPANIES;
  return freeze(companies.map((c) => {
    const { id, name, industry, weight, volatility, turnover } = c, close = closeBefore(c, day), tick = tickSize('shares', close);
    return { id, name, industry, weight, volatility, turnover, close: onTick(close, tick), tick };
  }));
}

/** The first band of the day, a tenth either side of yesterday's close. */
export const firstBand = ({ close, tick }: Listed): [Paise, Paise] => [onTick(close * (1 - MOVING_BAND.start), tick, Math.ceil), onTick(close * (1 + MOVING_BAND.start), tick, Math.floor)];
