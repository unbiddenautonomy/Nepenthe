/**
 * A visitor's bets: which day is open, what happened, and how the visitor did against the forecasters. A bet is on the
 * temperature at 5:30 PM, and on rain in the day from 5:30 AM. It is kept on the visitor's own device.
 */
import { dayOf, openDay } from './days.ts';
import type { City, Today } from './pack.ts';

export interface Bet {
  day: number; city: string; temp: number;
  /** From 0 to 1, or null in a city whose rain is not graded. */
  rain: number | null;
  /** Whether the visitor had already looked at that evening's forecast for that city. Such a bet is not sent to the crowd. */
  saw: boolean;
  /** Once the site has it. */
  sent?: boolean;
}
/** `best` is the best of our own models. */
export const RIVALS = ['ai', 'physics', 'best'] as const;
export type Rival = (typeof RIVALS)[number];
type Said = Record<Rival, number | null>;
export interface Outcome { day: number; temp: number | null; rain: number | null; before: number | null; said: Said; half: number | null }
type Maybe = number | null | undefined;
const known = (x: Maybe): number | null => (x === undefined || x === null || Number.isNaN(x) ? null : x);

export const WARMEST = 55, COLDEST = -20;
/** Keeps only what is a bet, whatever was found on the device. */
export function readBets(text: string | null): Bet[] {
  try {
    const all = JSON.parse(text ?? '[]') as unknown;
    if (!Array.isArray(all)) return [];
    return all.filter((b): b is Bet => typeof b === 'object' && b !== null && Number.isInteger(b.day) && typeof b.city === 'string' && typeof b.temp === 'number' && b.temp >= COLDEST && b.temp <= WARMEST
      && (b.rain === null || (typeof b.rain === 'number' && b.rain >= 0 && b.rain <= 1)) && typeof b.saw === 'boolean' && (b.sent === undefined || typeof b.sent === 'boolean'));
  } catch { return []; }
}
/** One bet for each city and day. The first one stands, as a forecast's does: nobody changes theirs after seeing the others. */
export const placed = (bets: readonly Bet[], bet: Bet): Bet[] => (bets.some((b) => b.day === bet.day && b.city === bet.city) ? [...bets] : [...bets, bet]);

/** What each forecaster says of the evening that is open, from the newest run. Null when that run does not reach it. */
export function spoken(today: Today, city: number, now: number): { ahead: number; said: Said; half: number | null } | null {
  const ahead = openDay(now) - dayOf(today.run);
  if (ahead < 1 || ahead > 5) return null;
  const of = (name: Rival | 'half') => known(today.pm[name][city]?.[ahead - 1]);
  return { ahead, said: { ai: of('ai'), physics: of('physics'), best: of('best') }, half: of('half') };
}

/** What a city's whole history says of a day: the readings, and what was said of it a day ahead. */
export function outcomeOf(city: City, day: number): Outcome | null {
  const at = day - city.first, of = (name: string, i: number) => (i < 0 || i >= city.days ? null : known(city.column(name)[i]));
  if (at < 1 || at >= city.days) return null;
  return { day, temp: of('airport_pm', at), rain: of('rain', at), before: of('airport_pm', at - 1), said: { ai: of('ai_pm_1', at - 1), physics: of('physics_pm_1', at - 1), best: of('best_pm_1', at - 1) }, half: of('half_pm_1', at - 1) };
}

/** The last graded day, which every visit has at hand. */
export function lastOutcome(today: Today, city: number): Outcome | null {
  const last = today.last;
  if (!last) return null;
  const of = (name: Rival) => known(last.said[name][1][city]);
  return { day: dayOf(last.day), temp: known(last.airport[1][city]), rain: known(last.rain[city]), before: null, said: { ai: of('ai'), physics: of('physics'), best: of('best') }, half: null };
}

export type Player = 'you' | Rival | 'before';
export interface Score { days: number; miss: Record<Player, number> }
/** Average misses, in °C, over the days on which everyone had said something and the airport had a reading. `before` says that it will be as on the evening before. */
export function tally(played: readonly { temp: number; outcome: Outcome }[]): Score | null {
  const sum: Record<Player, number> = { you: 0, ai: 0, physics: 0, best: 0, before: 0 };
  let days = 0;
  for (const { temp, outcome: { temp: read, before, said } } of played) {
    if (read === null || before === null || said.ai === null || said.physics === null || said.best === null) continue;
    days++;
    for (const [who, x] of [['you', temp], ['before', before], ...RIVALS.map((r) => [r, said[r]!] as const)] as const) sum[who] += Math.abs(x - read);
  }
  if (!days) return null;
  for (const who of Object.keys(sum) as Player[]) sum[who] /= days;
  return { days, miss: sum };
}

/** Days from a city's past for a visitor to bet on: all that a grade needs is there, and any two are at least two weeks apart. */
export function oldDays(city: City, many: number, chance: () => number, apart = 14): Outcome[] {
  const fit: Outcome[] = [];
  for (let day = city.first + 1; day < city.first + city.days; day++) {
    const o = outcomeOf(city, day);
    if (o && o.temp !== null && o.before !== null && RIVALS.every((r) => o.said[r] !== null)) fit.push(o);
  }
  const out: Outcome[] = [];
  while (out.length < many && fit.length) {
    const [next] = fit.splice(Math.floor(chance() * fit.length), 1);
    if (out.every((o) => Math.abs(o.day - next!.day) >= apart)) out.push(next!);
  }
  return out;
}
