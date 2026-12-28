/** The forecasters that the page works out for itself, from what a city had seen when each run came out. */
import { yearDay } from './days.ts';
import type { City, Place, Slot } from './pack.ts';

/** How many days after a day its reading is known when a run comes out: a morning's at once, an evening's or a day's rain the day after, and a weather office's after four. */
export const knownAfter = (place: Pick<Place, 'live'>, slot: Slot): number => (place.live ? (slot === 'am' ? 0 : 1) : 4);

/** A model plus its average miss over the last `days` known days, for every run. It wants a third of those days, and three at the least. */
export function running(city: City, place: Pick<Place, 'live'>, slot: Slot, lead: number, days: number, model = 'ai'): Float64Array {
  const said = city.column(`${model}_${slot}_${lead}`), read = city.column(`airport_${slot}`), out = new Float64Array(city.days).fill(NaN);
  const late = knownAfter(place, slot) + lead, least = Math.max(3, Math.floor(days / 3));
  const miss = (run: number) => (run < 0 ? NaN : read[run + lead]! - said[run]!);
  let sum = 0, many = 0;
  for (let run = 0; run < city.days; run++) {
    const enters = miss(run - late), leaves = miss(run - late - days);
    if (!Number.isNaN(enters)) { sum += enters; many++; }
    if (!Number.isNaN(leaves)) { sum -= leaves; many--; }
    if (many >= least) out[run] = said[run]! + sum / many;
  }
  return out;
}

/** The last reading known at each run, unless it is too old to stand for yesterday's. */
export function same(city: City, place: Pick<Place, 'live'>, what: Slot | 'rain'): Float64Array {
  const read = city.column(what === 'rain' ? 'rain' : `airport_${what}`), out = new Float64Array(city.days).fill(NaN);
  const late = knownAfter(place, what === 'am' ? 'am' : 'pm'), oldest = place.live ? 3 : 7;
  for (let run = 0; run < city.days; run++)
    for (let back = 0; back < oldest && Number.isNaN(out[run]); back++) out[run] = read[run - late - back] ?? NaN;
  return out;
}

/** How often it rained within twenty days of each forecast's date, in what was known before the forecast's month began. */
export function usual(city: City, place: Pick<Place, 'live'>, lead: number): Float64Array {
  const rain = city.column('rain'), out = new Float64Array(city.days).fill(NaN), late = knownAfter(place, 'pm');
  const ofYear = Int16Array.from({ length: city.days + lead }, (_, d) => yearDay(city.first + d));
  let wet = new Float64Array(367), graded = new Float64Array(367), learnt = 0;
  for (let run = 0; run < city.days; run++) {
    if (run === 0 || new Date((city.first + run) * 86_400_000).getUTCDate() === 1)
      for (; learnt + late < run; learnt++) if (!Number.isNaN(rain[learnt])) { wet[ofYear[learnt]!]! += rain[learnt]!; graded[ofYear[learnt]!]! += 1; }
    const day = ofYear[run + lead]!;
    let yes = 0, all = 0;
    for (let other = 1; other <= 366; other++) { const apart = Math.abs(other - day); if (apart <= 20 || apart >= 345) { yes += wet[other]!; all += graded[other]!; } }
    if (all) out[run] = yes / all;
  }
  return out;
}
