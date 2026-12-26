/** The small pieces every instrument is made of. Plain arithmetic, at any sample rate. */
import { exp2, sine, tangent } from '../core/maths.ts';

const TABLE = 4096, wave = new Float64Array(TABLE + 1);
for (let i = 0; i <= TABLE; i++) wave[i] = sine(i / TABLE);
/** A sine read from a table, quick enough to run for every sample. The angle is in turns. */
export function quickSine(turns: number): number {
  const at = (turns - Math.floor(turns)) * TABLE, i = at | 0;
  return wave[i]! + (wave[i + 1]! - wave[i]!) * (at - i);
}

/** Noise from whole numbers, from -1 up to 1. The same seed gives the same hiss. */
export class Noise {
  private state: number;
  constructor(seed: number) { this.state = seed | 0; }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) | 0;
    return this.state / 2147483648;
  }
}

/** Rounds off the corner where a wave jumps, so that it does not fold back as harshness. `step` is how far the phase moves in a sample. */
export function corner(phase: number, step: number): number {
  if (phase < step) { const t = phase / step; return t + t - t * t - 1; }
  if (phase > 1 - step) { const t = (phase - 1) / step; return t * t + t + t + 1; }
  return 0;
}
export const saw = (phase: number, step: number): number => 2 * phase - 1 - corner(phase, step);
export function pulse(phase: number, step: number, width: number): number {
  const other = phase < width ? phase - width + 1 : phase - width;
  return (phase < width ? 1 : -1) + corner(phase, step) - corner(other, step);
}

/** What to multiply by each sample so that a level falls to about a third in this many seconds. */
export const fall = (seconds: number, rate: number): number => exp2(-1.4426950408889634 / (seconds * rate));

/** Bends loud peaks over and leaves quiet ones alone. Never passes 1. */
export function soften(x: number): number {
  if (x >= 3) return 1;
  if (x <= -3) return -1;
  return (x * (27 + x * x)) / (27 + 9 * x * x);
}

/**
 * One filter with three outputs: what is below the cutoff, around it and above it. It stays steady while the
 * cutoff moves. `ring` runs from 0, flat, towards 1, where it whistles.
 */
export class Filter {
  low = 0; band = 0; high = 0;
  private one = 0; private two = 0; private a1 = 0; private a2 = 0; private a3 = 0; private k = 1;
  private readonly rate: number;
  constructor(rate: number, cutoff = 1000, ring = 0) { this.rate = rate; this.tune(cutoff, ring); }
  tune(cutoff: number, ring: number): void {
    const g = tangent(Math.max(10, Math.min(cutoff, this.rate * 0.45)) / this.rate / 2);
    this.k = 2 - 2 * ring;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  run(x: number): void {
    const v3 = x - this.two, v1 = this.a1 * this.one + this.a2 * v3, v2 = this.two + this.a2 * this.one + this.a3 * v3;
    this.one = 2 * v1 - this.one;
    this.two = 2 * v2 - this.two;
    this.low = v2; this.band = v1; this.high = x - this.k * v1 - v2;
  }
  /** The band output brought to the same height whatever the ring. */
  peak(x: number): number { this.run(x); return this.band * this.k; }
}

/** A line that remembers. Reads may fall between two samples. */
export class Line {
  private readonly memory: Float64Array; private readonly mask: number; private at = 0;
  constructor(longest: number) {
    let size = 2;
    while (size < longest + 4) size *= 2;
    this.memory = new Float64Array(size);
    this.mask = size - 1;
  }
  write(x: number): void { this.memory[this.at] = x; this.at = (this.at + 1) & this.mask; }
  /** A whole number of samples back, where 1 is the sample written last. */
  whole(back: number): number { return this.memory[(this.at - back) & this.mask]!; }
  /** Any distance back, parts of a sample included. */
  read(back: number): number {
    const whole = Math.floor(back), part = back - whole, i = this.at - whole;
    const near = this.memory[i & this.mask]!;
    return part === 0 ? near : near + (this.memory[(i - 1) & this.mask]! - near) * part;
  }
}

/** Where an instrument writes: left and right, added to what is already there. */
export interface Stereo { left: Float32Array; right: Float32Array }
/** How many samples pass between two looks at a slow-moving setting. */
export const CONTROL = 16;
