/**
 * The swarm's own arithmetic. Browsers and graphics cards may each round a sine or a logarithm their own way, and
 * the shader language only promises a sine to about three places. These use nothing but sums, products and one
 * division in 32 bits, and the shaders hold the same lines, so the twin and the GPU start from the same numbers.
 */
export const f32 = Math.fround;

const TAU = 6.283185307179586;
/** sin(2 pi z) as a sum of odd powers of z, for z from -1/4 to 1/4. */
export const SINE: readonly number[] = Array.from({ length: 6 }, (_, i) => {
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

/** tanh, from Lambert's continued fraction, held flat past 6. It is within 0.00001 everywhere and never reaches 1. */
export const TANH = { limit: 6, top: [1, 4729725 / 34459425, 135135 / 34459425, 990 / 34459425, 1 / 34459425].map(f32), under: [1, 16216200 / 34459425, 945945 / 34459425, 13860 / 34459425, 45 / 34459425].map(f32) } as const;
const [, T1, T2, T3, T4] = TANH.top as [number, number, number, number, number], [, U1, U2, U3, U4] = TANH.under as [number, number, number, number, number];
export function tanh(value: number): number {
  const x = value > 6 ? 6 : value < -6 ? -6 : value, q = f32(x * x);
  let top = f32(T3 + f32(q * T4)), under = f32(U3 + f32(q * U4));
  top = f32(T2 + f32(q * top)); under = f32(U2 + f32(q * under));
  top = f32(T1 + f32(q * top)); under = f32(U1 + f32(q * under));
  top = f32(1 + f32(q * top)); under = f32(1 + f32(q * under));
  return f32(f32(x * top) / under);
}

/** 2 to the power -i, for i from 0 to 24. */
const HALVES = Float32Array.from({ length: 25 }, (_, i) => 1 / (1 << i));
export const LN2 = f32(0.6931471805599453);
export const LOG = [2, 2 / 3, 2 / 5, 2 / 7, 2 / 9].map(f32) as readonly number[];
const [L1, L3, L5, L7, L9] = LOG as [number, number, number, number, number];
/** The largest whole number whose mantissa stays under the square root of 2, with 23 bits after the point. */
export const ROOT2 = f32(1.41421356);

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

/** tan(x) for angles up to about 10 degrees, good to 32 bits. The floors are built with it. */
export function smallTangent(x: number): number {
  const q = x * x;
  return x * (1 + q * (1 / 3 + q * (2 / 15 + q * (17 / 315 + q * (62 / 2835)))));
}

/** What is left of 1 after `x` of a slow loss, which is e to the power of minus x, for an x below 1: its series, without a function that two browsers may round differently. */
export function leftAfter(x: number): number {
  let sum = 1; for (let k = 16; k; k--) sum = 1 - (x / k) * sum;
  return sum;
}
