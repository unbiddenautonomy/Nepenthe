import type { Ticker } from '@nepenthe/market-core';
import type { Label } from './verdict.ts';

export type Neighbour = { text: string; ticker: Ticker; label: Label; near: number };
export type NeighbourLines = [text: string, ticker: Ticker, label: Label][];

/** The training headlines closest in meaning to a line. The file holds one byte a number, in the order of the lines. */
export function nearest(vector: ArrayLike<number>, file: Int8Array, lines: NeighbourLines, count = 3): Neighbour[] {
  const n = vector.length;
  return lines.map(([text, ticker, label], i) => {
    let sum = 0, size = 0;
    for (let j = 0; j < n; j++) { const x = file[i * n + j]!; sum += x * vector[j]!; size += x * x; }
    return { text, ticker, label, near: sum / Math.sqrt(size || 1) };
  }).sort((a, b) => b.near - a.near).slice(0, count);
}
