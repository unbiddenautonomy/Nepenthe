/** Fingerprints. Two bars with the same fingerprint have the same notes. */
import { compose, type Note } from './composer.ts';
import { hash } from './dice.ts';
import { SIDE, type Track } from './track.ts';

export const notesHash = (notes: readonly Note[], start = 0): number => notes.reduce((h, n) => hash(h, n.sound, n.step, n.length, n.key, n.loud), start);
export const hex = (h: number): string => h.toString(16).padStart(8, '0');
/** Every note of a track's first two sides. */
export function trackHash(track: Track): string {
  let h = 0;
  for (let bar = 0; bar < SIDE * 2; bar++) h = notesHash(compose(track, bar).notes, h);
  return hex(h);
}
