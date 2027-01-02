/** The tune: a voice without words, a soft square wave, or a plucked string. */
import type { Flavour } from '../core/style.ts';
import { exp2, hertz } from '../core/maths.ts';
import { CONTROL, corner, fall, Filter, Line, Noise, pulse, quickSine, saw, soften, type Stereo } from './parts.ts';

export interface Tune {
  /** `round` closes the mouth of the voice from an ah to an oo. The others ignore it. */
  start(key: number, loud: number, samples: number, round: boolean): void;
  /** Ends the note. A plucked string has already been let go of. */
  hush(): void;
  render(out: Stereo, from: number, to: number): void;
}

/** Where a mouth and throat ring, how loudly in decibels and how widely. An ah, an oo, and the half-closed mouth every note opens from, which is what makes it a syllable. From the usual tables for an alto. */
type Mouth = readonly (readonly [at: number, loud: number, wide: number])[];
const AH: Mouth = [[800, 0, 80], [1150, -4, 90], [2800, -18, 120], [3500, -26, 130]], OO: Mouth = [[350, 0, 70], [720, -9, 80], [2650, -28, 150], [3500, -34, 170]], SHUT: Mouth = [[290, -4, 70], [1950, -20, 130], [2700, -24, 150], [3500, -34, 170]];
interface Singer { cents: number; pan: number; loud: number; octave: number; sway: number }
const SINGERS: readonly Singer[] = [
  { cents: 0, pan: 0, loud: 1, octave: -1, sway: 5.3 }, { cents: -8, pan: -0.8, loud: 0.2, octave: -1, sway: 4.8 }, { cents: 9, pan: 0.8, loud: 0.2, octave: -1, sway: 5.7 },
  { cents: 4, pan: -0.35, loud: 0.13, octave: 0, sway: 5.1 }, { cents: -5, pan: 0.4, loud: 0.13, octave: 0, sway: 5.5 },
];
/** One singer, with four more far behind it, two of them an octave up. Each ear has its own set of ringing filters. */
class Voice implements Tune {
  private readonly rate: number; private readonly noise = new Noise(70); private readonly mouths: Filter[][]; private readonly phases = SINGERS.map((_, i) => i * 0.19); private readonly sways = SINGERS.map((_, i) => i * 0.31);
  private readonly drift = SINGERS.map(() => 0); private readonly soft: Filter[]; private readonly breath: Filter;
  private key = 0; private goal = 0; private level = 0; private loud = 0; private left = 0; private age = 0; private shape = 0; private round = 0; private shut = 0;
  constructor(rate: number) {
    this.rate = rate; this.mouths = [0, 1].map(() => AH.map(() => new Filter(rate))); this.soft = [new Filter(rate, 5200, 0), new Filter(rate, 5200, 0)]; this.breath = new Filter(rate, 3800, 0);
  }
  start(key: number, loud: number, samples: number, round: boolean): void {
    // From silence a singer reaches up to the note. Between notes the voice slides.
    if (this.level < 0.02) { this.key = key - 0.8; this.shape = round ? 1 : 0; this.age = 0; }
    this.goal = key; this.loud = loud; this.left = samples; this.round = round ? 1 : 0; this.shut = 1;
  }
  hush(): void { this.left = 0; }
  render({ left, right }: Stereo, from: number, to: number): void {
    if (this.left <= 0 && this.level < 0.0001) return;
    const { rate } = this, attack = 1 - fall(0.022, rate), leave = fall(0.085, rate), slide = 1 - fall(0.03, rate / CONTROL), move = 1 - fall(0.06, rate / CONTROL), opens = fall(0.06, rate / CONTROL);
    const steps = SINGERS.map(() => 0), sizes = AH.map(() => 0), [softL, softR] = this.soft as [Filter, Filter];
    for (let start = from; start < to; start += CONTROL) {
      const end = Math.min(to, start + CONTROL), time = (end - start) / rate;
      this.key += (this.goal - this.key) * slide; this.shape += (this.round - this.shape) * move; this.age += time; this.shut *= opens;
      const shake = 0.24 * Math.max(0, Math.min(1, (this.age - 0.16) / 0.35));
      SINGERS.forEach((s, i) => {
        this.sways[i] = this.sways[i]! + s.sway * time; this.drift[i] = this.drift[i]! * 0.98 + this.noise.next() * 0.05;
        steps[i] = hertz(this.key + s.cents / 100 + 12 * s.octave + this.drift[i]! + shake * quickSine(this.sways[i]!)) / rate;
      });
      const pitch = steps[0]! * rate, mix = (f: number, part: 0 | 1 | 2) => { const open = AH[f]![part] + (OO[f]![part] - AH[f]![part]) * this.shape; return open + (SHUT[f]![part] - open) * this.shut; };
      for (let f = 0; f < AH.length; f++) {
        // A singer opens up on a high note, so that the lowest ring never falls under the note itself.
        const centre = f === 0 ? Math.max(mix(f, 0), pitch) : mix(f, 0);
        sizes[f] = exp2(mix(f, 1) / 6.0206);
        for (const mouth of this.mouths) mouth[f]!.tune(centre, 1 - (mix(f, 2) * 1.3) / centre / 2);
      }
      const [ears, others] = this.mouths as [Filter[], Filter[]];
      for (let i = start; i < end; i++) {
        if (this.left > 0) { this.left--; this.level += (this.loud - this.level) * attack; } else this.level *= leave;
        let l = 0, r = 0;
        for (let s = 0; s < SINGERS.length; s++) {
          const singer = SINGERS[s]!, step = steps[s]!, before = this.phases[s]!;
          let phase = before + step; if (phase >= 1) phase -= 1;
          this.phases[s] = phase;
          // The throat gives one puff of air each turn: the slope of a saw, which holds every overtone evenly.
          const puff = (2 * step - corner(phase, step) + corner(before, step) - (phase < before ? 2 : 0)) / (step * 14) * singer.loud;
          l += puff * (1 - Math.max(0, singer.pan)); r += puff * (1 + Math.min(0, singer.pan));
        }
        this.breath.run(this.noise.next());
        const air = this.breath.high * (0.012 + 0.05 * this.shut);
        let x = 0, y = 0;
        for (let f = 0; f < AH.length; f++) { x += ears[f]!.peak(l) * sizes[f]!; y += others[f]!.peak(r) * sizes[f]!; }
        softL.run(x); softR.run(y);
        left[i]! += (softL.low + air) * this.level * 0.7; right[i]! += (softR.low + air) * this.level * 0.7;
      }
    }
  }
}

/** Two square waves a hair apart that slide between notes, and dip up into each one. */
class Square implements Tune {
  private readonly rate: number; private readonly filters: Filter[]; private readonly bright: number; private phases = [0, 0.4, 0.7]; private key = 0; private goal = 0; private level = 0; private loud = 0; private left = 0; private age = 0; private dip = 0; private throw = 0;
  constructor(rate: number, bright: number) { this.rate = rate; this.bright = bright; this.filters = [0, 1].map(() => new Filter(rate)); }
  start(key: number, loud: number, samples: number): void {
    if (this.level < 0.02) this.key = key;
    this.goal = key; this.loud = loud; this.left = samples; this.age = 0; this.dip = 1; this.throw = 1;
  }
  hush(): void { this.left = 0; }
  render({ left, right }: Stereo, from: number, to: number): void {
    if (this.left <= 0 && this.level < 0.0001) return;
    const { rate } = this, [a, b] = this.filters as [Filter, Filter], attack = 1 - fall(0.006, rate), leave = fall(0.1, rate), slide = 1 - fall(0.028, rate / CONTROL), rise = fall(0.03, rate / CONTROL), close = fall(0.16, rate / CONTROL);
    for (let start = from; start < to; start += CONTROL) {
      const end = Math.min(to, start + CONTROL);
      this.key += (this.goal - this.key) * slide; this.dip *= rise; this.throw *= close; this.age += (end - start) / rate;
      const shake = 0.13 * Math.max(0, Math.min(1, (this.age - 0.15) / 0.3)) * quickSine(this.age * 5.6), key = this.key - 1.6 * this.dip + shake;
      const one = hertz(key - 0.07) / rate, two = hertz(key + 0.07) / rate, three = hertz(key + 12) / rate, cutoff = 900 * exp2((this.key - 72) / 24 + 1.9 * this.throw + this.bright * 0.8);
      a.tune(cutoff, 0.2); b.tune(cutoff * 1.04, 0.2);
      const width = 0.42 + 0.06 * quickSine(this.age * 0.8);
      for (let i = start; i < end; i++) {
        if (this.left > 0) { this.left--; this.level += (this.loud - this.level) * attack; } else this.level *= leave;
        const [p, q, r] = this.phases as [number, number, number];
        let x = p + one, y = q + two, z = r + three;
        if (x >= 1) x -= 1; if (y >= 1) y -= 1; if (z >= 1) z -= 1;
        this.phases[0] = x; this.phases[1] = y; this.phases[2] = z;
        const high = saw(z, three) * 0.18, l = pulse(x, one, width), m = pulse(y, two, 1 - width);
        a.run(l * 0.75 + m * 0.3 + high); b.run(m * 0.75 + l * 0.3 + high);
        left[i]! += a.low * this.level * 0.42; right[i]! += b.low * this.level * 0.42;
      }
    }
  }
}

/** One string: a burst of noise goes round a loop as long as the note's wave, and loses a little of its edge each time. */
class Wire {
  private readonly line: Line; private readonly rate: number; private back = 100; private keep = 0; private edge = 0; private last = 0; private burst = 0; private smooth = 0; private pick: Line; private from = 10; private soft = 0.5; private loud = 0;
  level = 0;
  constructor(rate: number) { this.rate = rate; this.line = new Line(Math.ceil(rate / 60)); this.pick = new Line(Math.ceil(rate / 60)); }
  pluck(key: number, loud: number, ring: number, edge: number): void {
    const f = hertz(key);
    this.edge = edge; this.back = this.rate / f - edge;
    this.keep = exp2(-9.965784284662087 / (f * ring));
    this.burst = Math.round(this.rate / f); this.from = 0.17 * this.rate / f; this.soft = 0.25 + 0.55 * loud; this.loud = loud; this.level = 1;
  }
  run(noise: number): number {
    let x = 0;
    if (this.burst > 0) { this.burst--; this.smooth += (noise - this.smooth) * this.soft; x = this.smooth * this.loud; }
    // Plucking a string part of the way along leaves some overtones out.
    this.pick.write(x);
    const struck = x - 0.85 * this.pick.read(this.from + 1), round = this.line.read(this.back), y = struck + this.keep * ((1 - this.edge) * round + this.edge * this.last);
    this.last = round;
    this.line.write(y);
    return y;
  }
}
const COURSES = 5;
class Plucked implements Tune {
  private readonly noise = new Noise(77); private readonly courses: { wires: [Wire, Wire]; pan: number; quiet: number }[]; private turn = 0; private readonly box: Filter[]; private readonly rate: number; private readonly bright: number;
  constructor(rate: number, bright: number) {
    this.rate = rate; this.bright = bright;
    this.courses = Array.from({ length: COURSES }, (_, i) => ({ wires: [new Wire(rate), new Wire(rate)], pan: ((i % 3) - 1) * 0.18, quiet: 0 }));
    this.box = [new Filter(rate, 240, 0.8), new Filter(rate, 530, 0.82), new Filter(rate, 1250, 0.75)];
  }
  /** Each note has two strings a hair apart, which beat slowly against each other. */
  start(key: number, loud: number): void {
    const course = this.courses[this.turn++ % COURSES]!, ring = 2.3 * exp2((64 - key) / 18), edge = 0.42 - 0.2 * this.bright;
    course.wires[0].pluck(key - 0.028, loud, ring, edge); course.wires[1].pluck(key + 0.028, loud * 0.9, ring * 0.9, edge);
    course.quiet = Math.ceil(ring * 1.2 * this.rate);
  }
  hush(): void {}
  render({ left, right }: Stereo, from: number, to: number): void {
    const [a, b, c] = this.box as [Filter, Filter, Filter];
    for (let i = from; i < to; i++) {
      let l = 0, r = 0;
      const n = this.noise.next();
      for (const course of this.courses) {
        if (course.quiet <= 0) continue;
        course.quiet--;
        const x = course.wires[0].run(n), y = course.wires[1].run(n);
        l += (x * 0.7 + y * 0.45) * (1 - course.pan); r += (x * 0.45 + y * 0.7) * (1 + course.pan);
      }
      const m = (l + r) * 0.5, box = a.peak(m) * 0.7 + b.peak(m) * 0.6 + c.peak(m) * 0.5;
      left[i]! += soften((l * 0.6 + box) * 1.5) * 0.55; right[i]! += soften((r * 0.6 + box) * 1.5) * 0.55;
    }
  }
}

const GUESTS = 4;
/** The visitor's notes, which may sound together. The voice and the square sing one note at a time, so there are four of each. */
export class Guests {
  private readonly voices: { tune: Tune; until: number }[]; private now = 0; private last = 0;
  constructor(patch: Flavour['tune'], rate: number, bright: number) { this.voices = Array.from({ length: patch === 'plucked string' ? 1 : GUESTS }, () => ({ tune: makeTune(patch, rate, bright), until: 0 })); }
  start(key: number, loud: number, samples: number): void {
    // The one that sang last goes on where it is free, and slides into the new note. Otherwise the one that is free soonest.
    const best = this.voices[this.last]!.until <= this.now ? this.last : this.voices.reduce((a, v, i) => (v.until < this.voices[a]!.until ? i : a), 0);
    this.last = best; this.voices[best]!.until = this.now + samples;
    this.voices[best]!.tune.start(key, loud, samples, false);
  }
  render(out: Stereo, from: number, to: number): void { for (const v of this.voices) v.tune.render(out, from, to); this.now += to - from; }
}

export const makeTune = (patch: Flavour['tune'], rate: number, bright: number): Tune =>
  patch === 'voice' ? new Voice(rate) : patch === 'soft square' ? new Square(rate, bright) : new Plucked(rate, bright);
