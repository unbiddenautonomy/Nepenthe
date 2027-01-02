import calendar from '../rulebook/calendar.json' with { type: 'json' };
import rulebook from '../rulebook/rulebook.json' with { type: 'json' };

/** A calendar date in India, as `2026-12-24`. The market never asks the device what day it is. */
export type Day = string;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const EXPIRY = WEEKDAYS.indexOf(rulebook.derivatives.expiryWeekday);
const shut = new Set(Object.values(calendar.holidays).flatMap((y) => y.days)), openWeekends = new Set(calendar.openWeekends.days);

/** Days since 1 March of year 0, which puts a leap day at the end of its year. */
export function dayNumber(day: Day): number {
  const parts = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day), [y, m, d] = parts ? parts.slice(1).map(Number) as [number, number, number] : [0, 0, 0];
  const month = (m + 9) % 12, year = m > 2 ? y : y - 1;
  const n = year * 365 + Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400) + Math.floor((month * 153 + 2) / 5) + d - 1;
  if (!parts || dayOf(n) !== day) throw new RangeError(`There is no day ${day}`);
  return n;
}

export function dayOf(n: number): Day {
  const era = Math.floor(n / 146_097), e = n - era * 146_097, y = Math.floor((e - Math.floor(e / 1460) + Math.floor(e / 36_524) - Math.floor(e / 146_096)) / 365);
  const left = e - (365 * y + Math.floor(y / 4) - Math.floor(y / 100)), month = Math.floor((5 * left + 2) / 153);
  const d = left - Math.floor((153 * month + 2) / 5) + 1, m = month < 10 ? month + 3 : month - 9, year = y + era * 400 + (m <= 2 ? 1 : 0);
  const two = (x: number) => String(x).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${two(m)}-${two(d)}`;
}

/** 0 for Monday to 6 for Sunday. */
export const weekday = (day: Day): number => (dayNumber(day) + 2) % 7;
export const shift = (day: Day, days: number): Day => dayOf(dayNumber(day) + days);
const monthOf = (day: Day): string => day.slice(0, 7);

/** The first day of the calendar. No session is asked for before it. */
export const CALENDAR_BEGINS: Day = `${Object.keys(calendar.holidays).sort()[0]!}-01-01`;

/** Whether the exchange holds a full session. Beyond the last year with a list of holidays, every weekday does. */
export const isTradingDay = (day: Day): boolean => openWeekends.has(day) || (weekday(day) < 5 && !shut.has(day));

/** The nearest session before a day, or after it. */
export function tradingDay(day: Day, way: 1 | -1): Day {
  let next = shift(day, way);
  while (!isTradingDay(next)) next = shift(next, way);
  return next;
}
export const onOrBefore = (day: Day): Day => (isTradingDay(day) ? day : tradingDay(day, -1));

/** The day a week's index options expire: its expiry weekday, or the session before when that is a holiday. */
export const weeklyExpiry = (day: Day): Day => {
  for (let week = shift(day, (EXPIRY - weekday(day) + 7) % 7); ; week = shift(week, 7)) {
    const expiry = onOrBefore(week);
    if (expiry >= day) return expiry;
  }
};

/** The day a month's contracts expire: the last expiry weekday of the month, or the session before. The month is written `2026-12`. */
export function monthlyExpiry(month: string): Day {
  const last = shift(`${monthOf(shift(`${month}-28`, 4))}-01`, -1);
  return onOrBefore(shift(last, -((weekday(last) - EXPIRY + 7) % 7)));
}

/** The month whose contracts are nearest to expiry on a day. */
export function frontMonth(day: Day): string {
  const month = monthOf(day);
  return monthlyExpiry(month) >= day ? month : monthOf(shift(`${month}-28`, 4));
}
export const nextMonth = (month: string): string => monthOf(shift(`${month}-28`, 4));

/** The time of day at which the central bank says its rate, on a day that has one. */
export const POLICY_AT: string = calendar.policy.at;
/** The time of day at which the budget speech begins. */
export const BUDGET_AT: string = calendar.budget.at;

export type Fixture = 'weekly expiry' | 'monthly expiry' | 'policy' | 'budget' | 'rebalance' | 'auto sales' | 'results season';

/** What the exchange's calendar holds for a day. */
export function fixturesOn(day: Day): Fixture[] {
  const month = monthOf(day), next = tradingDay(day, 1), on: Fixture[] = [];
  if (weeklyExpiry(day) === day) on.push('weekly expiry');
  if (monthlyExpiry(month) === day) on.push('monthly expiry');
  if (calendar.policy.days.includes(day)) on.push('policy');
  if (calendar.budget.days.includes(day)) on.push('budget');
  if (calendar.rebalance.lastTradingDayOf.includes(Number(month.slice(5))) && monthOf(next) !== month) on.push('rebalance');
  if (calendar.autoSales.firstDayOfMonth && monthOf(tradingDay(day, -1)) !== month) on.push('auto sales');
  if (inResultsSeason(day)) on.push('results season');
  return on;
}

/** The quarter whose results are told around a day: the day it ended, and the last day a company may take to tell them. */
export function quarterBefore(day: Day): { ended: Day; tellBy: Day } {
  const { quartersEnd, withinDays, yearEnds, yearWithinDays } = calendar.results, n = dayNumber(day), year = Number(day.slice(0, 4));
  const ends = [year - 1, year].flatMap((y) => quartersEnd.map((m) => ({ m, end: dayNumber(`${nextMonth(`${y}-${String(m).padStart(2, '0')}`)}-01`) - 1 })));
  const { m, end } = ends.findLast((e) => e.end < n)!;
  return { ended: dayOf(end), tellBy: dayOf(end + (m === yearEnds ? yearWithinDays : withinDays)) };
}
const inResultsSeason = (day: Day): boolean => day <= quarterBefore(day).tellBy;
