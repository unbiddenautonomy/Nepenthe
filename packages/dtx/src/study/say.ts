/** The words a reading is made of. */
import { dayOf } from '../chart/bars.ts';
import type { Seen } from './study.ts';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), DAY = 86_400;
const two = (n: number) => String(n).padStart(2, '0');
/** The numbers of a line at the place being read, and some bars before it. */
export const value = (s: Seen, line = 0, back = 0): number => s.lines[line]?.[s.at - back] ?? NaN;
export const close = (s: Seen, back = 0): number => s.bars[s.at - back]?.close ?? NaN;

/** Bars one after another, up to the place being read, for which something has held. */
export function held(s: Seen, is: (at: number) => boolean): number { let n = 0; while (s.at - n >= 0 && is(s.at - n)) n++; return n; }
/** When that began: a time today, or else a date. */
export function began(s: Seen, bars: number): string {
  const from = s.bars[s.at - bars + 1], now = s.bars[s.at];
  if (!from || !now) return '';
  const at = new Date(from.time * 1000);
  return dayOf(from.time) === dayOf(now.time) ? `since ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}` : `since ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
}
const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];
/** How often it began today, in words. Bars of a day or more have no such count. */
export function again(s: Seen, is: (at: number) => boolean): string {
  const today = dayOf(s.bars[s.at]!.time);
  if (s.bars[s.at]!.time % DAY === 0) return '';
  let n = 0;
  for (let i = s.at; i >= 0 && dayOf(s.bars[i]!.time) === today; i--) if (is(i) && !(i > 0 && is(i - 1) && dayOf(s.bars[i - 1]!.time) === today)) n++;
  return n ? `, for the ${NTH[n] ?? `${n}th`} time today` : '';
}
/** Which way a line has gone over a few bars. `flat` is the share of itself that counts as standing still. */
export function way(s: Seen, line = 0, back = 5, flat = 0.0002): 'rising' | 'falling' | 'flat' { const now = value(s, line), was = value(s, line, back); return Math.abs(now - was) <= Math.abs(was) * flat || was !== was ? 'flat' : now > was ? 'rising' : 'falling'; }

/** Where the price stands against a line, since when, and which way the line goes. */
export function against(s: Seen, line = 0): string {
  const up = close(s) >= value(s, line), n = held(s, (i) => { const v = s.lines[line]![i]!; return v === v && s.bars[i]!.close >= v === up; });
  return `price ${up ? 'above' : 'below'} it ${began(s, n)}, and it is ${way(s, line)}`;
}
/** A gauge between two ends that call for care. */
export function gauge(s: Seen, [low, high]: readonly [number, number], words: { over: string; under: string; strong: string; weak: string; even: string }, line = 0): string {
  const v = value(s, line), mid = (low + high) / 2, room = (high - low) / 8;
  if (v >= high) return words.over + again(s, (i) => s.lines[line]![i]! >= high);
  if (v <= low) return words.under + again(s, (i) => s.lines[line]![i]! <= low);
  return v > mid + room ? words.strong : v < mid - room ? words.weak : words.even;
}
export const STRETCH = { over: 'stretched', under: 'washed out', strong: 'strong, and not stretched', weak: 'weak, and not washed out', even: 'balanced' };
/** A line against its signal. */
export function crossing(s: Seen, a = 0, b = 1): string {
  const up = value(s, a) >= value(s, b), n = held(s, (i) => { const x = s.lines[a]![i]!, y = s.lines[b]![i]!; return y === y && x >= y === up; }), gap = Math.abs(value(s, a) - value(s, b)), was = Math.abs(value(s, a, 3) - value(s, b, 3));
  return `${up ? 'above' : 'below'} its signal ${began(s, n)}${was === was ? gap > was ? ', and pulling away' : ', and closing in' : ''}`;
}
/** How a number ranks among its own last hundred. */
export function rank(s: Seen, line = 0): number { const now = value(s, line), past = s.lines[line]!.slice(Math.max(0, s.at - 99), s.at + 1).filter((v) => v === v); return past.length < 20 ? 0.5 : past.filter((v) => v < now).length / past.length; }
