import type { Ticker } from '@nepenthe/market-core';

/** What a reader makes of one headline. Both readers answer in this shape, so the market never knows which one ran. */
export interface Verdict {
  /** The room it is about, `*` for the whole building, or null when it names none and is spiked. */
  ticker: Ticker | '*' | null;
  /** From -100 for terrible news to 100 for wonderful. */
  score: number;
  /** How sure the reader is, from 0 to 100. It says nothing of how big the news is. */
  confidence: number;
}
export type Label = 'good' | 'bad' | 'neutral';
export const LABELS: Label[] = ['good', 'bad', 'neutral'];
