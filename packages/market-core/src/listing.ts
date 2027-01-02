import type { Day } from './calendar.ts';
import { freeze } from './copy.ts';
import { COMPANIES, MOVING_BAND } from './rulebook.ts';
import type { Paise, Ticker } from './units.ts';
import type { Event } from './world/fixtures.ts';
import type { Program } from './world/institutions.ts';
import { closeOf, tickOn } from './world/history.ts';
import { LOADS } from './world/loads.ts';
import type { Plan } from './world/tides.ts';
import type { Wild } from './world/wildcards.ts';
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
  /** How far it usually moves between the open and the close of such a day. The rest comes overnight. */
  readonly dayMove: number;
  /** Rupees that usually change hands on a day like this one. */
  readonly turnover: number;
  /** Yesterday's close. */
  readonly close: Paise;
  /** The smallest step of a price today. */
  readonly tick: Paise;
}

/** The nearest price on the tick, no lower or no higher than asked. */
export const onTick = (px: number, tick: Paise, round: (x: number) => number = Math.round): Paise => round(px / tick) * tick;

/** What trades on a day of a world, and what its prices will follow. Naming some companies lists only those, which the tests and the tuning tools do. `closes` are those of the session before, when it has been traded. */
export function listFor(world: World, date: Day, only?: readonly Ticker[], closes?: readonly Paise[]): { listed: readonly Listed[]; events: readonly Event[]; plan: Plan; /** The institutions' orders, each with its company's place in this list. */ programs: readonly Program[]; /** The rare event of the day, by its company's place in this list. */ wild?: Wild } {
  const place = world.placeOf(date), session = world.session(place), { storm, mild, stirs, storms, tight, market, causes, industries, own, busy } = session;
  if (place === 0) throw new RangeError(`There is no session before ${date}`);
  const at = only ? only.map((id) => { const i = COMPANIES.findIndex((c) => c.id === id); if (i < 0) throw new RangeError(`There is no company ${id}`); return i; }) : COMPANIES.map((_, i) => i);
  return freeze({
    listed: at.map((i) => {
      const { id, name, industry, weight, level, volatility, turnover } = COMPANIES[i]!, close = closes ? onTick(closes[i]!, tickOn(world, place, i)) : closeOf(world, place - 1, i);
      return { id, name, industry, weight, share: weight * close / level, volatility: volatility * storm, dayMove: volatility * storms[i]! * Math.sqrt(LOADS[i]!.day), turnover: turnover * busy[i]!, close, tick: tickOn(world, place, i) };
    }),
    // The calendar's events name companies by their place in this list, and those that are not on it fall away.
    events: session.events.flatMap((e): Event[] => { const company = at.indexOf(e.company); return e.company >= 0 && company < 0 ? [] : [{ ...e, company, moves: e.moves.flatMap((m) => { const to = at.indexOf(m.company); return to < 0 ? [] : [{ ...m, company: to }]; }) }]; }),
    programs: world.institutions.on(place).flatMap((p) => { const company = at.indexOf(p.company); return company < 0 ? [] : [{ ...p, company }]; }),
    ...(session.wild && (session.wild.company < 0 || at.includes(session.wild.company)) ? { wild: { ...session.wild, company: at.indexOf(session.wild.company) } } : {}),
    plan: { seed: `${world.seed} ${date}`, storm, mild, tight, market, causes, jumps: session.events.flatMap(({ cause, tick, wild = false }) => (cause ? [{ ...cause, tick, wild }] : [])), industries, companies: at.map((i) => ({ at: i, opens: world.worth(i, place, 'opens'), own: own[i]!, stir: stirs[i]! })) },
  });
}

/** The first band of the day, a tenth either side of yesterday's close. */
export const firstBand = ({ close, tick }: Listed): [Paise, Paise] => [onTick(close * (1 - MOVING_BAND.start), tick, Math.ceil), onTick(close * (1 + MOVING_BAND.start), tick, Math.floor)];
