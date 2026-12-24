import { readFileSync } from 'node:fs';
import { TICKERS, type Ticker } from '@nepenthe/market-core';
import type { Label } from '../reader/verdict.ts';

export interface Example { text: string; ticker: Ticker; label: Label; set: string }

/** Reads a file of headlines. A line starting with # names the ticker and the label of those below it. */
export function readSet(name: string): Example[] {
  let ticker = 'CLUB' as Ticker, label: Label = 'good';
  const out: Example[] = [];
  for (const line of readFileSync(new URL(`../data/headlines/${name}.txt`, import.meta.url), 'utf8').split('\n')) {
    if (line.startsWith('#')) [, ticker, label] = line.split(' ') as [string, Ticker, Label];
    else if (line.trim()) out.push({ text: line.trim(), ticker, label, set: name });
  }
  return out;
}
export const training = (): Example[] => TICKERS.flatMap((t) => readSet(`train-${t.id.toLowerCase()}`));
