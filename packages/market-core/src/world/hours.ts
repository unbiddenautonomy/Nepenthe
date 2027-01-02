import { MINUTE, MINUTES } from '../bars.ts';
import { exp, ln } from '../maths.ts';
import { stream } from '../random.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import { SHAPE } from './settings.ts';

/** How lively each minute of a session is. Moves are against a usual minute, and their squares come to 1 on average. Trade does so by itself. */
export interface Hours { readonly moves: Float64Array; readonly trade: Float64Array }

/** Straight lines between the points that a shape names, one value a minute. */
const drawn = (points: readonly (readonly [number, number])[]): Float64Array => Float64Array.from({ length: MINUTES }, (_, minute) => {
  const next = Math.max(1, points.findIndex(([at]) => at > minute)), [from, low] = points[next - 1]!, [to, high] = points[next]!;
  return low + (high - low) * (minute + 0.5 - from) / (to - from);
});
const scaled = (x: Float64Array, by: number): Float64Array => x.map((v) => v / by);
const average = (x: Float64Array, of: (v: number) => number): number => x.reduce((sum, v) => sum + of(v), 0) / x.length;
const MOVES = drawn(SHAPE.moves), TRADE = (() => { const t = drawn(SHAPE.trade); return scaled(t, average(t, (v) => v)); })();

/** Share of a usual session's trade that is done by a tick. */
const DONE = (() => { const sums = new Float64Array(MINUTES + 1); for (let i = 0; i < MINUTES; i++) sums[i + 1] = sums[i]! + TRADE[i]! / MINUTES; return sums; })();
export function tradeBy(tick: Tick): number {
  const at = Math.max(0, Math.min(MINUTES, (tick - HOURS.opens) / MINUTE)), minute = Math.min(MINUTES - 1, Math.floor(at));
  return DONE[minute]! + (DONE[minute + 1]! - DONE[minute]!) * (at - minute);
}

/** A mood that comes and goes over so many minutes, as a logarithm around nothing. */
function spells(seed: string, name: string, { spread, lasts }: { spread: number; lasts: number }): Float64Array {
  const draws = stream(seed, 'spells', name), keeps = exp(-1 / lasts), adds = Math.sqrt(1 - keeps * keeps);
  let at = draws.normal();
  return Float64Array.from({ length: MINUTES }, () => { const now = at; at = keeps * at + adds * draws.normal(); return spread * now; });
}
/** The hours of a session: the same shape every day, with busy spells and quiet ones that nobody planned. */
function hoursWith(...moods: Float64Array[]): Hours {
  const heat = Float64Array.from({ length: MINUTES }, (_, i) => exp(moods.reduce((sum, m) => sum + m[i]!, 0)));
  const moves = MOVES.map((v, i) => v * heat[i]!), trade = TRADE.map((v, i) => v * exp(SHAPE.follows * ln(heat[i]!)));
  return { moves: scaled(moves, Math.sqrt(average(moves, (v) => v * v))), trade: scaled(trade, average(trade, (v) => v)) };
}

const known = new Map<string, { readonly mood: Float64Array; readonly hours: Hours }>();
/** The hours that the whole market keeps on a day, which `seed` names. The last few days asked for are kept. */
function shared(seed: string): { readonly mood: Float64Array; readonly hours: Hours } {
  let found = known.get(seed);
  if (!found) {
    const mood = spells(seed, 'market', SHAPE.market);
    known.set(seed, found = { mood, hours: hoursWith(mood) });
    if (known.size > 40) known.delete(known.keys().next().value!);
  }
  return found;
}
export const marketHours = (seed: string): Hours => shared(seed).hours;
/** One company's hours, which are the market's with spells of its own. `company` is its place among the fifty. */
export const companyHours = (seed: string, company: number): Hours => hoursWith(shared(seed).mood, spells(seed, `company ${company}`, SHAPE.company));
