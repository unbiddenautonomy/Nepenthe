/**
 * The workshop's engineered features, made in the browser from what the seven weather models said of the next day and what the
 * airports then read. `job/clever.py` makes the same ones for our larger models, and a test holds the two to the same numbers.
 *
 * Everything rests on the plain average of the chosen weather models. A miss is what the airport read less that average. No
 * feature looks at a reading that was not known when its forecast came out.
 */
import { yearDay } from './days.ts';
import { SLOTS, WEATHER, type City, type Place, type Weather } from './pack.ts';
import { knownAfter } from './running.ts';

/** What can be ticked, and the columns that each tick brings. `weekday` and `dice` can be of no use, and are there to be caught out. */
export const FEATURES = {
  lag_1: ['lag_1'], lag_2: ['lag_2'], lag_3: ['lag_3'], week: ['week'], month: ['month'], fading: ['fading'], momentum: ['momentum'], swing: ['swing'],
  other_hour: ['other_hour'], neighbours: ['neighbours'], alike: ['alike'], last_year: ['last_year'],
  average: ['average'], apart: WEATHER, spread: ['spread'], jump: ['jump'], trend: ['trend'], revision: ['revision'], range: ['range'], rain: ['rain'], chance: ['chance'],
  season: ['sine', 'cosine'], evening: ['evening'], place: ['place'], position: ['latitude', 'longitude', 'height'], weekday: ['weekday'], dice: ['dice'],
} as const satisfies Record<string, readonly string[]>;
export type Feature = keyof typeof FEATURES;

const LONG = 30, NEAREST = 3, ALIKE = 10, HALF_LIFE = 4, KIN = 45, YEAR = 365.25, TRAIT_SIZE = [4, 1, 4, 4] as const, THOUSAND = 1000;
export interface Site extends Pick<Place, 'lat' | 'lon' | 'live'> { elev: number }

/** One number for each city, run and hour, in that order. The morning comes first. */
export type Column = Float64Array;
export interface Told {
  days: number; cities: number;
  /** The average of the chosen models, and what the airport read on the day after each run. */
  base: Column; read: Column;
  /** Makes a column when it is first asked for. */
  column: (name: string) => Column;
}

/** The mean of what is there, once there are so many. */
const mean = (of: readonly number[], fewest: number, weight: (i: number) => number = () => 1): number => {
  let sum = 0, all = 0, many = 0;
  of.forEach((x, i) => { if (!Number.isNaN(x)) { const w = weight(i); sum += x * w; all += w; many++; } });
  return many >= fewest ? sum / all : NaN;
};
const spread = (of: readonly number[], fewest: number): number => { const middle = mean(of, fewest); return Math.sqrt(mean(of.map((x) => (x - middle) ** 2), fewest)); };

/** Half to the even neighbour, as Python rounds. */
const round = (x: number): number => { const at = x * THOUSAND, low = Math.floor(at), rest = at - low; return (rest > 0.5 || (rest === 0.5 && low % 2) ? low + 1 : low) / THOUSAND; };

function neighbours(sites: readonly Site[]): number[][] {
  const rad = Math.PI / 180, far = (a: Site, b: Site) => Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lon - b.lon) * rad) / 2) ** 2;
  return sites.map((a) => sites.map((b, n) => ({ n, far: far(a, b) })).sort((x, y) => x.far - y.far).slice(1, NEAREST + 1).map(({ n }) => n));
}

export function told(cities: readonly City[], sites: readonly Site[], chosen: readonly Weather[], random: () => number): Told {
  const days = cities[0]!.days, first = cities[0]!.first, size = cities.length * days * 2, at = (n: number, r: number, s: number) => (n * days + r) * 2 + s;
  const make = (get: (n: number, r: number, s: number) => number): Column => { const out = new Float64Array(size); for (let n = 0; n < cities.length; n++) for (let r = 0; r < days; r++) for (let s = 0; s < 2; s++) out[at(n, r, s)] = get(n, r, s); return out; };
  const raw = (name: (s: number) => string, later = 0): Column => { const got = cities.map((c) => SLOTS.map((_, s) => c.column(name(s)))); return make((n, r, s) => got[n]![s]![r + later] ?? NaN); };
  const said = (lead: number) => chosen.map((m) => raw((s) => `${m}_${SLOTS[s]!}_${lead}`)), models = said(1);
  const average = (of: readonly Column[]): Column => make((n, r, s) => mean(of.map((c) => c[at(n, r, s)]!), Math.min(2, of.length)));
  const base = average(models), read = raw((s) => `airport_${SLOTS[s]!}`, 1), miss = read.map((x, i) => x - base[i]!), after = sites.map((p) => SLOTS.map((slot) => knownAfter(p, slot)));
  /** The last misses known at a run, the newest first. */
  const recent = (n: number, r: number, s: number, many = LONG): number[] => Array.from({ length: many }, (_, ago) => { const run = r - after[n]![s]! - 1 - ago; return run < 0 ? NaN : miss[at(n, run, s)]!; });
  const lag = (which: number, within: number) => make((n, r, s) => recent(n, r, s, within).filter((x) => !Number.isNaN(x))[which - 1] ?? NaN);
  const kept = new Map<string, Column>(), of = (name: string): Column => { const had = kept.get(name) ?? MAKE[name]!(); kept.set(name, had); return had; }, angle = Array.from({ length: days }, (_, r) => (yearDay(first + r + 1) * 2 * Math.PI) / YEAR);

  const known = () => make((n, r, s) => { const column = cities[n]!.column(`airport_${SLOTS[s]!}`), late = after[n]![s]!; for (let back = 0; back < (sites[n]!.live ? 3 : 7); back++) { const x = column[r - late - back] ?? NaN; if (!Number.isNaN(x)) return x; } return NaN; });
  const alike = (): Column => {
    const traits = [base, of('spread'), of('range'), of('jump')].map((c, i) => c.map((x) => x / TRAIT_SIZE[i]!)), out = new Float64Array(size).fill(NaN), a = traits[0]!, b = traits[1]!, c = traits[2]!, d = traits[3]!;
    const near = new Float64Array(ALIKE), who = new Int32Array(ALIKE);
    for (let n = 0; n < cities.length; n++) for (let s = 0; s < 2; s++) {
      const late = after[n]![s]! + 1, use: number[] = [];
      for (let r = 0; r < days; r++) { const i = at(n, r, s); if (!Number.isNaN(miss[i]!) && !Number.isNaN(a[i]! + b[i]! + c[i]! + d[i]!)) use.push(r); }
      for (let r = 0; r < days; r++) {
        const i = at(n, r, s);
        if (Number.isNaN(a[i]! + b[i]! + c[i]! + d[i]!)) continue;
        near.fill(Infinity);
        for (const run of use) {
          if (run + late > r) break;
          const apart = (r - run) % YEAR;
          if (apart > KIN && YEAR - apart > KIN) continue;
          const j = at(n, run, s), far = (a[i]! - a[j]!) ** 2 + (b[i]! - b[j]!) ** 2 + (c[i]! - c[j]!) ** 2 + (d[i]! - d[j]!) ** 2;
          // The nearest so far are kept in order.
          if (far >= near[ALIKE - 1]!) continue;
          let k = ALIKE - 1;
          for (; k > 0 && near[k - 1]! > far; k--) { near[k] = near[k - 1]!; who[k] = who[k - 1]!; }
          near[k] = far; who[k] = run;
        }
        if (near[ALIKE - 1]! < Infinity) { let sum = 0; for (const run of who) sum += miss[at(n, run, s)]!; out[i] = sum / ALIKE; }
      }
    }
    return out;
  };

  const MAKE: Record<string, () => Column> = {
    average: () => base,
    ...Object.fromEntries(chosen.map((m, k) => [m, () => models[k]!.map((x, i) => x - base[i]!)])),
    spread: () => make((n, r, s) => spread(models.map((c) => c[at(n, r, s)]!), 2)),
    lag_1: () => lag(1, 5), lag_2: () => lag(2, 6), lag_3: () => lag(3, 7),
    week: () => make((n, r, s) => mean(recent(n, r, s, 7), 3)), month: () => make((n, r, s) => mean(recent(n, r, s), 10)),
    fading: () => make((n, r, s) => mean(recent(n, r, s), 3, (ago) => 0.5 ** (ago / HALF_LIFE))),
    momentum: () => { const month = of('month'); return of('week').map((x, i) => x - month[i]!); },
    swing: () => make((n, r, s) => spread(recent(n, r, s, 14), 5)),
    newest: () => make((n, r, s) => mean(recent(n, r, s, 3), 1)),
    other_hour: () => { const newest = of('newest'); return make((n, r, s) => newest[at(n, r, 1 - s)]!); },
    neighbours: () => { const newest = of('newest'), near = neighbours(sites); return make((n, r, s) => mean(near[n]!.map((m) => newest[at(m, r, s)]!), 1)); },
    alike,
    last_year: () => make((n, r, s) => mean(Array.from({ length: 21 }, (_, k) => (r < 355 + k ? NaN : miss[at(n, r - 355 - k, s)]!)), 5)),
    known,
    jump: () => { const last = of('known'); return base.map((x, i) => x - last[i]!); },
    trend: () => { const last = of('known'); return make((n, r, s) => (r < 3 ? NaN : last[at(n, r, s)]! - last[at(n, r - 3, s)]!)); },
    revision: () => { const before = average(said(2)); return make((n, r, s) => (r < 1 ? NaN : base[at(n, r, s)]! - before[at(n, r - 1, s)]!)); },
    range: () => make((n, r) => base[at(n, r, 1)]! - base[at(n, r, 0)]!),
    rain: () => raw(() => 'rain_root'), chance: () => raw(() => 'chance'),
    sine: () => make((_, r) => Math.sin(angle[r]!)), cosine: () => make((_, r) => Math.cos(angle[r]!)), evening: () => make((_, __, s) => s), place: () => make((n) => n),
    latitude: () => make((n) => sites[n]!.lat), longitude: () => make((n) => sites[n]!.lon), height: () => make((n) => sites[n]!.elev),
    // 1 January 1970 was a Thursday.
    weekday: () => make((_, r) => (first + r + 1 + 3) % 7), dice: () => make(() => random()),
  };
  const rounded = new Map<string, Column>();
  return { days, cities: cities.length, base, read, column: (name) => { const had = rounded.get(name) ?? of(name).map(round); rounded.set(name, had); return had; } };
}
