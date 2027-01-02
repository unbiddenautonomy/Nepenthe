/** The chords: short stabs whose filter opens through a section, and the same notes held softly under them. */
import type { Flavour } from '../core/style.ts';
import { exp2, hertz } from '../core/maths.ts';
import { CONTROL, fall, Filter, Line, Noise, pulse, quickSine, saw, type Stereo } from './parts.ts';

/** One note's own wave, made of a few strands spread from left to right. */
interface Strand { cents: number; pan: number; loud: number; up: number }
interface Patch {
  wave: 'electric piano' | 'saw' | 'reed';
  strands: readonly Strand[];
  /** The filter's cutoff when shut and how many octaves it opens, how far a stab throws it, and how fast that falls back. */
  shut: number; opens: number; throws: number; falls: number; ring: number;
  /** In seconds: how the level comes in, sinks towards `holds`, and leaves. */
  attack: number; sinks: number; holds: number; leaves: number;
}
const strands = (spread: readonly number[], up = 0, loud = 1): Strand[] => spread.map((cents, i) => ({ cents, pan: spread.length === 1 ? 0 : (i % 2 ? 1 : -1) * (1 - Math.floor(i / 2) / (spread.length / 2)) * 0.9, loud, up }));
const STABS: Record<Flavour['chords'], Patch> = {
  'electric piano': { wave: 'electric piano', strands: strands([0]), shut: 700, opens: 3.7, throws: 0.7, falls: 0.12, ring: 0.05, attack: 0.0012, sinks: 0.55, holds: 0.12, leaves: 0.11 },
  'wide saws': { wave: 'saw', strands: strands([-24, 21, -11, 13, -4, 5]), shut: 340, opens: 4.5, throws: 1.1, falls: 0.16, ring: 0.12, attack: 0.005, sinks: 0.35, holds: 0.62, leaves: 0.09 },
  reeds: { wave: 'reed', strands: [...strands([-2, 9]), ...strands([4], 1, 0.7), ...strands([-3], -1, 0.5)], shut: 480, opens: 3.5, throws: 0.6, falls: 0.1, ring: 0.1, attack: 0.03, sinks: 0.3, holds: 0.85, leaves: 0.05 },
};
const HELD: Record<Flavour['chords'], Patch> = {
  'electric piano': { wave: 'saw', strands: [...strands([-9, 8, -3, 4], 0, 1.5), ...strands([-4, 5], -1, 1.1)], shut: 340, opens: 2.6, throws: 0, falls: 0.1, ring: 0, attack: 0.22, sinks: 1, holds: 1, leaves: 0.28 },
  'wide saws': { wave: 'saw', strands: [...strands([-22, 19, -9, 11], 0, 1.4), ...strands([-6, 7], -1, 1)], shut: 340, opens: 4.2, throws: 0, falls: 0.1, ring: 0.05, attack: 0.09, sinks: 1, holds: 1, leaves: 0.2 },
  reeds: { wave: 'reed', strands: [...strands([-2, 9], 0, 1.4), ...strands([4], 1, 0.7), ...strands([-3, 5], -1, 1.2)], shut: 420, opens: 2.8, throws: 0, falls: 0.1, ring: 0, attack: 0.16, sinks: 1, holds: 1, leaves: 0.22 },
};

const HANDS = 4;
/** One press of the hand: four notes that start, sink and leave together. */
class Press {
  readonly phases: Float64Array; readonly steps: Float64Array;
  level = 0; loud = 0; left = 0; sunk = 1; age = 0;
  constructor(size: number) { this.phases = new Float64Array(size); this.steps = new Float64Array(size); }
}

class Layer {
  private readonly p: Patch; private readonly rate: number; private readonly noise = new Noise(40); private turn = 0;
  private readonly presses: Press[]; private thrown = 0; private readonly filters: Filter[];
  private readonly pans: { left: number; right: number }[]; private readonly spare: boolean[]; private readonly fuller: number;
  /** Leaves out the strands a slow device can do without, and lifts the rest to the same loudness. */
  thin = false;
  private readonly left = new Float64Array(CONTROL); private readonly right = new Float64Array(CONTROL); private readonly waveLeft = new Float64Array(CONTROL); private readonly waveRight = new Float64Array(CONTROL);
  constructor(patch: Patch, rate: number, presses: number) {
    this.p = patch; this.rate = rate;
    this.presses = Array.from({ length: presses }, () => new Press(HANDS * patch.strands.length * 2));
    this.filters = [0, 1, 2, 3].map(() => new Filter(rate));
    this.pans = patch.strands.map((s) => ({ left: s.loud * Math.sqrt((1 - s.pan) / 2), right: s.loud * Math.sqrt((1 + s.pan) / 2) }));
    // The second pair of each octave can go. The outer pair keeps the width.
    this.spare = patch.strands.map((s, i) => [2, 3].includes(i - patch.strands.findIndex((x) => x.up === s.up)));
    const power = (list: readonly Strand[]) => list.reduce((sum, s) => sum + s.loud * s.loud, 0);
    this.fuller = Math.sqrt(power(patch.strands) / power(patch.strands.filter((_, i) => !this.spare[i])));
  }
  start(keys: readonly number[], loud: number, samples: number): void {
    const press = this.presses[this.turn++ % this.presses.length]!, { strands: list } = this.p;
    for (let n = 0; n < HANDS; n++) list.forEach((s, i) => {
      const at = (n * list.length + i) * 2, key = keys[n] ?? keys[0]!;
      press.steps[at] = hertz(key + s.cents / 100 + 12 * s.up) / this.rate;
      // Strands start at different places in their waves, or each stab would open with a snap.
      press.phases[at] = this.p.wave === 'electric piano' ? 0 : (this.noise.next() + 1) / 2;
      press.phases[at + 1] = 0;
    });
    press.loud = loud; press.left = samples; press.sunk = 1; press.level = 0; press.age = 0;
    this.thrown = 0.5 + 0.5 * loud;
  }
  hush(): void { for (const press of this.presses) press.left = 0; }
  /** `open` is how far the section has opened the filter, from 0 to 1. */
  render(out: Stereo, from: number, to: number, open: number, bright: number): void {
    const { p, rate } = this;
    if (this.presses.every((x) => x.left <= 0 && x.level < 0.0001)) return;
    const attack = 1 - fall(p.attack, rate), sink = 1 - fall(p.sinks, rate), leave = fall(p.leaves, rate), back = fall(p.falls, rate);
    const [a, b, c, d] = this.filters as [Filter, Filter, Filter, Filter];
    for (let start = from; start < to; start += CONTROL) {
      const end = Math.min(to, start + CONTROL), cutoff = Math.min(15000, p.shut * exp2(p.opens * open + p.throws * this.thrown + bright * 0.6 - 0.3));
      a.tune(cutoff, p.ring); b.tune(cutoff, p.ring); c.tune(cutoff * 1.1, 0.1); d.tune(cutoff * 1.1, 0.1);
      this.left.fill(0); this.right.fill(0);
      for (const press of this.presses) if (press.left > 0 || press.level >= 0.0001) {
        this.strike(press, end - start);
        const full = this.thin ? this.fuller : 1;
        for (let i = 0; i < end - start; i++) {
          if (press.left > 0) { press.left--; press.level += (press.loud - press.level) * attack; } else press.level *= leave;
          press.sunk += (p.holds - press.sunk) * sink;
          const level = press.level * press.sunk * full;
          this.left[i]! += this.waveLeft[i]! * level; this.right[i]! += this.waveRight[i]! * level;
        }
      }
      for (let i = start; i < end; i++) {
        this.thrown *= back;
        a.run(this.left[i - start]!); b.run(this.right[i - start]!); c.run(a.low); d.run(b.low);
        out.left[i]! += c.low * 0.2; out.right[i]! += d.low * 0.2;
      }
    }
  }
  /** Works out the next few samples of a press. One strand at a time is much quicker than one sample at a time. */
  private strike(press: Press, n: number): void {
    const { waveLeft: l, waveRight: r, pans, p: { wave } } = this;
    if (wave === 'electric piano') { for (let i = 0; i < n; i++) l[i] = r[i] = this.piano(press); return; }
    l.fill(0); r.fill(0);
    for (let s = 0, at = 0; at < press.steps.length; s++, at += 2) {
      if (this.thin && this.spare[s % pans.length]) continue;
      const step = press.steps[at]!, pan = pans[s % pans.length]!, toLeft = pan.left, toRight = pan.right;
      let phase = press.phases[at]!;
      for (let i = 0; i < n; i++) {
        phase += step; if (phase >= 1) phase -= 1;
        const w = wave === 'saw' ? saw(phase, step) : pulse(phase, step, 0.12) * 0.9;
        l[i]! += w * toLeft; r[i]! += w * toRight;
      }
      press.phases[at] = phase;
    }
  }
  /**
   * A small bar of metal struck by a hammer, near a pickup. One wave bends another: slowly for the body, which
   * dulls as it rings, and at fourteen times the note for the short chime at the front.
   */
  private piano(press: Press): number {
    const t = press.age++ / this.rate, body = 0.34 * press.loud * (0.3 + 0.7 / (1 + t * 6)), chime = 0.2 * press.loud / (1 + t * 30);
    let sum = 0;
    for (let n = 0; n < HANDS; n++) {
      const at = n * 2, step = press.steps[at]!;
      let phase = press.phases[at]! + step; if (phase >= 1) phase -= 1;
      let bell = press.phases[at + 1]! + step * 14; bell -= Math.floor(bell);
      press.phases[at] = phase; press.phases[at + 1] = bell;
      const x = quickSine(phase + body * quickSine(phase)) * 0.8 + quickSine(phase + chime * quickSine(bell)) * 0.35;
      // The pickup hears one side of the swing more than the other.
      sum += x + 0.22 * x * x - 0.08;
    }
    return sum * 1.5;
  }
}

/** Two short lines whose lengths sway, one for each ear. It turns one sound into several players. */
class Sway {
  private readonly line: Line; private phase = 0; private readonly rate: number; private readonly depth: number; private readonly mix: number;
  constructor(rate: number, depth: number, mix: number) { this.rate = rate; this.depth = depth; this.mix = mix; this.line = new Line(Math.ceil(rate * 0.03)); }
  render({ left, right }: Stereo, from: number, to: number): void {
    const { rate, depth, mix } = this;
    for (let i = from; i < to; i++) {
      this.phase += 0.55 / rate; if (this.phase >= 1) this.phase -= 1;
      this.line.write((left[i]! + right[i]!) / 2);
      const a = this.line.read(rate * (0.0085 + depth * quickSine(this.phase))), b = this.line.read(rate * (0.0117 + depth * quickSine(this.phase + 0.29)));
      left[i] = left[i]! + (a - b * 0.25) * mix; right[i] = right[i]! + (b - a * 0.25) * mix;
    }
  }
}

export class Chords {
  private readonly stabs: Layer; private readonly held: Layer; private readonly sway: Sway | null; private readonly bright: number;
  constructor(patch: Flavour['chords'], rate: number, bright: number) {
    this.stabs = new Layer(STABS[patch], rate, 3); this.held = new Layer(HELD[patch], rate, 2); this.bright = bright;
    this.sway = patch === 'electric piano' ? new Sway(rate, 0.0016, 0.6) : null;
  }
  thin(): void { this.stabs.thin = this.held.thin = true; }
  stab(keys: readonly number[], loud: number, samples: number): void { this.stabs.start(keys, loud, samples); }
  hold(keys: readonly number[], loud: number, samples: number): void { this.held.start(keys, loud, samples); }
  /** Lets go of every key. */
  hush(): void { this.stabs.hush(); this.held.hush(); }
  render(out: Stereo, from: number, to: number, open: number): void {
    this.stabs.render(out, from, to, open, this.bright);
    this.held.render(out, from, to, open, this.bright);
    this.sway?.render(out, from, to);
  }
}
