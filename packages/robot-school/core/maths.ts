/**
 * The two functions that the noise needs and that browsers may round their own way. They use nothing but sums,
 * products and one division in 32 bits. Copied from Swarm school (`packages/swarm-school/core/maths.ts`), where the
 * constants were worked out and tested. A room's package never imports another room's.
 */
export const f32 = Math.fround;

const TAU = 6.283185307179586;
/** sin(2 pi z) as a sum of odd powers of z, for z from -1/4 to 1/4. */
const SINE: readonly number[] = Array.from({ length: 6 }, (_, i) => {
  let term = TAU;
  for (let k = 1; k <= i; k++) term *= (-TAU * TAU) / (2 * k * (2 * k + 1));
  return f32(term);
});
const [S1, S3, S5, S7, S9, S11] = SINE as [number, number, number, number, number, number];

/** cos(2 pi u) for u from 0 to 1. */
export function cosineOfTurn(u: number): number {
  const half = f32(u - 0.5), z = f32((half < 0 ? -half : half) - 0.25), q = f32(z * z);
  let s = f32(S9 + f32(q * S11));
  s = f32(S7 + f32(q * s)); s = f32(S5 + f32(q * s)); s = f32(S3 + f32(q * s)); s = f32(S1 + f32(q * s));
  return f32(z * s);
}

/** 2 to the power -i, for i from 0 to 24. */
const HALVES = Float32Array.from({ length: 25 }, (_, i) => 1 / (1 << i));
const LN2 = f32(0.6931471805599453);
const [L1, L3, L5, L7, L9] = [2, 2 / 3, 2 / 5, 2 / 7, 2 / 9].map(f32) as [number, number, number, number, number];
/** The largest whole number whose mantissa stays under the square root of 2, with 23 bits after the point. */
const ROOT2 = f32(1.41421356);

/** The natural logarithm of n / 2^24, for a whole number n from 1 to 2^24 - 1. */
export function logOfPart(n: number): number {
  const top = 31 - Math.clz32(n);
  let m = f32(n * HALVES[top]!), e = top - 24;
  if (m > ROOT2) { m = f32(m * 0.5); e++; }
  const s = f32(f32(m - 1) / f32(m + 1)), q = f32(s * s);
  let r = f32(L7 + f32(q * L9));
  r = f32(L5 + f32(q * r)); r = f32(L3 + f32(q * r)); r = f32(L1 + f32(q * r));
  return f32(f32(e * LN2) + f32(s * r));
}
