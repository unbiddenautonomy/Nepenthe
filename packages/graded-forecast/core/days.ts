/**
 * Days, as whole numbers since 1 January 1970. India is five and a half hours ahead of UTC all year. A forecast's morning
 * is midnight in UTC, 5:30 AM in India, and its evening is noon in UTC, 5:30 PM. So an Indian day and the same date in UTC
 * hold the same two readings.
 */
const DAY = 86_400_000, INDIA = 19_800_000;

export const dayOf = (text: string): number => Math.round(Date.parse(`${text}T00:00:00Z`) / DAY);
export const textOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);

/** The day that it is in India. */
export const indiaDay = (now: number): number => Math.floor((now + INDIA) / DAY);
/** The day that can be bet on: tomorrow in India. It closes at midnight there, as that day begins. */
export const openDay = (now: number): number => indiaDay(now) + 1;
export const closesAt = (day: number): number => day * DAY - INDIA;
export const isOpen = (day: number, now: number): boolean => day === openDay(now);

/** 1 for 1 January, up to 366. */
export const yearDay = (day: number): number => day - dayOf(`${textOf(day).slice(0, 4)}-01-01`) + 1;

/** One city for each day, the same for every visitor, so that bets gather in one place. Every city has its turn before any has a second. */
export const cityOfDay = (day: number, cities: number): number => (day * 7) % cities;
