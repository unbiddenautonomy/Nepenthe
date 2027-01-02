/** The bass. One note at a time: a string of its own under everything, and a brighter voice above it that small speakers can carry. */
import type { Flavour } from '../core/style.ts';
import { exp2, hertz } from '../core/maths.ts';
import { CONTROL, fall, Filter, quickSine, saw, soften, type Stereo } from './parts.ts';

interface Patch {
  /** How loud the plain low note is, and the voice above it. */
  deep: number; voice: number;
  /** The voice's height over the written note, in octaves, and how far the low note is bent to give it warmth. */
  up: number; drive: number;
  /** The filter: where it rests, how many octaves a note throws it open, how fast it closes, and its ring. */
  rest: number; open: number; close: number; ring: number;
  /** In seconds: how the level comes in, falls while held, and leaves. */
  attack: number; fades: number; leaves: number;
  /** How long a slide from the last note takes. */
  glide: number;
  /** Every note starts its wave at the same place, which keeps fast notes tight. */
  resets: boolean;
}
const PATCHES: Record<Flavour['bass'], Patch> = {
  round: { deep: 0.8, voice: 0.5, up: 1, drive: 1.5, rest: 260, open: 1.7, close: 0.09, ring: 0.2, attack: 0.004, fades: 0.5, leaves: 0.035, glide: 0.008, resets: false },
  gliding: { deep: 0.95, voice: 0.3, up: 1, drive: 2.4, rest: 330, open: 1, close: 0.25, ring: 0.1, attack: 0.012, fades: 2.5, leaves: 0.07, glide: 0.055, resets: false },
  rolling: { deep: 0.6, voice: 0.95, up: 0, drive: 1.4, rest: 210, open: 3.1, close: 0.042, ring: 0.34, attack: 0.0015, fades: 0.12, leaves: 0.012, glide: 0, resets: true },
};

export class Bass {
  private readonly p: Patch; private readonly rate: number; private readonly first: Filter; private readonly second: Filter;
  private low = 0; private high = 0; private key = 0; private goal = 0; private level = 0; private loud = 0; private body = 1; private throw = 0; private left = 0; private bright: number;
  constructor(patch: Flavour['bass'], rate: number, bright: number) {
    this.p = PATCHES[patch]; this.rate = rate; this.bright = bright;
    this.first = new Filter(rate); this.second = new Filter(rate);
  }
  start(key: number, loud: number, samples: number): void {
    if (this.level < 0.001 || !this.p.glide) this.key = key;
    if (this.p.resets || this.level < 0.001) { this.low = 0; this.high = 0; }
    // The level carries over from the last note, since a jump would click.
    this.level *= this.body; this.body = 1;
    this.goal = key; this.loud = loud; this.left = samples; this.throw = 0.6 + 0.4 * loud;
  }
  hush(): void { this.left = 0; }
  render({ left, right }: Stereo, from: number, to: number): void {
    if (this.left <= 0 && this.level < 0.0001) return;
    const { p, rate } = this, attack = 1 - fall(p.attack, rate), leave = fall(p.leaves, rate), fades = fall(p.fades, rate), close = fall(p.close, rate), slide = p.glide ? 1 - fall(p.glide, rate / CONTROL) : 1;
    let step = 0;
    for (let i = from; i < to; i++) {
      if ((i - from) % CONTROL === 0) {
        this.key += (this.goal - this.key) * slide;
        step = hertz(this.key) / rate;
        const cutoff = p.rest * exp2((this.key - 38) / 24 + p.open * this.throw + this.bright * 0.7 - 0.35);
        this.first.tune(cutoff, p.ring); this.second.tune(cutoff * 1.15, p.ring * 0.4);
      }
      if (this.left > 0) { this.left--; this.level += (this.loud - this.level) * attack; } else this.level *= leave;
      this.body *= fades; this.throw *= close;
      this.low += step; this.low -= Math.floor(this.low);
      const fast = step * (1 << p.up);
      this.high += fast; this.high -= Math.floor(this.high);
      this.first.run(saw(this.high, fast)); this.second.run(this.first.low);
      const x = soften((quickSine(this.low) * p.deep + this.second.low * p.voice) * p.drive) * this.level * this.body * 0.8;
      left[i]! += x; right[i]! += x;
    }
  }
}
