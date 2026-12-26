/**
 * Loudness the way broadcasters measure it (ITU-R BS.1770): hearing-weighted, in blocks of 0.4 seconds, with the
 * quiet ones left out. Also the true peak, looked for between the samples too.
 */
import type { Stereo } from '../../packages/house-band/synth/parts.ts';

type Section = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];
/** The two filters of BS.1770, worked out for any sample rate as libebur128 does. */
function weights(rate: number): Section[] {
  const shelf = ((): Section => {
    const k = Math.tan((Math.PI * 1681.974450955533) / rate), q = 0.7071752369554196, vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416, a0 = 1 + k / q + k * k;
    return [(vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0];
  })();
  const k = Math.tan((Math.PI * 38.13547087602444) / rate), q = 0.5003270373238773, a0 = 1 + k / q + k * k;
  return [shelf, [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]];
}
function weigh(x: Float32Array, rate: number): Float64Array {
  const out = Float64Array.from(x);
  for (const [b0, b1, b2, a1, a2] of weights(rate)) for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < out.length; i++) {
    const v = out[i]!, y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y;
  }
  return out;
}
const decibels = (power: number) => -0.691 + 10 * Math.log10(power);
export function loudness(sound: Stereo, rate: number): number {
  const sides = [weigh(sound.left, rate), weigh(sound.right, rate)], hop = Math.round(rate * 0.1), hops: number[] = [];
  for (let at = 0; at + hop <= sides[0]!.length; at += hop) { let sum = 0; for (const s of sides) for (let i = at; i < at + hop; i++) sum += s[i]! * s[i]!; hops.push(sum / hop); }
  const blocks = hops.slice(3).map((_, i) => (hops[i]! + hops[i + 1]! + hops[i + 2]! + hops[i + 3]!) / 4), mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  const heard = blocks.filter((p) => decibels(p) > -70);
  if (!heard.length) return -Infinity;
  const gate = decibels(mean(heard)) - 10;
  return decibels(mean(heard.filter((p) => decibels(p) > gate)));
}
const TAPS = 12;
export function truePeak({ left, right }: Stereo): number {
  let most = 0;
  const kernels = [0.25, 0.5, 0.75].map((d) => Array.from({ length: 2 * TAPS }, (_, i) => { const x = i - TAPS + 1 - d, w = 0.5 + 0.5 * Math.cos((Math.PI * x) / TAPS); return (Math.sin(Math.PI * x) / (Math.PI * x)) * w; }));
  for (const s of [left, right]) for (let i = 0; i < s.length; i++) {
    const v = Math.abs(s[i]!);
    most = Math.max(most, v);
    // Between two samples a wave can only pass the peak when the samples beside it are already high.
    if (v > most * 0.7 && i >= TAPS && i < s.length - TAPS) for (const k of kernels) { let y = 0; for (let j = 0; j < 2 * TAPS; j++) y += k[j]! * s[i - TAPS + 1 + j]!; most = Math.max(most, Math.abs(y)); }
  }
  return 20 * Math.log10(most);
}
