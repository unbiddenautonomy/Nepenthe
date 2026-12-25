import { dayNumber, tickAt } from '@nepenthe/market-core';
import type { Time } from '../contract/feed.ts';

const DAY = 86_400, FROM = dayNumber('1970-01-01'), MIDNIGHT = tickAt('00:00');
export type DayTime = (tick: number) => Time;
/** Turns the ticks of a day into the desk's times. */
export const timeOf = (date: string): DayTime => { const starts = (dayNumber(date) - FROM) * DAY - MIDNIGHT; return (tick) => starts + tick; };
