import { ln } from './maths.ts';

/**
 * One seeded generator with named streams. Every module and every shock draws from its own stream, so one
 * part of the market drawing more numbers never changes what another part draws.
 */
export interface Stream {
  /** A whole number from 0 to 2^32 - 1. */
  bits(): number;
  /** A fraction from 0 up to, but not including, 1. */
  next(): number;
  /** A whole number from 0 up to, but not including, n. */
  below(n: number): number;
  /** A draw from the normal curve with mean 0 and spread 1. */
  normal(): number;
  /** A draw from the exponential curve with mean 1. */
  exponential(): number;
}

/** Four well-mixed words from a piece of text. */
function words(text: string): [number, number, number, number] {
  let a = 1779033703, b = 3144134277, c = 1013904242, d = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    a = b ^ Math.imul(a ^ k, 597399067);
    b = c ^ Math.imul(b ^ k, 2869860233);
    c = d ^ Math.imul(c ^ k, 951274213);
    d = a ^ Math.imul(d ^ k, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  return [a, b ^ a, c ^ a, d ^ a];
}

/** `stream('k3f9q1', 'noise', 'CLUB')` is the same run of numbers on every device. */
export function stream(seed: string, ...name: (string | number)[]): Stream {
  let [a, b, c, d] = words([seed, ...name].join('\u0000'));
  let spare = NaN;
  // sfc32, by Chris Doty-Humphrey, public domain.
  const bits = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  const next = (): number => ((bits() >>> 5) * 67108864 + (bits() >>> 6)) / 9007199254740992;
  for (let i = 0; i < 15; i++) bits();
  return {
    bits, next,
    below: (n) => Math.floor(next() * n),
    normal() {
      if (spare === spare) { const z = spare; spare = NaN; return z; }
      for (;;) {
        const u = 2 * next() - 1, v = 2 * next() - 1, s = u * u + v * v;
        if (s >= 1 || s === 0) continue;
        const f = Math.sqrt((-2 * ln(s)) / s);
        spare = v * f;
        return u * f;
      }
    },
    exponential: () => -ln(1 - next()),
  };
}
