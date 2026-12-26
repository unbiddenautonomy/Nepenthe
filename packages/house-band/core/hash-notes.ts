/** Fingerprints. Two bars with the same fingerprint have the same notes. */
import type { Note } from './composer.ts';
import { hash } from './dice.ts';

export const notesHash = (notes: readonly Note[], start = 0): number => notes.reduce((h, n) => hash(h, n.sound, n.step, n.length, n.key, n.loud), start);
export const hex = (h: number): string => h.toString(16).padStart(8, '0');
