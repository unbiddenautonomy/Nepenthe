import type { Way } from '../units.ts';

/** News reaching one company. It never touches the price: it changes what traders do. */
export interface Shock {
  /** Names the shock's own random stream. */
  key: string;
  /** What it is news about. Later lines of one story replace what was believed before. */
  topic: string;
  /** Where belief goes, as a logarithm: 0.01 is one percent up. */
  belief: number;
  /** The way it leans, or 0 when nobody can tell. */
  way: Way | 0;
  /** How much of a stir it makes, from 0 to 1. */
  stir: number;
  /** How differently value traders read it. */
  doubt: number;
  /** How much further it goes at first than it deserves, as a share, which wears off. */
  excites?: number;
  /** How much of it is still to come out over the days after, as a share. */
  drifts?: number;
  /** How many times as long it takes to go round as a printed line does, when that is not once. */
  pace?: number;
  /** Rumours fade. Stories stand until they are settled. */
  fades: boolean;
}
