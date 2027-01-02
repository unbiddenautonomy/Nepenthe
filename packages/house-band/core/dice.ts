/**
 * Every choice the band makes comes from here. A choice is a hash of whole numbers and a label that names it,
 * so the same question always gets the same answer, and a new choice never reshuffles the old ones.
 */
type Part = number | string;

function fold(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}

/** A whole number from 0 up to 2^32. */
export function hash(...parts: readonly Part[]): number {
  let h = 0x9e3779b9;
  for (const p of parts) {
    h = Math.imul(h ^ (typeof p === 'string' ? fold(p) : p | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** A fraction from 0 up to, but never, 1. */
export const chance = (...parts: readonly Part[]): number => hash(...parts) / 4294967296;

export const pick = <T>(list: readonly T[], ...parts: readonly Part[]): T => list[hash(...parts) % list.length]!;

/**
 * Another place in a list for every roll of the visitor's dice. Roll 0 is the place the band wrote. The walk goes
 * through the whole list before it comes round, so two rolls in a row never land on the same one.
 */
export function rolled(written: number, size: number, roll: number, ...parts: readonly Part[]): number {
  if (!roll || size < 2) return written;
  const strides = Array.from({ length: size - 1 }, (_, i) => i + 1).filter((n) => { let a = size, b = n; while (b) [a, b] = [b, a % b]; return a === 1; });
  return (written + roll * pick(strides, ...parts, 'walk')) % size;
}

/** A whole number between two ends, both included. */
export const between = ([low, high]: readonly [number, number], ...parts: readonly Part[]): number => low + (hash(...parts) % (high - low + 1));
