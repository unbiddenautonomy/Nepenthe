/**
 * A track together with everything a visitor has done to it. It is one plain value: playing it, showing it, putting it
 * in a link and going back to it are all the same value, used in different places.
 */
import { AS_WRITTEN, type Feel } from './feel.ts';
import { AS_CAST, type Lineup } from './lineup.ts';
import type { Card } from './link.ts';
import type { Voice } from './style.ts';

/** From 0, which is off, to 100. 70 is as the band mixed it, and so is a voice that is left out. */
export type Volumes = { readonly [V in Voice]?: number };
export const MIXED = 70, FULL = 100;
/** The tempos a visitor may ask for, in beats a minute. */
export const SLOWEST = 90, FASTEST = 150;
export interface Version {
  number: number;
  /** Beats a minute, or nothing for the track's own. */
  tempo: number | null;
  feel: Feel; volumes: Volumes; lineup: Lineup;
  card: Card | null;
}
/** A track as the band wrote it. */
export const asWritten = (number: number): Version => ({ number, tempo: null, feel: AS_WRITTEN, volumes: {}, lineup: AS_CAST, card: null });
