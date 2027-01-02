/** The one room and the one echo that every player shares. */
import { exp } from '../core/maths.ts';
import { fall, Filter, Line, quickSine, soften, type Stereo } from './parts.ts';

/** Sizes below are in samples at this rate, from Dattorro's published plate, "Effect Design, Part 1", 1997. */
const PLATE = 29761;
class Smear {
  private readonly line: Line; private readonly length: number; private readonly amount: number;
  constructor(length: number, amount: number, spare = 0) { this.line = new Line(Math.ceil(length + spare)); this.length = length; this.amount = amount; }
  run(x: number): number { return this.pass(x, this.line.whole(this.length)); }
  /** The same with a length that moves a little, which keeps the room from ringing like a pipe. */
  sway(x: number, by: number): number { return this.pass(x, this.line.read(this.length + by)); }
  private pass(x: number, old: number): number {
    const y = x - this.amount * old;
    this.line.write(y);
    return old + this.amount * y;
  }
  tap(back: number): number { return this.line.whole(back); }
}

/** A plate reverb: sound is smeared, then goes round two loops that feed each other and is heard at fourteen places along them. */
export class Room {
  private readonly smears: Smear[]; private readonly wait: Line; private readonly waits: number; private readonly size: number; private readonly keep: number; private readonly dull: number; private readonly step: number;
  private readonly a1: Smear; private readonly a2: Line; private readonly a3: Smear; private readonly a4: Line; private readonly b1: Smear; private readonly b2: Line; private readonly b3: Smear; private readonly b4: Line;
  private softA = 0; private softB = 0; private endA = 0; private endB = 0; private into = 0; private sway = 0; private readonly cut: Filter;
  /** A slow device lets the long tail die away and keeps only the first few reflections, which cost less. */
  short = false; private tail = 1;
  /** `large` runs from 0, a small room, to 1, a hall. */
  constructor(rate: number, large: number) {
    const size = this.size = (rate / PLATE) * (0.62 + 0.38 * large), line = (n: number) => new Line(Math.ceil(n * size));
    this.waits = Math.round(rate * (0.008 + 0.014 * large)); this.wait = new Line(this.waits);
    this.keep = 0.62 + 0.2 * large; this.dull = 1 - exp((-2 * 3.141592653589793 * 5200) / rate); this.step = 0.7 / rate;
    this.smears = [[142, 0.75], [107, 0.75], [379, 0.625], [277, 0.625]].map(([n, k]) => new Smear(Math.round(n! * size), k!));
    this.a1 = new Smear(672 * size, -0.7, 20 * size); this.a2 = line(4453); this.a3 = new Smear(Math.round(1800 * size), 0.5); this.a4 = line(3720);
    this.b1 = new Smear(908 * size, -0.7, 20 * size); this.b2 = line(4217); this.b3 = new Smear(Math.round(2656 * size), 0.5); this.b4 = line(3163);
    this.cut = new Filter(rate, 230, 0);
  }
  render(heard: Float32Array, { left, right }: Stereo, from: number, to: number, level: number): void {
    const { size, keep, dull } = this, at = (n: number) => Math.round(n * size) || 1;
    const la = at(266), lb = at(2974), lc = at(1913), ld = at(1996), le = at(1990), lf = at(187), lg = at(1066), ra = at(353), rb = at(3627), rc = at(1228), rd = at(2673), re = at(2111), rf = at(335), rg = at(121), a2 = at(4453), a4 = at(3720), b2 = at(4217), b4 = at(3163);
    for (let i = from; i < to; i++) {
      this.cut.run(heard[i]!);
      this.wait.write(this.cut.high);
      this.into += (this.wait.whole(this.waits) - this.into) * 0.75;
      let x = this.into;
      for (const s of this.smears) x = s.run(x);
      if (this.short) {
        this.tail = Math.max(0, this.tail - this.step);
        const near = x * level * 0.8 * (1 - this.tail);
        left[i]! += near; right[i]! += this.smears[3]!.tap(lf) * level * 0.8 * (1 - this.tail);
        if (!this.tail) continue;
      }
      const tail = level * this.tail;
      this.sway += this.step; if (this.sway >= 1) this.sway -= 1;
      const moved = 9 * size * quickSine(this.sway), other = 9 * size * quickSine(this.sway + 0.25);
      this.a2.write(this.a1.sway(x + keep * this.endB, moved + 9 * size));
      this.softA += (this.a2.whole(a2) - this.softA) * dull;
      this.a4.write(this.a3.run(this.softA * keep));
      this.b2.write(this.b1.sway(x + keep * this.endA, other + 9 * size));
      this.softB += (this.b2.whole(b2) - this.softB) * dull;
      this.b4.write(this.b3.run(this.softB * keep));
      this.endA = this.a4.whole(a4); this.endB = this.b4.whole(b4);
      left[i]! += tail * (this.b2.whole(la) + this.b2.whole(lb) - this.b3.tap(lc) + this.b4.whole(ld) - this.a2.whole(le) - this.a3.tap(lf) - this.a4.whole(lg));
      right[i]! += tail * (this.a2.whole(ra) + this.a2.whole(rb) - this.a3.tap(rc) + this.a4.whole(rd) - this.b2.whole(re) - this.b3.tap(rf) - this.b4.whole(rg));
    }
  }
}

/** Seconds the echo takes to move to another tempo. */
const TURNING = 0.06;
/** Repeats in time with the track, first on one side and then on the other, each a little duller than the last. */
export class Echo {
  private readonly one: Line; private readonly two: Line; private length: number; private before: number; private mix = 1; private readonly rate: number; private readonly keep: number; private readonly low: Filter[]; private readonly high: Filter[];
  /** `longest` is the most it will ever be asked for, when the tempo changes. */
  constructor(rate: number, samples: number, keep: number, longest = samples) {
    this.rate = rate; this.length = this.before = samples; this.keep = keep; this.one = new Line(longest); this.two = new Line(longest);
    this.low = [new Filter(rate, 3400, 0), new Filter(rate, 3400, 0)]; this.high = [new Filter(rate, 320, 0), new Filter(rate, 320, 0)];
  }
  /** Moves to another tempo. The old repeats fade into the new ones, so that no click is heard. */
  turn(samples: number): void { this.before = this.length; this.length = samples; this.mix = 0; }
  render(heard: Float32Array, { left, right }: Stereo, room: Float32Array, from: number, to: number): void {
    const [la, lb] = this.low as [Filter, Filter], [ha, hb] = this.high as [Filter, Filter];
    for (let i = from; i < to; i++) {
      let a = this.one.whole(this.length), b = this.two.whole(this.length);
      if (this.mix < 1) {
        this.mix = Math.min(1, this.mix + 1 / (TURNING * this.rate));
        a = this.one.whole(this.before) * (1 - this.mix) + a * this.mix; b = this.two.whole(this.before) * (1 - this.mix) + b * this.mix;
      }
      la.run(b); ha.run(la.low); lb.run(a); hb.run(lb.low);
      this.one.write(soften(heard[i]! + ha.high * this.keep)); this.two.write(hb.high);
      left[i]! += a; right[i]! += b; room[i]! += (a + b) * 0.12;
    }
  }
}

/** The end of the desk: nothing below hearing, a centred low end, and peaks bent over before they reach full level. */
export class Finish {
  private readonly floors: Filter[]; private readonly sides: Filter[]; private readonly top: number; private readonly knee: number;
  constructor(rate: number, top: number) { this.top = top; this.knee = top * 0.62; this.floors = [new Filter(rate, 26, 0.2), new Filter(rate, 26, 0.2)]; this.sides = [new Filter(rate, 120, 0), new Filter(rate, 120, 0)]; }
  private bend(x: number): number {
    const size = Math.abs(x);
    if (size <= this.knee) return x;
    const room = this.top - this.knee, y = this.knee + room * soften((size - this.knee) / room);
    return x < 0 ? -y : y;
  }
  render({ left, right }: Stereo, from: number, to: number, level: number): void {
    const [a, b] = this.floors as [Filter, Filter], [s, t] = this.sides as [Filter, Filter];
    for (let i = from; i < to; i++) {
      a.run(left[i]!); b.run(right[i]!);
      const middle = (a.high + b.high) / 2;
      s.run((a.high - b.high) / 2); t.run(s.high);
      left[i] = this.bend((middle + t.high) * level); right[i] = this.bend((middle - t.high) * level);
    }
  }
}

/** How far the players dip under each kick. Worked out from where the composer put the kicks, not listened for. */
export class Dip {
  private readonly rate: number; private readonly soft: number; private length = 0; private deep = 0; private at = Infinity; value = 1;
  constructor(rate: number) { this.rate = rate; this.soft = 1 - fall(0.0018, rate); }
  /** Begins a dip of so many decibels that takes so many seconds to come back from. */
  kick(depth: number, back: number): void { this.at = 0; this.deep = 1 - exp(-0.1151292546497023 * depth); this.length = back * this.rate; }
  next(): number {
    let want = 1;
    if (this.at < this.length) { const x = 1 - this.at / this.length; want = 1 - this.deep * x * x * (3 - 2 * x); this.at++; }
    return (this.value += (want - this.value) * this.soft);
  }
}
