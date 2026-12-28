/** The files that the daily job packs, as the page reads them. A missing value is `null` in JSON and NaN in a table. */
import { dayOf } from './days.ts';

export const LEADS = 5;
export type Slot = 'am' | 'pm';
export type Judge = 'airport' | 'analysis';
export type Period = 'replayed' | 'live';
export const SLOTS: readonly Slot[] = ['am', 'pm'];
export const WEATHER = ['physics', 'ai', 'gfs', 'graphcast', 'aurora', 'pangu', 'fourcastnet'] as const;
export type Weather = (typeof WEATHER)[number];
export const TEMPERATURE = ['same', ...WEATHER, 'line', 'running', 'ours', 'blend', 'grove', 'net', 'team'] as const;
export const RAIN = ['same', 'usual', 'physics', 'ai', 'ensemble', 'ours', 'trees'] as const;
export type Name = (typeof TEMPERATURE)[number];
export type RainName = (typeof RAIN)[number];
type Maybe = number | null;

export interface Place { id: string; name: string; lat: number; lon: number; rain: boolean; live: boolean }

/** By city and days ahead. `best` is what the page shows as ours: `team`, or `ours` until the other weather models are in. `half` is half the width of its band, and `recent` what our small trees were told of recent misses. */
type Said = Record<Name | 'best' | 'half', Maybe[][]> & { recent?: Record<string, Maybe[][]> };
export interface Today {
  v: 1; made_at: string; run: string; saved_at: string | null; late: boolean | null; models: string | null;
  /** The site was built with the few files that the tests use, because it had no others. */
  sample?: true;
  am: Said; pm: Said; rain: Record<RainName | 'physics_mm' | 'ai_mm', Maybe[][]>;
  /** The last graded day: the morning's thirty readings and the evening's, and what was said of them the day before. */
  last?: { day: string; state: 'early' | 'final'; airport: [Maybe[], Maybe[]]; analysis: [Maybe[], Maybe[]]; rain: Maybe[]; said: Record<Name | 'best', [Maybe[], Maybe[]]>; said_rain: Record<RainName, Maybe[]>; crowd?: Crowd | null };
}
/** What visitors bet, by city: how many, and the middle bet where there were at least five. */
export interface Crowd { n: number[]; temp: Maybe[]; rain: Maybe[] }
/** The crowd against every forecaster, on its own city-days. The crowd comes last. Each gap is the crowd's average less the other's. */
export interface CrowdGrade { n: number; days: number; average: number[] | null; gaps: [name: string, gap: number, low: number, high: number][] | null }

type Gap<N> = [first: N, second: N, gap: number, low: number, high: number];
export interface Table<N extends string> {
  forecasters: N[]; n: number[]; days: number[];
  /** One entry for each day ahead. Without enough days there is no interval, and so no rank. */
  average: (number[] | null)[]; rank: (number[] | null)[]; gaps: (Gap<N>[] | null)[];
  /** `n` by days ahead and city. `average` by forecaster, days ahead and city. `better` by pair, days ahead and city: 1 for the first, 2 for the second, 0 when it cannot be told. For `weather` and `all` it is 1 where the best of them can be told from its second. */
  cities: { n: number[][]; average: Maybe[][][]; better: Record<string, Maybe[][]> };
}
export interface Curve { off: number; told: number; unknown: number; curve: [from: number, to: number, rained: number, days: number][] }
/** How far apart the models are, whoever was right, for each number of days ahead: the average gap between any two, and where each stands on a flat map of them, which keeps a share of the whole. */
export interface Alike { names: Name[]; apart: (number[][] | null)[]; at: ([number, number][] | null)[]; kept: (number | null)[] }
/** `league.json`, with `rain` from `league-rain.json`. */
export interface League {
  v: 1; made_at: string; alike: Alike;
  temperature: Record<Period, Record<Judge, Table<Name>>>;
  rain: Record<Period, Table<RainName> & { curves: Record<string, (Curve | null)[]> }>;
  band: Record<Period, Record<string, [share: Maybe, n: number][]>>;
  crowd?: { bets: number; temperature: CrowdGrade; rain: CrowdGrade };
}

/** The live record is what the room shows first, once it holds this many days. Until then it is the replays. */
export const HEADLINE = 60;
export const headline = (grades: League): Period => ((grades.temperature.live.airport.days[0] ?? 0) >= HEADLINE ? 'live' : 'replayed');

export interface Columns { v: 1; first: string; days: number; missing: number; columns: [name: string, by: number][] }
/** One city's whole history. A forecast stands in the row of the day it was made, and a reading in the row of its own day. */
export interface City { first: number; days: number; column: (name: string) => Float64Array }

/** The two files of one city as one. The second starts later, and holds the forecasters that only the league asks for. */
export function both(city: City, others: City): City {
  const late = others.first - city.first, kept = new Map<string, Float64Array>();
  return {
    ...city,
    column(name) {
      const had = kept.get(name);
      if (had) return had;
      let got: Float64Array;
      try { got = city.column(name); } catch { got = new Float64Array(city.days).fill(NaN); got.set(others.column(name), late); }
      kept.set(name, got);
      return got;
    },
  };
}

export function readCity(about: Columns, bytes: ArrayBuffer): City {
  const { days, missing, columns } = about, byte = new Uint8Array(bytes), half = byte.length / 2, kept = new Map<string, Float64Array>();
  if (bytes.byteLength !== days * columns.length * 2) throw new Error('This city’s file and the list of its columns are not of the same day.');
  return {
    first: dayOf(about.first), days,
    column(name) {
      const at = columns.findIndex(([n]) => n === name), had = kept.get(name);
      if (had) return had;
      if (at < 0) throw new Error(`There is no column ${name}.`);
      const by = columns[at]![1], out = new Float64Array(days);
      for (let d = 0; d < days; d++) { const i = at * days + d, whole = ((byte[half + i]! << 24) >> 16) | byte[i]!; out[d] = whole === missing ? NaN : whole / by; }
      kept.set(name, out);
      return out;
    },
  };
}
