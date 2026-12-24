import type { Ticker } from '@nepenthe/market-core';
import { namedRoom, nearestRoom } from './rooms.ts';
import { LABELS, type Label, type Verdict } from './verdict.ts';

/** The trained half of the embedding reader: three sets of 384 weights and a bias, and a vector for each room. */
export interface Head { model: string; revision: string; dtype: string; weights: Float32Array; rooms: Record<Ticker, Float32Array> }
export interface HeadFile { model: string; revision: string; dtype: string; weights: string; rooms: Record<Ticker, string> }

const floats = (text: string): Float32Array => {
  const raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
};
export const openHead = (f: HeadFile): Head => ({
  ...f, weights: floats(f.weights), rooms: Object.fromEntries(Object.entries(f.rooms).map(([k, v]) => [k, floats(v)])) as Record<Ticker, Float32Array>,
});

/** The chance of each label, in the order of LABELS. */
export function chances(vector: ArrayLike<number>, weights: Float32Array): number[] {
  const n = vector.length, sums = LABELS.map((_, k) => {
    let s = weights[k * (n + 1) + n]!;
    for (let i = 0; i < n; i++) s += weights[k * (n + 1) + i]! * vector[i]!;
    return s;
  });
  const top = Math.max(...sums), raised = sums.map((s) => Math.exp(s - top)), all = raised.reduce((a, b) => a + b, 0);
  return raised.map((r) => r / all);
}
export const labelOf = (p: number[]): Label => LABELS[p.indexOf(Math.max(...p))]!;

export function judge(text: string, vector: ArrayLike<number>, head: Head): Verdict {
  const p = chances(vector, head.weights), ranked = [...p].sort((a, b) => b - a);
  return { ticker: namedRoom(text) ?? nearestRoom(vector, head.rooms), score: Math.round((p[0]! - p[1]!) * 100), confidence: Math.round((ranked[0]! - ranked[1]!) * 100) };
}
