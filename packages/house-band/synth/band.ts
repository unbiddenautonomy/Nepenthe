/**
 * The whole band. It asks the composer for each bar as that bar begins, plays the notes on seven instruments and
 * mixes them. The same code plays live, writes a file and runs in tests.
 */
import { compose, type Bar, type Note } from '../core/composer.ts';
import { AS_WRITTEN, type Feel } from '../core/feel.ts';
import { exp, gain } from '../core/maths.ts';
import { AS_CAST, dress, type Lineup } from '../core/lineup.ts';
import { STEPS, type Card } from '../core/link.ts';
import { PLAYERS, VOICES, type Flavour, type Mix, type Player, type Voice } from '../core/style.ts';
import type { Track } from '../core/track.ts';
import { SLOWEST } from '../core/version.ts';
import { laneKey } from '../core/tune.ts';
import { Bass } from './bass.ts';
import { Chords } from './chords.ts';
import { clockOf, Timeline, type Clock } from './clock.ts';
import { Drums, makeKit, Rise, type Kit } from './drums.ts';
import { Filter, type Stereo } from './parts.ts';
import { Dip, Echo, Finish, Room } from './space.ts';
import { Guests, makeTune, type Tune } from './tune.ts';

/** One player's place on the desk: its level in decibels, how much of it reaches the room and the echo, how much of the dip it takes, and where its low end is cut. */
interface Channel { level: number; room: number; echo: number; dips: number; cut: number }
const DRUMS: Record<'kick' | 'clap' | 'hats' | 'hands', Channel> = {
  kick: { level: -5.8, room: 0, echo: 0, dips: 0, cut: 0 },
  clap: { level: -2.2, room: 0.22, echo: 0.02, dips: 0, cut: 0 },
  hats: { level: -2.5, room: 0.05, echo: 0, dips: 0.25, cut: 0 },
  hands: { level: -8, room: 0.16, echo: 0.04, dips: 0.2, cut: 110 },
};
const BASSES: Record<Flavour['bass'], Channel> = {
  round: { level: -7.5, room: 0, echo: 0, dips: 1, cut: 0 }, gliding: { level: -9, room: 0, echo: 0, dips: 1, cut: 0 }, rolling: { level: -3, room: 0, echo: 0, dips: 1, cut: 0 },
};
const CHORDS: Record<Flavour['chords'], Channel> = {
  'electric piano': { level: -9, room: 0.3, echo: 0.16, dips: 1, cut: 125 }, 'wide saws': { level: -8, room: 0.25, echo: 0.06, dips: 1, cut: 120 }, reeds: { level: -6.5, room: 0.35, echo: 0.12, dips: 1, cut: 130 },
};
const TUNES: Record<Flavour['tune'], Channel> = {
  voice: { level: -2, room: 0.4, echo: 0.3, dips: 0.45, cut: 220 }, 'soft square': { level: -10, room: 0.3, echo: 0.35, dips: 0.6, cut: 220 }, 'plucked string': { level: 0, room: 0.35, echo: 0.3, dips: 0.4, cut: 180 },
};
/** What an instrument takes with it when it makes way for another: its sound, until that has faded. */
interface Leaving { strip: Strip; left: number; render: (out: Stereo, from: number, to: number) => void }
const LEAVES = 0.3;
/** How deep the band can be made to dip under the kick in decibels, and how much slower it then comes back, in seconds. */
const PUMPED = 22, SLOWER = 0.09;
/** What brings a whole side to the same loudness in every flavour, in decibels. Set from what tools/band/measure.ts reports. */
const LEVELS: Record<string, number> = { Warm: -1, Wide: -1.4, Rolling: -0.6 };
const TAPPED = 0.85, TOP = 0.67, QUIETEST = -3, HIT: Partial<Record<Note['sound'], [level: number, pan: number]>> = {
  kick: [1, 0], clap: [1, 0], rim: [0.55, 0.18], closed: [0.75, 0.22], open: [0.8, -0.08], shaker: [0.8, -0.3], crash: [0.7, 0], low: [1, -0.25], high: [0.95, 0.3], slap: [0.9, 0.12], touch: [0.8, -0.05],
};

interface Event { step: number; notes: Note[] }
/** `fader` is where the visitor's volume stands, and `to` is where it is going. */
interface Strip { out: Stereo; channel: Channel; level: number; cuts: [Filter, Filter]; fader: number; to: number }
/** How much of the way a volume moves in each block, which is quick to the hand and too slow to click. */
const GLIDE = 0.16, NEAR = 0.0005;
/** Where the darker and brighter mix parts from the plain one, in hertz. How much of the sound above it is left when darkest and added when brightest, and how far the chords' filter follows. */
const PART = 1500, DARKEST = 0.1, BRIGHTEST = 1.1, FOLLOWS = 0.22;
/** How much more of the room and the echo the deepest setting lets through. */
const DEEPEST = 1.8;
/** The echo repeats three quarters of a beat later. */
const echoOf = (clock: Clock): number => { const beat = clock.step(4) - clock.step(0); return beat - Math.round(beat / 4); };

const BEAT = 4;
export const BLOCK = 128;
export class Band {
  readonly track: Track;
  /** The bar being played, for anyone who wants to draw it. */
  now: Bar;
  /** The visitor's card. A new one is heard from the next bar line. */
  card: Card | null;
  /** What the visitor asked of the track. The sound moves at once, and the notes follow from the next bar line. */
  feel: Feel;
  /** Who plays, on what, and which parts. A change is heard from the next bar line. */
  lineup: Lineup; private worn: Lineup = AS_CAST; private dressed: Track; private leaving: Leaving[] = [];
  private deep = 1; private top = 1; private follow = 0; private lows = [0, 0]; private readonly parted: number;
  /** Where every step falls, for anyone who wants to follow along. Bars count from the one the band started in. */
  readonly line: Timeline;
  private clock: Clock; private wanted: number | null = null; private readonly start: number; private readonly ends: number; private readonly silent: ReadonlySet<Player>;
  private readonly drums: Record<'kick' | 'clap' | 'hats' | 'hands', Drums>; private readonly rise: Rise; private bass: Bass; private chords: Chords; private tune: Tune; private guests: Guests | null = null; private readonly rate: number;
  private readonly strips: Record<Voice, Strip>; private readonly roomIn = new Float32Array(BLOCK); private readonly echoIn = new Float32Array(BLOCK); private readonly wet: Stereo = { left: new Float32Array(BLOCK), right: new Float32Array(BLOCK) };
  private readonly dips = new Float32Array(BLOCK); private readonly room: Room; private readonly echo: Echo; private readonly finish: Finish; private readonly dip: Dip; private readonly level: number;
  private sample = 0; private events: Event[] = []; private barAt = 0; private barEnds = 0; private space = 0; private lift = 1;

  /** Starts at any sixteenth note, and plays on for good or for a number of bars. `only` leaves one player, or a few, sounding. */
  constructor(track: Track, rate: number, { from = 0, step = 0, bars = Infinity, only, card = null, feel = AS_WRITTEN, lineup = AS_CAST, tempo, mix = {}, kit = makeKit(rate) }: { from?: number; step?: number; bars?: number; only?: readonly Player[]; card?: Card | null; feel?: Feel; lineup?: Lineup; tempo?: number | null; mix?: Mix; kit?: Kit } = {}) {
    const dressed = this.dressed = dress(track, lineup), { flavour } = dressed, { tone } = track;
    this.lineup = this.worn = lineup;
    this.card = card; this.feel = feel; this.rate = rate; this.parted = 1 - exp((-2 * 3.141592653589793 * PART) / rate);
    this.track = track; this.start = from; this.ends = bars; this.line = new Timeline(tempo ?? track.tempo, track.swing, rate); this.clock = this.line.clock;
    this.silent = new Set(only ? PLAYERS.filter((p) => !only.includes(p)) : []);
    this.drums = { kick: new Drums(kit, rate), clap: new Drums(kit, rate), hats: new Drums(kit, rate), hands: new Drums(kit, rate) };
    this.rise = new Rise(rate); this.bass = new Bass(flavour.bass, rate, tone.bright); this.chords = new Chords(flavour.chords, rate, tone.bright); this.tune = makeTune(flavour.tune, rate, tone.bright);
    const strip = (channel: Channel) => this.strip(channel);
    this.strips = { kick: strip(DRUMS.kick), clap: strip(DRUMS.clap), hats: strip(DRUMS.hats), hands: strip(DRUMS.hands), bass: strip(BASSES[flavour.bass]), chords: strip(CHORDS[flavour.chords]), tune: strip(TUNES[flavour.tune]), yours: strip(TUNES[flavour.tune]) };
    this.mix(mix); for (const v of VOICES) this.strips[v].fader = this.strips[v].to;
    this.room = new Room(rate, 0.25 + 0.6 * tone.room); this.echo = new Echo(rate, echoOf(this.clock), 0.34 + 0.2 * tone.echo, echoOf(clockOf(Math.min(SLOWEST, track.tempo), track.swing, rate)));
    this.finish = new Finish(rate, TOP); this.dip = new Dip(rate); this.level = gain(LEVELS[flavour.name] ?? 0);
    this.now = this.open(0);
    if (step) { this.sample = this.clock.step(step); this.events = this.events.filter((e) => e.step >= step); }
    this.space = this.now.space; this.lift = gain(QUIETEST * (1 - this.now.energy));
  }

  private strip(channel: Channel, fader = 1, to = 1): Strip {
    const { rate } = this, cut = () => new Filter(rate, channel.cut || 20, 0);
    return { out: { left: new Float32Array(BLOCK), right: new Float32Array(BLOCK) }, channel, level: gain(channel.level), cuts: [cut(), cut()], fader, to };
  }
  /** Sets how loud each voice is. One that is turned off plays on unheard, so that it is back at once, and the others still dip under a silent kick. */
  mix(levels: Mix): void { for (const v of VOICES) this.strips[v].to = levels[v] ?? this.strips[v].to; }
  /** Asks for another tempo, which is heard from the next beat. */
  set tempo(tempo: number) { this.wanted = tempo; }
  /** How many samples have gone by since the bar the band started in. */
  get played(): number { return this.sample; }
  /** For a device that cannot keep up. 1 thins the chords, and 2 also shortens the room. The notes stay the same. */
  ease(by: number): void {
    this.eased = by;
    if (by >= 1) this.chords.thin();
    if (by >= 2) this.room.short = true;
  }

  /** Sounds one lane at once, so that the visitor hears a hole as they punch it. */
  tap(lane: number, length: number): void { this.change(); this.guest(laneKey(this.track, lane), TAPPED, this.clock.step(length)); }
  private guest(key: number, loud: number, samples: number): void { (this.guests ??= new Guests(this.dressed.flavour.tune, this.rate, this.track.tone.bright)).start(key, loud, samples); }

  /** Fills both sides with the next stretch of sound. */
  render(left: Float32Array, right: Float32Array): void {
    for (let done = 0; done < left.length;) {
      const n = Math.min(BLOCK, left.length - done);
      this.block(n);
      left.set(this.wet.left.subarray(0, n), done); right.set(this.wet.right.subarray(0, n), done);
      done += n;
    }
  }

  /** Hands out the instruments and parts asked for. An instrument that leaves fades out under the one that comes in. */
  private change(): void {
    const { rate, strips, worn, lineup, track: { tone } } = this, before = this.dressed.flavour;
    if (worn === lineup) return;
    const now = this.dressed = dress(this.track, lineup), { flavour } = now;
    this.worn = lineup;
    const swap = (voice: 'bass' | 'chords' | 'tune' | 'yours', channel: Channel, render: Leaving['render']) => { const old = strips[voice]; this.leaving.push({ strip: old, left: Math.round(LEAVES * rate), render }); strips[voice] = this.strip(channel, old.fader, old.to); };
    if (flavour.bass !== before.bass) { const old = this.bass; old.hush(); swap('bass', BASSES[flavour.bass], (out, from, to) => old.render(out, from, to)); this.bass = new Bass(flavour.bass, rate, tone.bright); }
    if (flavour.chords !== before.chords) { const old = this.chords, open = this.now.filter[0]; old.hush(); swap('chords', CHORDS[flavour.chords], (out, from, to) => old.render(out, from, to, open)); this.chords = new Chords(flavour.chords, rate, tone.bright); this.ease(this.eased); }
    if (flavour.tune !== before.tune) {
      const old = this.tune, { guests } = this, channel = TUNES[flavour.tune];
      old.hush(); swap('tune', channel, (out, from, to) => old.render(out, from, to)); this.tune = makeTune(flavour.tune, rate, tone.bright);
      swap('yours', channel, (out, from, to) => guests?.render(out, from, to)); this.guests = null;
    }
  }
  private eased = 0;
  /** Writes what is left of this bar again, for a change that should be heard at once and not from the next bar line. */
  again(): void {
    const was = this.now, sounds = { bass: this.bass, chords: this.chords, tune: this.tune }, at = this.sample - this.barAt;
    let step = 0;
    while (step < STEPS && this.clock.step(step) < at) step++;
    this.now = this.open(was.bar - this.start);
    const of = (b: Bar, player: Player) => JSON.stringify(b.notes.filter((n) => n.player === player && n.why !== 'yours'));
    // A player whose part is new lets go of the old one, and comes in on the notes it should be in the middle of.
    const fresh = (['bass', 'chords', 'tune'] as const).filter((p) => sounds[p] !== this[p] || of(was, p) !== of(this.now, p));
    for (const p of fresh) sounds[p].hush();
    const late = this.now.notes.filter((n) => (fresh as Player[]).includes(n.player) && n.why !== 'yours' && n.step < step && n.step + n.length > step + 1).map((n) => ({ ...n, step, length: n.step + n.length - step }));
    this.events = this.events.filter((e) => e.step >= step);
    if (late.length && step < STEPS) { const first = this.events.find((e) => e.step === step); if (first) first.notes.unshift(...late); else this.events.unshift({ step, notes: late }); }
  }

  private open(bar: number): Bar {
    this.change();
    const written = compose(this.dressed, this.start + bar, this.card, this.feel), b = bar < this.ends ? written : { ...written, notes: [] }, at = new Map<number, Note[]>();
    this.barAt = this.line.at(bar); this.barEnds = this.line.at(bar + 1);
    for (const n of b.notes) { const list = at.get(n.step); if (list) list.push(n); else at.set(n.step, [n]); }
    this.events = [...at].map(([step, notes]) => ({ step, notes }));
    return b;
  }
  /** Changes to the tempo asked for if this sample is on a beat, and otherwise says when the next beat is. */
  private turn(at: number): number {
    let step = 0;
    while (step < STEPS && this.barAt + this.clock.step(step) < at) step += BEAT;
    const beat = step < STEPS ? this.barAt + this.clock.step(step) : this.barEnds;
    if (beat > at || this.wanted === null) return beat;
    const bar = this.now.bar - this.start;
    this.line.turn(bar, step, this.wanted); this.wanted = null; this.clock = this.line.clock;
    this.barAt = this.line.at(bar, step) - this.clock.step(step); this.barEnds = this.line.at(bar + 1);
    this.echo.turn(echoOf(this.clock));
    return Infinity;
  }
  private play(notes: readonly Note[]): void {
    const length = (n: Note) => this.clock.step(n.step + n.length) - this.clock.step(n.step), stab: number[] = [], pad: number[] = [];
    for (const n of notes) {
      // The dip follows the kick even when the kick itself is silenced.
      if (n.why === 'beat') { const { duck: { depth, back } } = this.dressed.flavour, { pump } = this.feel; this.dip.kick(depth + pump * (pump < 0 ? depth : Math.max(0, PUMPED - depth)), back + Math.max(0, pump) * SLOWER); }
      if (this.silent.has(n.player)) continue;
      const loud = n.loud / 127, hit = HIT[n.sound];
      if (n.sound === 'rise') this.rise.start(length(n), loud);
      else if (hit) this.drums[n.player as 'kick'].hit(n.sound, loud * (0.4 + 0.6 * loud) * hit[0], hit[1]);
      else if (n.sound === 'bass') this.bass.start(n.key, loud, Math.round(length(n) * (this.dressed.flavour.bass === 'gliding' ? 1 : 0.86)));
      else if (n.why === 'yours') this.guest(n.key, loud, Math.round(length(n) * 0.94));
      else if (n.sound === 'tune') this.tune.start(n.key, loud, Math.round(length(n) * 0.94), n.why === 'answer');
      else (n.sound === 'pad' ? pad : stab).push(n.key);
    }
    const one = (sound: Note['sound']) => notes.find((n) => n.sound === sound)!;
    if (stab.length) this.chords.stab(stab, one('stab').loud / 127, Math.round(length(one('stab')) * 0.9));
    if (pad.length) this.chords.hold(pad, one('pad').loud / 127, Math.round(length(one('pad')) * 0.97));
  }

  /** Turns everything above one place in the sound down or up, for darker or brighter. */
  private tilt(n: number): void {
    const { bright } = this.feel, to = 1 + bright * (bright < 0 ? 1 - DARKEST : BRIGHTEST), { left, right } = this.wet;
    this.top = Math.abs(to - this.top) < NEAR ? to : this.top + (to - this.top) * 0.05;
    for (const [ear, side] of [left, right].entries()) {
      let low = this.lows[ear]!;
      for (let i = 0; i < n; i++) { low += (side[i]! - low) * this.parted; if (this.top !== 1) side[i] = low + (side[i]! - low) * this.top; }
      this.lows[ear] = low;
    }
  }

  private block(n: number): void {
    const { strips, wet, roomIn, echoIn, dips } = this;
    const clear = ({ out }: Strip) => { out.left.fill(0); out.right.fill(0); };
    for (const v of VOICES) clear(strips[v]);
    for (const l of this.leaving) clear(l.strip);
    wet.left.fill(0); wet.right.fill(0); roomIn.fill(0); echoIn.fill(0);
    for (let from = 0; from < n;) {
      const at = this.sample + from;
      if (at >= this.barEnds) this.now = this.open(this.now.bar - this.start + 1);
      const beat = this.wanted === null ? Infinity : this.turn(at), due = () => (this.events.length ? this.barAt + this.clock.step(this.events[0]!.step) : this.barEnds);
      while (this.events.length && due() <= at) this.play(this.events.shift()!.notes);
      const until = Math.min(n, due() - this.sample, this.barEnds - this.sample, beat - this.sample);
      const way = (at - this.barAt) / (this.barEnds - this.barAt), [shut, open] = this.now.filter;
      for (const p of ['kick', 'clap', 'hats', 'hands'] as const) this.drums[p].render(strips[p].out, from, until);
      this.rise.render(strips.hats.out, from, until);
      this.bass.render(strips.bass.out, from, until);
      this.chords.render(strips.chords.out, from, until, Math.max(0, shut + (open - shut) * way + this.follow));
      this.tune.render(strips.tune.out, from, until);
      this.guests?.render(strips.yours.out, from, until);
      for (const l of this.leaving) l.render(l.strip.out, from, until);
      for (let i = from; i < until; i++) dips[i] = this.dip.next();
      from = until;
    }
    const { bright, space } = this.feel, deep = this.deep += (1 + space * (space < 0 ? 1 : DEEPEST) - this.deep) * 0.05;
    this.follow += (bright * FOLLOWS - this.follow) * 0.05;
    this.space += (this.now.space - this.space) * 0.004;
    // The arranger's energy also sets how hard the band plays, so that a drop lands over everything before it.
    this.lift += (gain(QUIETEST * (1 - this.now.energy)) - this.lift) * 0.02;
    const pour = (strip: Strip, goes = 1, by = 0) => {
      const { out: { left, right }, channel, level, cuts: [a, b], fader, to } = strip, room = channel.room * this.space * 2 * deep, echo = channel.echo * this.space * 2 * deep;
      const next = strip.fader = Math.abs(to - fader) < NEAR ? to : fader + (to - fader) * GLIDE, moved = fader !== 1 || next !== 1;
      for (let i = 0; i < n; i++) {
        let l = left[i]! * level, r = right[i]! * level;
        if (channel.cut) { a.run(l); b.run(r); l = a.high; r = b.high; }
        const dip = 1 - channel.dips * (1 - dips[i]!);
        l *= dip; r *= dip;
        if (moved) { const f = fader + ((next - fader) * (i + 1)) / n; l *= f; r *= f; }
        if (by) { const f = Math.max(0, goes - by * i); l *= f; r *= f; }
        wet.left[i]! += l; wet.right[i]! += r;
        roomIn[i]! += (l + r) * 0.5 * room; echoIn[i]! += (l + r) * 0.5 * echo;
      }
    };
    for (const v of VOICES) if (v !== 'yours' || this.guests) pour(strips[v]);
    if (this.leaving.length) { const whole = LEAVES * this.rate; for (const l of this.leaving) { pour(l.strip, l.left / whole, 1 / whole); l.left -= n; } this.leaving = this.leaving.filter((l) => l.left > 0); }
    this.echo.render(echoIn, wet, roomIn, 0, n);
    this.room.render(roomIn, wet, 0, n, 0.6);
    this.tilt(n);
    this.finish.render(wet, 0, n, this.level * this.lift);
    this.sample += n;
  }
}

/** Renders a number of bars at once, and one more with no new notes for the echo to die away in. */
export function renderBars(track: Track, rate: number, from: number, bars: number, options: { only?: readonly Player[]; card?: Card | null; feel?: Feel; lineup?: Lineup; kit?: Kit } = {}): Stereo {
  const n = clockOf(track.tempo, track.swing, rate).bar(bars + 1), out = { left: new Float32Array(n), right: new Float32Array(n) };
  new Band(track, rate, { from, bars, ...options }).render(out.left, out.right);
  return out;
}
