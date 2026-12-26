/**
 * Kick, clap, hats and hand drums. Each hit is worked out once from arithmetic when the band starts, in a few
 * versions so that repeats differ, and then only played back. That leaves the phone's time for the rest.
 */
import type { Sound } from '../core/composer.ts';
import { exp } from '../core/maths.ts';
import { fall, Filter, Noise, pulse, quickSine, soften, type Stereo } from './parts.ts';

const seconds = (length: number, rate: number): Stereo => ({ left: new Float32Array(Math.ceil(length * rate)), right: new Float32Array(Math.ceil(length * rate)) });
/** Takes the last few milliseconds to nothing, so that no hit ends in a click. */
function finish(hit: Stereo, rate: number): Stereo {
  const n = hit.left.length, end = Math.floor(0.004 * rate);
  for (let i = 0; i < end; i++) { hit.left[n - 1 - i]! *= i / end; hit.right[n - 1 - i]! *= i / end; }
  return hit;
}

function kick(rate: number): Stereo {
  const hit = seconds(0.42, rate), noise = new Noise(1), click = new Filter(rate, 3200, 0.1);
  let phase = 0;
  for (let i = 0; i < hit.left.length; i++) {
    const t = i / rate;
    phase += (51 + 105 * exp(-t / 0.024) + 280 * exp(-t / 0.004)) / rate;
    // The body holds for a moment before it falls away, which is what makes it round and not sharp.
    const body = quickSine(phase) * (t < 0.05 ? 1 : exp(-(t - 0.05) / 0.095));
    const x = soften(1.7 * body) * 0.98 + click.peak(noise.next()) * 1.3 * exp(-t / 0.0025);
    hit.left[i] = hit.right[i] = x * Math.min(1, t / 0.0006);
  }
  return finish(hit, rate);
}

const BURSTS = [0, 0.0095, 0.0185], TAIL = 0.0275;
function clap(rate: number, version: number): Stereo {
  const hit = seconds(0.42, rate);
  [hit.left, hit.right].forEach((out, side) => {
    const own = new Noise(200 + version * 2 + side), body = new Filter(rate, 1050, 0.6), air = new Filter(rate, 2300, 0), cut = new Filter(rate, 620, 0);
    const shared = new Noise(100 + version);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      let level = 0;
      for (const b of BURSTS) if (t >= b && t < b + 0.0085) level = exp(-(t - b) / 0.0032);
      if (t >= TAIL) level = exp(-(t - TAIL) / 0.022) + 0.1 * exp(-(t - TAIL) / 0.09);
      const x = (0.62 * shared.next() + 0.55 * own.next()) * level;
      air.run(x); cut.run(body.peak(x) * 2.2 + air.low * 0.3 + air.high * 0.1);
      out[i] = soften(cut.high * 2.1) * 0.8 * Math.min(1, t / 0.0004);
    }
  });
  return finish(hit, rate);
}

function rim(rate: number, version: number): Stereo {
  const hit = seconds(0.09, rate), noise = new Noise(300 + version), snap = new Filter(rate, 4200, 0.2), tone = 1 + (version - 1) * 0.006;
  for (let i = 0; i < hit.left.length; i++) {
    const t = i / rate, x = quickSine(1720 * tone * t) * 0.6 * exp(-t / 0.0065) + quickSine(845 * tone * t) * 0.55 * exp(-t / 0.011) + quickSine(432 * tone * t) * 0.3 * exp(-t / 0.014) + snap.peak(noise.next()) * 0.5 * exp(-t / 0.002);
    hit.left[i] = hit.right[i] = soften(1.4 * x) * 0.7 * Math.min(1, t / 0.0003);
  }
  return finish(hit, rate);
}

/** Six square waves that share no harmony, as in the old drum machines. Together they sound like metal. */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];
interface Cymbal { length: number; attack: number; falls: readonly [number, number][]; metal: number; cut: number; bright: number; wide: number; seed: number }
function cymbal(rate: number, c: Cymbal): Stereo {
  const hit = seconds(c.length, rate);
  [hit.left, hit.right].forEach((out, side) => {
    const own = new Noise(c.seed + side + 1), shared = new Noise(c.seed), cut = new Filter(rate, c.cut, 0), again = new Filter(rate, c.cut * 0.9, 0), shine = new Filter(rate, c.bright, 0.25);
    const phases = METAL.map((_, i) => (0.137 * (i + 1) * (c.seed % 7 + 1)) % 1);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      let metal = 0, level = 0;
      METAL.forEach((f, m) => { const step = (f * 1.62 * (side ? 1.004 : 1)) / rate, p = (phases[m]! + step) % 1; phases[m] = p; metal += pulse(p, step, 0.5); });
      for (const [amount, time] of c.falls) level += amount * exp(-t / time);
      const hiss = shared.next() * (1 - c.wide) + own.next() * c.wide;
      cut.run((metal / 6) * c.metal * 1.6 + hiss * (1 - c.metal)); again.run(cut.high);
      out[i] = (again.high * 0.7 + shine.peak(again.high) * 0.9) * level * Math.min(1, t / c.attack);
    }
  });
  return finish(hit, rate);
}
const closed = (rate: number, v: number) => cymbal(rate, { length: 0.11, attack: 0.0004, falls: [[0.85, 0.011], [0.3, 0.028]], metal: 0.5, cut: 6800, bright: 9800 + v * 250, wide: 0.25, seed: 400 + v * 10 });
const open = (rate: number, v: number) => cymbal(rate, { length: 0.5, attack: 0.0006, falls: [[0.45, 0.02], [0.6, 0.12]], metal: 0.55, cut: 6200, bright: 9000 + v * 200, wide: 0.35, seed: 500 + v * 10 });
const shaker = (rate: number, v: number) => cymbal(rate, { length: 0.13, attack: 0.011 + v * 0.0015, falls: [[1, 0.026]], metal: 0, cut: 4300, bright: 7200 + v * 350, wide: 0.45, seed: 600 + v * 10 });
const crash = (rate: number) => cymbal(rate, { length: 3.2, attack: 0.004, falls: [[0.5, 0.12], [0.5, 0.85]], metal: 0.35, cut: 2600, bright: 6500, wide: 0.8, seed: 700 });

/** The ways a round skin can shake, as multiples of the lowest one. */
const SKIN = [1, 1.593, 2.135, 2.295, 2.653, 2.917, 3.5];
interface Hand { pitch: number; ring: number; modes: readonly number[]; slap: number; snap: number; loud: number; seed: number; length: number }
function hand(rate: number, h: Hand): Stereo {
  const hit = seconds(h.length, rate), noise = new Noise(h.seed), palm = new Filter(rate, 900, 0.2), edge = new Filter(rate, h.snap, 0.35), phases = h.modes.map((_, i) => 0.11 * i);
  const wobble = 1 + ((h.seed % 3) - 1) * 0.007;
  for (let i = 0; i < hit.left.length; i++) {
    const t = i / rate, bend = 1 + 0.07 * exp(-t / 0.016), n = noise.next();
    let x = 0;
    h.modes.forEach((amount, m) => { phases[m] = phases[m]! + (h.pitch * wobble * SKIN[m]! * bend) / rate; x += amount * quickSine(phases[m]!) * exp(-t / (h.ring / (1 + 1.5 * m))); });
    x += palm.peak(n) * 0.5 * exp(-t / 0.004) + edge.peak(n) * h.slap * (exp(-t / 0.005) + 0.25 * exp(-t / 0.03));
    hit.left[i] = hit.right[i] = soften(x * 1.3) * h.loud * Math.min(1, t / 0.0007);
  }
  return finish(hit, rate);
}
const low = (rate: number, v: number) => hand(rate, { pitch: 176, ring: 0.17, modes: [0.95, 0.4, 0.22, 0.12, 0.08], slap: 0.12, snap: 1900, loud: 0.8, seed: 800 + v, length: 0.6 });
const high = (rate: number, v: number) => hand(rate, { pitch: 263, ring: 0.13, modes: [0.9, 0.45, 0.25, 0.15, 0.1], slap: 0.16, snap: 2300, loud: 0.75, seed: 830 + v, length: 0.5 });
const slap = (rate: number, v: number) => hand(rate, { pitch: 292, ring: 0.045, modes: [0.35, 0.5, 0.45, 0.35, 0.3, 0.25, 0.2], slap: 1.1, snap: 2700, loud: 0.62, seed: 860 + v, length: 0.22 });
const touch = (rate: number, v: number) => hand(rate, { pitch: 246, ring: 0.028, modes: [0.6, 0.3, 0.2, 0.1], slap: 0.3, snap: 1600, loud: 0.6, seed: 890 + v, length: 0.12 });

const MAKERS: Partial<Record<Sound, [make: (rate: number, version: number) => Stereo, versions: number]>> = {
  kick: [kick, 1], clap: [clap, 3], rim: [rim, 3], closed: [closed, 4], open: [open, 3], shaker: [shaker, 4], crash: [crash, 1], low: [low, 3], high: [high, 3], slap: [slap, 3], touch: [touch, 3],
};
export type Kit = Partial<Record<Sound, readonly Stereo[]>>;
export const makeKit = (rate: number): Kit => Object.fromEntries(Object.entries(MAKERS).map(([sound, [make, versions]]) => [sound, Array.from({ length: versions }, (_, v) => make(rate, v))]));

interface Playing { sound: Sound; hit: Stereo; at: number; left: number; right: number; fade: number }
/** Plays hits from the kit. A closed hat cuts an open one short, as one pair of cymbals would. */
export class Drums {
  private readonly kit: Kit; private playing: Playing[] = []; private count = 0; private readonly rate: number;
  constructor(kit: Kit, rate: number) { this.kit = kit; this.rate = rate; }
  /** `pan` runs from -1, left, to 1, right. */
  hit(sound: Sound, level: number, pan = 0): void {
    const versions = this.kit[sound];
    if (!versions) return;
    if (sound === 'closed' || sound === 'open') for (const p of this.playing) if (p.sound === 'open') p.fade = Math.min(p.fade, 1);
    this.playing.push({ sound, hit: versions[this.count++ % versions.length]!, at: 0, left: level * Math.min(1, 1 - pan), right: level * Math.min(1, 1 + pan), fade: Infinity });
  }
  render({ left, right }: Stereo, from: number, to: number): void {
    const leave = 1 / (0.008 * this.rate);
    for (const p of this.playing) {
      const n = Math.min(to - from, p.hit.left.length - p.at);
      for (let i = 0; i < n; i++) {
        const f = Math.max(0, Math.min(1, p.fade));
        left[from + i]! += p.hit.left[p.at + i]! * p.left * f;
        right[from + i]! += p.hit.right[p.at + i]! * p.right * f;
        p.fade -= leave;
      }
      p.at += n;
    }
    if (this.playing.some((p) => p.at >= p.hit.left.length || p.fade <= 0)) this.playing = this.playing.filter((p) => p.at < p.hit.left.length && p.fade > 0);
  }
}

/** The hiss that climbs before a drop. */
export class Rise {
  private readonly sides: { noise: Noise; filter: Filter; cut: Filter }[]; private at = 0; private length = 0; private level = 0; private leaving = 0; private readonly rate: number;
  constructor(rate: number) { this.rate = rate; this.sides = [0, 1].map((s) => ({ noise: new Noise(900 + s), filter: new Filter(rate), cut: new Filter(rate, 400, 0) })); }
  start(samples: number, level: number): void { this.at = 0; this.length = samples; this.level = level; this.leaving = 0; }
  render({ left, right }: Stereo, from: number, to: number): void {
    if (!this.length) return;
    const drop = fall(0.02, this.rate);
    for (let i = from; i < to; i++) {
      const way = Math.min(1, this.at / this.length);
      if (this.at % 32 === 0) for (const s of this.sides) s.filter.tune(500 + 8500 * way * way * way + 1200 * way, 0.35 + 0.2 * way);
      if (this.at++ >= this.length) this.leaving = (this.leaving || 1) * drop;
      const loud = this.level * way * way * (this.leaving || 1);
      const [a, b] = this.sides as [typeof this.sides[0], typeof this.sides[0]];
      a.cut.run(a.filter.peak(a.noise.next())); b.cut.run(b.filter.peak(b.noise.next()));
      left[i]! += a.cut.high * loud; right[i]! += b.cut.high * loud;
    }
    if (this.leaving && this.leaving < 0.0005) this.length = 0;
  }
}
