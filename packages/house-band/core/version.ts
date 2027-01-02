/**
 * A track together with everything a visitor has done to it. It is one plain value: playing it, showing it, putting it
 * in a link and going back to it are all the same value, used in different places.
 */
import { AS_WRITTEN, FEELS, type Feel } from './feel.ts';
import { AS_CAST, type Lineup } from './lineup.ts';
import type { Card } from './link.ts';
import { VOICES, type Voice } from './style.ts';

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

/** One thing with a place of its own: the tempo, a fader or a volume. A fader stands from -100 to 100, and 0 is as written. */
export type Control = 'tempo' | keyof Feel | Voice;
export const CONTROLS: readonly Control[] = ['tempo', ...FEELS, ...VOICES];
export const isFeel = (c: Control): c is keyof Feel => (FEELS as readonly string[]).includes(c);
export const rangeOf = (c: Control): readonly [low: number, high: number] => (c === 'tempo' ? [SLOWEST, FASTEST] : isFeel(c) ? [-FULL, FULL] : [0, FULL]);
/** Where a control stands when nobody has touched it. `own` is the track's own tempo. */
export const usual = (c: Control, own: number): number => (c === 'tempo' ? own : isFeel(c) ? 0 : MIXED);
export const stands = (v: Version, c: Control, own: number): number => (c === 'tempo' ? v.tempo ?? own : isFeel(c) ? Math.round(v.feel[c] * FULL) : v.volumes[c] ?? MIXED);
/** A link holds the faders in steps of 5, so that is how they move. */
const NOTCH = 5;
/** The same version with some of its controls somewhere else, each kept inside its range. */
export function place(v: Version, to: Partial<Record<Control, number>>, own: number): Version {
  let { tempo } = v;
  const feel: Record<string, number> = { ...v.feel }, volumes: Record<string, number> = { ...v.volumes };
  for (const [name, want] of Object.entries(to)) {
    const c = name as Control, [low, high] = rangeOf(c), at = Math.max(low, Math.min(high, isFeel(c) ? Math.round(want / NOTCH) * NOTCH : Math.round(want)));
    if (c === 'tempo') tempo = at === own ? null : at;
    // Adding 0 keeps a minus sign off it, which a link would not bring back.
    else if (isFeel(c)) feel[c] = at / FULL + 0;
    else if (at === MIXED) delete volumes[c]; else volumes[c] = at;
  }
  return { ...v, tempo, feel: feel as unknown as Feel, volumes };
}
