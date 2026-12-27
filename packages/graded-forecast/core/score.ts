/**
 * The Board, worked out again in the tab. It follows `job/grade.py` line by line, down to the numbers drawn at random, so
 * that a visitor who runs a row here gets the row that the job made.
 */
import { dayOf } from './days.ts';
import { dice } from './dice.ts';
import { LEADS, RAIN, SLOTS, TEMPERATURE, type City, type Judge, type Period, type Place, type Slot } from './pack.ts';
import { running, same, usual } from './running.ts';

const REPLAYED_FROM = dayOf('2025-06-01'), BLOCK = 20, RESAMPLES = 2000, FEWEST_DAYS = 60, WET_MM = 1;

/** Misses added up over cities and hours: for each forecaster and run, and how many there were. */
export interface Losses { names: readonly string[]; first: number; total: Float64Array[]; count: Float64Array }

/** Whether each run belongs to a period. */
export const belongs = (city: City, period: Period) => {
  const live = city.column('live');
  return (run: number) => (period === 'live' ? live[run] === 1 : live[run] !== 1 && city.first + run >= REPLAYED_FROM);
};

/** Adds up losses on the days that every forecaster has. */
function fair(city: City, names: readonly string[], period: Period, lead: number, parts: { said: Float64Array[]; happened: Float64Array }[], loss: (said: number, happened: number) => number): Losses {
  const out: Losses = { names, first: city.first, total: names.map(() => new Float64Array(city.days)), count: new Float64Array(city.days) }, inPeriod = belongs(city, period);
  for (const { said, happened } of parts)
    for (let run = 0; run + lead < city.days; run++) {
      if (!inPeriod(run) || Number.isNaN(happened[run + lead]) || said.some((s) => Number.isNaN(s[run]))) continue;
      said.forEach((s, i) => { out.total[i]![run]! += loss(s[run]!, happened[run + lead]!); });
      out.count[run]! += 1;
    }
  return out;
}

/** What every forecaster says at one hour, in the order of `TEMPERATURE`. It needs both of the city's files. */
export function everyone(city: City, place: Pick<Place, 'live'>, slot: Slot, lead: number): Float64Array[] {
  const of = (name: string) => city.column(`${name}_${slot}_${lead}`);
  return TEMPERATURE.map((name) => {
    if (name === 'same') return same(city, place, slot);
    if (name === 'running') return running(city, place, slot, lead, 30);
    if (name === 'team') { const net = of('net'); return of('grove').map((x, run) => (x + net[run]!) / 2); }
    return of(name);
  });
}

export function temperature(city: City, place: Pick<Place, 'live'>, judge: Judge, period: Period, lead: number): Losses {
  return fair(city, TEMPERATURE, period, lead, SLOTS.map((slot) => ({ said: everyone(city, place, slot, lead), happened: city.column(`${judge}_${slot}`) })), (said, happened) => Math.abs(said - happened));
}

export function rain(city: City, place: Pick<Place, 'live'>, period: Period, lead: number): Losses {
  const yes = (model: string) => city.column(`${model}_mm_${lead}`).map((mm) => (Number.isNaN(mm) ? NaN : Number(mm >= WET_MM)));
  const said = { same: () => same(city, place, 'rain'), usual: () => usual(city, place, lead), physics: () => yes('physics'), ai: () => yes('ai'), ensemble: () => city.column(`ensemble_chance_${lead}`), ours: () => city.column(`ours_chance_${lead}`), trees: () => city.column(`trees_chance_${lead}`) };
  return fair(city, RAIN, period, lead, [{ said: RAIN.map((name) => said[name]()), happened: city.column('rain') }], (p, wet) => (p - wet) ** 2);
}

/** Several cities as one. */
export function pool(all: readonly Losses[]): Losses {
  const [one, ...rest] = all as [Losses, ...Losses[]], add = (a: Float64Array, b: Float64Array) => a.map((x, i) => x + b[i]!);
  return rest.reduce((sum, l) => ({ ...sum, total: sum.total.map((t, i) => add(t, l.total[i]!)), count: add(sum.count, l.count) }), one);
}

/** Whole numbers from 0 up to `below`. */
export function draws(seed: number, many: number, below: number): Int32Array {
  const next = dice(seed);
  return Int32Array.from({ length: many }, () => Math.floor(next() * below));
}

/** A percentile, between the two nearest values. */
const percentile = (sorted: Float64Array, share: number) => { const at = share * (sorted.length - 1), low = Math.floor(at); return sorted[low]! + (at - low) * ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!); };

export interface Row { n: number; days: number; average: number[]; rank: number[] | null; gaps: [string, string, number, number, number][] | null }

/** Averages, the interval of each gap, and places in the league. Days are drawn again in blocks, because the misses of neighbouring days are alike. */
export function row({ names, total, count }: Losses): Row | null {
  const there = Array.from(count.keys()).filter((d) => count[d]! > 0), days = there.length, n = there.reduce((sum, d) => sum + count[d]!, 0);
  if (!days) return null;
  const average = total.map((t) => there.reduce((sum, d) => sum + t[d]!, 0) / n);
  if (days < FEWEST_DAYS) return { n, days, average, rank: null, gaps: null };
  const blocks = Math.ceil(days / BLOCK), start = draws(1, RESAMPLES * blocks, days - BLOCK + 1);
  const inBlocks = (value: (d: number) => number) => { const sums = new Float64Array(days + 1); there.forEach((d, i) => { sums[i + 1] = sums[i]! + value(d); }); return Float64Array.from({ length: days - BLOCK + 1 }, (_, i) => sums[i + BLOCK]! - sums[i]!); };
  const drawn = (block: Float64Array) => Float64Array.from({ length: RESAMPLES }, (_, r) => { let sum = 0; for (let b = 0; b < blocks; b++) sum += block[start[r * blocks + b]!]!; return sum; });
  const counts = drawn(inBlocks((d) => count[d]!)), gaps: Row['gaps'] = [], clear = names.map(() => names.map(() => false));
  names.forEach((a, i) => names.forEach((b, j) => {
    if (i >= j) return;
    const sorted = drawn(inBlocks((d) => total[i]![d]! - total[j]![d]!)).map((x, r) => x / counts[r]!).sort(), low = percentile(sorted, 0.025), high = percentile(sorted, 0.975);
    gaps.push([a, b, average[i]! - average[j]!, low, high]);
    clear[i]![j] = clear[j]![i] = low > 0 || high < 0;
  }));
  return { n, days, average, rank: ranks(average, clear), gaps };
}

/** A forecaster shares the place of the best one above it that it cannot be told from. */
function ranks(average: number[], clear: boolean[][]): number[] {
  const out = average.map(() => 0);
  let leader = -1, place = 0;
  average.map((_, i) => i).sort((a, b) => average[a]! - average[b]!).forEach((i, position) => {
    if (leader < 0 || clear[i]![leader]) { leader = i; place = position + 1; }
    out[i] = place;
  });
  return out;
}

export const ALL_LEADS = Array.from({ length: LEADS }, (_, i) => i + 1);
