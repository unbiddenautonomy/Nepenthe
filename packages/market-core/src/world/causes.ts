import type { Stream } from '../random.ts';
import { COMPANIES, CUES, type CueId } from '../rulebook.ts';
import type { Ticker } from '../units.ts';
import { CAUSES, WORLD } from './settings.ts';

/** The causes in the order of the rulebook's list, which every list of them here follows, and their settings. */
export const CAUSE_SETTINGS = CUES.map((c) => CAUSES[c.id]);
export const causeAt = (id: CueId): number => CUES.findIndex((c) => c.id === id);

const ORDER = Object.keys(CAUSES) as CueId[], COUNT = ORDER.length;
const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, x, i) => sum + x * b[i]!, 0);
const sizeOf = (a: readonly number[]): number => Math.sqrt(dot(a, a));
const add = (...of: readonly (readonly number[])[]): number[] => of[0]!.map((_, i) => of.reduce((sum, v) => sum + v[i]!, 0));
const times = (a: readonly number[], by: number): number[] => a.map((x) => x * by);

/**
 * How each cause is made out of independent draws, one for the night and one for the day. Causes go along with one another: the
 * rupee falls when foreign funds sell, and foreign funds buy after a good night in the US. So each takes some of the ones before it.
 */
const made = (() => {
  const night: number[][] = [], day: number[][] = [];
  for (const [part, into, earlier] of [['night', night, night], ['day', day, night]] as const) ORDER.forEach((id, n) => {
    const s = CAUSES[id], share = part === 'night' ? s.night : 1 - s.night, mix = new Array<number>(2 * COUNT).fill(0);
    for (const [other, much] of Object.entries(s.with)) {
      const at = ORDER.indexOf(other as CueId), from = sizeOf(into[at]!) > 0 ? into[at]! : earlier[at]!, size = sizeOf(from);
      if (size > 0) from.forEach((x, i) => { mix[i]! += much * x / size; });
    }
    const rest = 1 - dot(mix, mix);
    if (rest < 0) throw new RangeError(`${id} follows the other causes more than it can`);
    mix[(part === 'night' ? 0 : COUNT) + n] = Math.sqrt(rest);
    into.push(times(mix, Math.sqrt(share)));
  });
  return { night: CUES.map((c) => night[ORDER.indexOf(c.id)]!), day: CUES.map((c) => day[ORDER.indexOf(c.id)]!) };
})();

/** A night and a day of every cause, in usual days of each. The same numbers of draws every time. */
export function drawCauses(draws: Stream): { night: number[]; day: number[] } {
  const all = Array.from({ length: 2 * COUNT }, () => draws.normal());
  return { night: made.night.map((v) => dot(v, all)), day: made.day.map((v) => dot(v, all)) };
}

/** What the causes come to together, when each counts for so much: the variance of the night, of the day, and of the two in one. */
export function spreadOf(loads: readonly number[]): { night: number; day: number; whole: number } {
  const [night, day] = [made.night, made.day].map((v) => add(...v.map((x, k) => times(x, loads[k]!)))) as [number[], number[]], whole = add(night, day);
  return { night: dot(night, night), day: dot(day, day), whole: dot(whole, whole) };
}

/** How far the whole market goes for one usual day of each cause. */
export const MARKET_LOADS: readonly number[] = CAUSE_SETTINGS.map((c) => c.market);
/** What is left of the market's own, in the night and in the day, once the causes have had their part. */
export const MARKET_OWN = (() => {
  const of = spreadOf(MARKET_LOADS), night = WORLD.overnight.market - of.night, day = 1 - WORLD.overnight.market - of.day;
  if (night < 0 || day < 0) throw new RangeError('The causes move the market more than it moves');
  return { night: Math.sqrt(night), day: Math.sqrt(day) };
})();
/** How far each cause usually goes between the open and the close, in its own usual days. */
export const CAUSE_DAY: readonly number[] = CAUSE_SETTINGS.map((c) => Math.sqrt(1 - c.night));

/** What one usual day moves a cause by: a fraction of where it stands, or so much of its own unit when it is `plain`. */
export const usualMove = (id: CueId): { readonly by: number; readonly plain: boolean } => ({ by: CAUSES[id].day, plain: CAUSES[id].plain === true });
/** The companies that a cause is known to lift and to hurt when it goes up, those it moves most first. */
export function linksOf(id: CueId): { readonly lifts: readonly Ticker[]; readonly hurts: readonly Ticker[] } {
  const { companies, industries } = CAUSES[id], all = COMPANIES.map((c) => ({ id: c.id, by: companies[c.id] ?? industries[c.industry] ?? 0, weight: c.weight })).filter((c) => Math.abs(c.by) >= KNOWN).sort((a, b) => Math.abs(b.by) - Math.abs(a.by) || b.weight - a.weight);
  return { lifts: all.filter((c) => c.by > 0).map((c) => c.id), hurts: all.filter((c) => c.by < 0).map((c) => c.id) };
}
/** A link weaker than this share of a company's usual day is not one that people speak of. */
const KNOWN = 0.18;
