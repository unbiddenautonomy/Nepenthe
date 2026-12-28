/**
 * The whole forecast of one run, as the page shows it: `forecast.json` for the cities, and one file for each layer of the map.
 * Hours count from the start of the run, which is midnight in UTC and 5:30 AM in India.
 */
import { dayOf } from './days.ts';

export type Model = 'ai' | 'physics';
export type Shown = 'temperature' | 'rain' | 'wind' | 'humidity' | 'cloud' | 'pressure';
export type Field = Shown | 'from' | 'gust';
/** What the files of the map hold. The wind's two halves make its speed and its direction. */
export type Layer = 'temperature' | 'rain' | 'east' | 'north';
type Row = readonly (number | null)[];

export interface Forecast {
  v: 1; run: string; steps: Record<Model, number[]>;
  map: { north: number; west: number; step: number; rows: number; columns: number; layers: Record<Layer, [by: number, plus: number]> };
  physics: Record<Field, Row[]>; ai: Record<Exclude<Field, 'gust'>, Row[]>;
  /** The coldest, middle and warmest tenth of ECMWF's fifty other runs at 5:30 PM, and in how many of a hundred it rains 1 mm or 10 mm in a day, or gusts over 54 km/h. */
  ensemble: { low_middle_high: [Row[], Row[], Row[]]; wet: Row[]; soaked: Row[]; blown: Row[] };
}

export const HOUR = 3_600_000, LAST = 360, SIX = 6;
export const startOf = (f: Pick<Forecast, 'run'>): number => dayOf(f.run) * 24 * HOUR;
export const hourAt = (f: Pick<Forecast, 'run'>, time: number): number => Math.max(0, Math.min(LAST, (time - startOf(f)) / HOUR));

/** The two steps around an hour, and how far it is between them. */
export function around(steps: readonly number[], hour: number): { i: number; share: number } {
  let i = 0;
  while (i < steps.length - 2 && steps[i + 1]! <= hour) i++;
  return { i, share: Math.min(1, Math.max(0, (hour - steps[i]!) / (steps[i + 1]! - steps[i]!))) };
}

/** What a model says for a city at any hour. Rain is what falls in the six hours that hold it. The rest lies on a line between two steps. */
export function valueAt(f: Forecast, model: Model, field: Field, city: number, hour: number): number | null {
  const row = (f[model] as Partial<Record<Field, Row[]>>)[field]?.[city];
  if (!row) return null;
  if (field === 'rain') return row[Math.max(0, Math.min(row.length - 1, Math.ceil(hour / SIX) - 1))] ?? null;
  const { i, share } = around(f.steps[model], hour), a = row[i] ?? null, b = row[i + 1] ?? null;
  if (a === null || b === null) return share < 0.5 ? a : b;
  // Directions turn the short way round.
  if (field === 'from') return (a + (((b - a + 540) % 360) - 180) * share + 360) % 360;
  return a + (b - a) * share;
}

/** Where the two models are furthest apart on temperature in a stretch of hours, looked at every six. */
export function widest(f: Forecast, city: number, from: number, to: number): { hour: number; ai: number; physics: number } | null {
  let best: { hour: number; ai: number; physics: number } | null = null;
  for (let hour = Math.ceil(from / SIX) * SIX; hour <= Math.min(to, LAST); hour += SIX) {
    const ai = valueAt(f, 'ai', 'temperature', city, hour), physics = valueAt(f, 'physics', 'temperature', city, hour);
    if (ai !== null && physics !== null && (!best || Math.abs(ai - physics) > Math.abs(best.ai - best.physics))) best = { hour, ai, physics };
  }
  return best;
}

/** The day with the best chance of rain, among the days that begin in a stretch of hours or are under way in it. A day runs from 5:30 AM to 5:30 AM. */
export function wettest(f: Forecast, city: number, from: number, to: number): { hour: number; chance: number } | null {
  let best: { hour: number; chance: number } | null = null;
  f.ensemble.wet[city]?.forEach((chance, d) => { if (chance !== null && d * 24 + 18 > from && d * 24 + 12 < to && (!best || chance > best.chance)) best = { hour: d * 24 + 12, chance }; });
  return best;
}

/** A layer of the map: a frame every six hours, each written as its change from the one before. */
export function readLayer(f: Forecast, bytes: ArrayBuffer): Uint8Array {
  const out = new Uint8Array(bytes), size = f.map.rows * f.map.columns;
  if (out.length !== size * (LAST / SIX + 1)) throw new Error('This layer and the forecast are not of the same day.');
  for (let i = size; i < out.length; i++) out[i]! += out[i - size]!;
  return out;
}

/** What a byte of a layer stands for: °C, millimetres in six hours, or kilometres an hour. */
export function meaning(f: Forecast, layer: Layer): (byte: number) => number {
  const [by, plus] = f.map.layers[layer];
  if (layer === 'rain') return (byte) => (byte / by - plus) ** 2;
  return layer === 'temperature' ? (byte) => byte / by - plus : (byte) => (byte / by - plus) * 3.6;
}
