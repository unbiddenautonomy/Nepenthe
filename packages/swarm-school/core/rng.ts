/**
 * Noise that is worked out and never stored. The noise for a brain number is a hash of the run's seed, the
 * generation, the pair and the number's place, so a whole past generation can be rebuilt from its middle brain.
 *
 * The hash is PCG's 32-bit output step over one congruential step, the form that Jarzynski and Olano recommend for
 * nesting in "Hash functions for GPU rendering" (2020). The constants are from O'Neill's PCG library.
 */
import { cosineOfTurn, f32, logOfPart } from './maths.ts';

export const PCG = { multiply: 747796405, add: 2891336453, mix: 277803737 } as const;
export const WEYL = 0x9e3779b9, SECOND = 0x68e31da4;

export function pcg(value: number): number {
  const state = (Math.imul(value, PCG.multiply) + PCG.add) >>> 0;
  const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, PCG.mix) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/**
 * The part of the key that one pair of creatures shares. Generations count from 1. Generation 0 is where a new
 * network's first numbers come from.
 */
export const pairKey = (seed: number, generation: number, pair: number): number => pcg((pcg((seed + Math.imul(WEYL, generation)) >>> 0) + pair) >>> 0);

/**
 * One Gaussian number, by Box and Muller. Both uniforms are odd numbers over 2^24, which 32 bits hold exactly, so
 * neither can be 0 or 1 and no device has to round them. The largest noise there can be is 5.77.
 */
export function noiseAt(key: number, j: number): number {
  const k = pcg((key + j) >>> 0), n = ((pcg(k) >>> 9) << 1) | 1, turn = f32((((pcg((k ^ SECOND) >>> 0) >>> 9) << 1) | 1) / 16777216);
  return f32(f32(Math.sqrt(f32(-2 * logOfPart(n)))) * cosineOfTurn(turn));
}

export const noise = (seed: number, generation: number, pair: number, j: number): number => noiseAt(pairKey(seed, generation, pair), j);

/** Mulberry32: a plain seeded stream, for everything that is not a brain. */
export function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fingerprint of some text, or of the exact bits of some numbers, as eight hexadecimal digits. */
export function fingerprint(of: string | Float32Array): string {
  let h = 0;
  if (typeof of === 'string') for (let i = 0; i < of.length; i++) h = pcg((h + of.charCodeAt(i)) >>> 0);
  else { const bits = new Uint32Array(of.buffer, of.byteOffset, of.length); for (let i = 0; i < bits.length; i++) h = pcg((h + bits[i]!) >>> 0); }
  return h.toString(16).padStart(8, '0');
}
