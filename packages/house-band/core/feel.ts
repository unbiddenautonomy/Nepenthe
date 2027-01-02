/**
 * What a visitor can ask of a track without changing which track it is. Each one runs from -1 to 1, and 0 is as the
 * band wrote it. The composer reads the mood and how busy each part is. The mix reads the brightness, the space and the pump.
 */
import { above, modulo, SEVEN, type Key } from './harmony.ts';
import type { Loop } from './style.ts';

export interface Feel {
  /** Dark to bright. */
  bright: number;
  /** Dry to deep. */
  space: number;
  /** Calm to busy. */
  drums: number;
  /** Sad to warm. */
  mood: number;
  /** How far the band dips under each kick, from not at all to all the way. */
  pump: number;
  /** Calm to busy, for the three players who play notes. */
  bassBusy: number; chordsBusy: number; tuneBusy: number;
}
export const FEELS = ['bright', 'space', 'drums', 'mood', 'pump', 'bassBusy', 'chordsBusy', 'tuneBusy'] as const satisfies readonly (keyof Feel)[];
export const AS_WRITTEN: Feel = { bright: 0, space: 0, drums: 0, mood: 0, pump: 0, bassBusy: 0, chordsBusy: 0, tuneBusy: 0 };
/** Whether two feels write the same notes. Brightness, space and pump change the sound alone. */
export const sameNotes = (a: Feel, b: Feel): boolean => (['drums', 'mood', 'bassBusy', 'chordsBusy', 'tuneBusy'] as const).every((f) => a[f] === b[f]);

const MAJOR = 4, THIRD = 2, FIFTH = 4, SEVENTH = 6, FAINTEST = 0.2;
const third = (key: Key, degree: number): number => above(key, degree + 2) - above(key, degree);
/**
 * Leans a loop of chords towards sad or warm. Every chord has a neighbour two steps down or up that shares most of
 * its notes and has the other kind of third, so the tune still fits. A little asks for half of the chords that can
 * change, from the end of the loop, and a lot asks for all of them. The first chord on the key's own note stays.
 */
export function lean(key: Key, loop: Loop, mood: number): Loop {
  const amount = Math.abs(mood), warm = mood > 0, home = loop.indexOf(0);
  if (amount < FAINTEST) return loop;
  const major = (d: number) => third(key, d) === MAJOR, can = loop.flatMap((d, i) => (major(d) !== warm && i !== home ? [i] : []));
  const move = new Set(can.slice(Math.floor(can.length * (1 - Math.min(1, amount * 1.25)))));
  const moved = loop.map((d, i) => (move.has(i) ? modulo(d + (warm ? 2 : -2), SEVEN) : d));
  // A loop with nothing left to change moves somewhere it would have stood still, or else in its last bar.
  if (!can.length) { const still = moved.findIndex((d, i) => i > 0 && d === moved[i - 1]); moved[still > 0 ? still : moved.length - 1] = !warm ? FIFTH : still > 0 ? SEVENTH : THIRD; }
  return moved as unknown as Loop;
}
