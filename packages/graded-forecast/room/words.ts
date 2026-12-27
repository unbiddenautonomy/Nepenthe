/** Numbers and times as the room writes them. Every time is India's. */
import { textOf } from '../core/days.ts';
import { RIVALS, type Player } from '../core/bets.ts';

/** A real minus sign, and none before nothing. A missing number is a dash. */
export const num = (x: number | null | undefined, places = 0): string => {
  if (x === null || x === undefined || Number.isNaN(x)) return '–';
  const text = x.toFixed(places);
  return Number(text) === 0 ? text.replace('-', '') : text.replace('-', '−');
};
export const degrees = (x: number | null | undefined, places = 0): string => (x === null || x === undefined || Number.isNaN(x) ? '–' : `${num(x, places)}°`);
export const percent = (x: number | null | undefined): string => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);

const inIndia = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const DAY = inIndia({ weekday: 'short', day: 'numeric', month: 'short' }), LONG = inIndia({ day: 'numeric', month: 'long', year: 'numeric' }), MONTH = inIndia({ month: 'long', year: 'numeric' });
const CLOCK = inIndia({ hour: 'numeric', minute: '2-digit', hour12: true }), WEEKDAY = inIndia({ weekday: 'short' }), DATE = inIndia({ day: 'numeric' });
export const dayName = (time: number): string => DAY.format(time).replace(',', '');
export const clock = (time: number): string => CLOCK.format(time).toUpperCase();
export const moment = (time: number): string => `${dayName(time)}, ${clock(time)}`;
export const weekday = (time: number): string => WEEKDAY.format(time);
export const date = (time: number): string => DATE.format(time);
const noon = (day: number) => Date.parse(`${textOf(day)}T06:30:00Z`);
export const dayText = (day: number): string => dayName(noon(day));
export const longDay = (day: number): string => LONG.format(noon(day));
export const monthOf = (day: number): string => MONTH.format(noon(day));

export const NAMES: Record<Player, string> = { you: 'You', ai: 'AI model', physics: 'Physics model', ours: 'Our correction', before: 'Same as the evening before' };
export const PLAYERS: readonly Player[] = ['you', ...RIVALS, 'before'];
/** The number behind a dash of the wind, in words. */
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const from = (direction: number): string => POINTS[Math.round(direction / 45) % 8]!;
