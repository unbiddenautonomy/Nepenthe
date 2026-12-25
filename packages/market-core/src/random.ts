import { ln } from './maths.ts';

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

/**
 * One seeded generator with named streams. Every module and every shock draws from its own stream, so one
 * part of the market drawing more numbers never changes what another part draws.
 */
export class Stream {
  // sfc32, by Chris Doty-Humphrey, public domain.
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  /** The second of each pair of normal draws, kept for the next call. */
  private spare = NaN;

  constructor(name: string) {
    [this.a, this.b, this.c, this.d] = words(name);
    for (let i = 0; i < 15; i++) this.bits();
  }

  /** A whole number from 0 to 2^32 - 1. */
  bits(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** A fraction from 0 up to, but not including, 1. */
  next(): number { return ((this.bits() >>> 5) * 67108864 + (this.bits() >>> 6)) / 9007199254740992; }
  /** A whole number from 0 up to, but not including, n. */
  below(n: number): number { return Math.floor(this.next() * n); }
  /** A draw from the exponential curve with mean 1. */
  exponential(): number { return -ln(1 - this.next()); }
  /** A draw from the normal curve with mean 0 and spread 1. */
  normal(): number {
    const kept = this.spare;
    if (kept === kept) { this.spare = NaN; return kept; }
    for (;;) {
      const u = 2 * this.next() - 1, v = 2 * this.next() - 1, s = u * u + v * v;
      if (s >= 1 || s === 0) continue;
      const f = Math.sqrt((-2 * ln(s)) / s);
      this.spare = v * f;
      return u * f;
    }
  }
}

/** `stream('k3f9q1', 'noise', 'RELIANCE')` is the same run of numbers on every device. */
export const stream = (seed: string, ...name: (string | number)[]): Stream => new Stream([seed, ...name].join('\u0000'));
