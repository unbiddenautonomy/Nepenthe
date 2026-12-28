/**
 * One creature that walks on for as long as anybody watches, on a floor without an end. A new brain takes over in
 * mid-stride. It runs on the twin and nothing learns from it: the learner has its own test, which always starts from
 * rest and always takes the same time.
 */
import type { BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { mealsOf } from './food.ts';
import { GAIT, feetOf } from './gait.ts';
import { floorHeight, STRETCH, trackOf, type Ground, type Track } from './ground.ts';
import { courseKey, layOut, type Thing } from './hurdles.ts';
import { MARK, marksAt, MEAL, mealsAt, PLACE, rest, runnerFor, shove, stateSize, STEP, type Runner } from './sim.ts';
import { pairKey } from './rng.ts';
import { SPEC } from './spec.ts';
import { shovesOf, STORE, type World } from './world.ts';

const { dt, episode, tick } = SPEC.world, { seen: SEEN } = GAIT, { cell, start, gapCells: DEEP } = SPEC.floor;
/** The steps that it lies where it fell. Then the share of the way its brain makes in a test that it has to keep up, or it is set on its feet. */
export const RISE = { after: 200, share: 0.5 } as const;
/** On a course one thing can hold it up for good. There it is set on its feet once so many steps have brought it on by less than this, in body lengths. */
export const STUCK = { steps: 750, lengths: 0.5 } as const;
/** One that eats and finds nothing lies there without strength. After so many steps it gets up again, with as much in its store as at the start. */
export const STARVED = 500;

export class Walker {
  readonly frame: Frame;
  /** One creature's state, laid out as in a swarm. A stretch of the floor is left behind now and then, so its places are small numbers and stay exact. */
  readonly state: Float32Array;
  /** The same one tick earlier, and what lies between the two: most screens show more pictures a second than the world has ticks. */
  #was: Float32Array; #between: Float32Array;
  /** What has to be added to a place in the state: the floor that it has left behind, and how much that floor climbed. */
  gone = 0; climbed = 0;
  /** Steps since it set out, and how often it was set on its feet again. */
  at = 0; rose = 0;
  /** For each foot, from hind to fore, whether it was down at each step of the last four seconds. Step `at` is at `at % GAIT.seen`. */
  readonly falls: Uint8Array[];
  track!: Track; brain: Float32Array | null = null; world: World | null = null;
  /** How many body lengths its brain makes in a test, or 0 while that is not known. */
  due = 0;
  /** For a creature that eats: how many pieces fell ahead of it and behind it before it was last set on its feet, and how many of each it ate. */
  #eaten = { ahead: 0, behind: 0, ateAhead: 0, ateBehind: 0 }; #blind = false;
  /** Whether its food falls as in practice. */
  practice = false;
  /** The floor under it now, which on a course has hurdles and bars and no end either: the key that says where they stand, and how many of its cells are left behind. */
  #ground!: Ground; #way = { key: 0, gone: 0 }; #failed = -1;
  #kind: BrainKind; #run!: Runner; #feet: number[]; #seed: number; #since = 0; #from = 0; #fell = 0; #starved = 0; #zero = 0;

  constructor(frame: Frame, kind: BrainKind, seed: number) {
    this.frame = frame; this.#kind = kind; this.#seed = seed; this.state = new Float32Array(stateSize(frame, 1)); rest(frame, this.state, 0);
    this.#was = this.state.slice(); this.#between = this.state.slice();
    this.#feet = feetOf(frame); this.falls = this.#feet.map(() => new Uint8Array(SEEN));
  }

  /** How it stands when `part` of the next tick has passed, from 0 to 1. A picture of this is one tick late, and it glides. */
  between(part: number): Float32Array {
    const { state } = this, was = this.#was, to = this.#between; to.set(state);
    for (let i = 0; i < PLACE * this.frame.points; i++) to[i] = was[i]! + (state[i]! - was[i]!) * part;
    return to;
  }
  /** Where the middle of its body is, in the state's own places. */
  get x(): number { let sum = 0; for (let p = 0; p < this.frame.points; p++) sum += this.state[p * PLACE]!; return sum / this.frame.points; }
  /** Body lengths since it set out. */
  get lengths(): number { return (this.gone + this.x - this.frame.startX) / this.frame.length; }
  get #down(): boolean { return this.state[marksAt(this.frame) + MARK.over]! > 0; }

  #meal(k: number): number { return this.state[mealsAt(this.frame) + k]!; }
  /** How full its store is, from 0 to 1, and where the piece of food lies, in the state's own places, if there is one. */
  get full(): number { const { store } = mealsOf(this.frame, this.world!.limits.weight, this.practice); return Math.max(0, 1 - this.state[marksAt(this.frame) + MARK.gone]! / store); }
  get food(): number | null { return this.#meal(MEAL.side) ? this.#meal(MEAL.place) : null; }
  /** Every piece that has fallen and is not there any more, since it set out: how many fell ahead and behind, and how many of each it ate. */
  get eaten(): { ahead: number; behind: number; ateAhead: number; ateBehind: number } {
    const { ahead, behind, ateAhead, ateBehind } = this.#eaten, back = this.#meal(MEAL.behind), side = this.#meal(MEAL.side);
    return { ahead: ahead + this.#meal(MEAL.count) - back - Number(side > 0), behind: behind + back - Number(side < 0), ateAhead: ateAhead + this.#meal(MEAL.ateAhead), ateBehind: ateBehind + this.#meal(MEAL.ateBehind) };
  }
  /** What stands in its way and behind it, in the state's own places. */
  get things(): readonly Thing[] { return this.#ground.hurdles?.things ?? []; }
  /** Whether it can sense where its food lies. */
  get blind(): boolean { return this.#blind; }
  set blind(on: boolean) { this.#blind = on; this.#make(); }

  /** Another world. A new floor begins with its start pad under the creature's feet. In practice, food falls at once and the store fills by itself. */
  live(world: World, practice = false): void {
    const { ground, level } = world, floor = this.world?.ground !== ground || Boolean(this.world?.level) !== Boolean(level); this.world = world;
    if (floor) { if (this.track) this.#move(this.x - this.frame.startX, floorHeight(this.track.ground, this.x)); this.track = trackOf(ground); this.#way = { key: courseKey(this.#seed, 0), gone: 0 }; }
    this.practice = practice; this.#lay();
  }
  #lay(): void { const { level } = this.world!; this.#ground = level ? layOut(this.frame, this.#way.key, level, null, this.#way.gone) : this.track.ground; this.#make(); }
  #make(): void {
    const { limits, pull } = this.world!, course = this.frame.eats ? { key: pairKey(this.#seed, this.rose, 0xfffffffd), practice: this.practice } : null;
    this.#run = runnerFor(this.frame, this.#ground, this.#kind, { after: (step) => this.#feel(step) }, { ...STEP, limits: { ...limits, shoves: false }, pull, course, blind: this.#blind });
  }
  /** Another brain, in mid-stride. */
  learn(brain: Float32Array): void { if (this.at - this.#since >= this.#patience / 2) this.#check(); this.brain = brain; this.#again(); }
  /** Goes on as a creature of a swarm, from where that one is in its test. Its floor lies `gone` and `climbed` away, and `course` says what stands on it. */
  become(state: Float32Array, at: number, gone: number, climbed: number, course = 0): void { if (this.world?.level) { this.#way = { key: course, gone: 0 }; this.#lay(); } this.state.set(state); this.#was.set(state); this.at = at; this.#zero = 0; this.gone = gone; this.climbed = climbed; this.#wrap(); this.#again(); }
  shove(push: number): void { shove(this.frame, this.state, 0, push); }

  /** A multiple of 5 steps. */
  step(steps: number): void {
    if (!this.brain) return;
    for (const end = this.at + steps; this.at < end; ) {
      if (this.world!.limits.shoves) { const { at, push } = shovesOf(this.#seed, 1 + Math.floor(this.at / episode)); at.forEach((step, i) => { if (step === this.at % episode) this.shove(push[i]!); }); }
      this.#was.set(this.state); this.#run(this.brain, this.state, 0, this.at - this.#zero, tick); this.at += tick;
      if (this.#down) { this.#fell ||= this.at; if (this.at - this.#fell >= RISE.after) this.#stand(); }
      else if (this.frame.eats && this.full === 0) { this.#starved ||= this.at; if (this.at - this.#starved >= STARVED) this.#stand(); }
      else if (this.at - this.#since >= this.#patience) this.#check();
      this.#wrap();
    }
  }

  #feel(step: number): void { this.#feet.forEach((p, row) => { this.falls[row]![(step + this.#zero) % SEEN] = Number(this.state[p * PLACE + 1]! - floorHeight(this.#ground, this.state[p * PLACE]!) < GAIT.near); }); }
  /** A brain that got further in its test than this has lost its feet, or its way. */
  #check(): void { const share = (this.at - this.#since) / episode; if (this.world?.level ? this.lengths - this.#from < (STUCK.lengths * (this.at - this.#since)) / STUCK.steps : this.due > 0 && this.lengths - this.#from < RISE.share * this.#rested * share * this.due) this.#stand(); else this.#again(); }
  get #patience(): number { return this.world?.level ? STUCK.steps : episode; }
  /** In its test a creature starts with a full store of energy. This is the share of all that energy that it has when it walks on for good. */
  get #rested(): number { const { energy } = this.world!.limits, back = (energy ?? 0) * episode * dt; return energy === null ? 1 : back / (back + STORE.lasts); }
  #again(): void { this.#since = this.at; this.#from = this.lengths; this.#fell = this.#starved = 0; }
  /** On its feet and at rest where it is, or just past the pit or the ice that it stood on. Its brain's clock starts again too, so that it sets out as it does in a test. */
  #stand(): void {
    const { frame, state } = this, ground = this.#ground, { hurdles } = ground, under = (p: number, x: number) => floorHeight(ground, x + frame.x[p]!), bad = (x: number) => { const i = Math.floor((x - start) / cell); return hurdles?.loose[i] || ground.slide[i]! > 0.5 || ground.height[i]! < ground.height[i - DEEP]! - PIT; };
    let x = this.x - frame.startX;
    // What it failed at twice it is lifted over, or it would stand in front of the same thing for good.
    const next = this.things.findIndex(({ back }) => back > this.x - HALF * frame.length), thing = this.things[next], far = thing ? Math.round((this.gone + thing.front) / cell) : -1;
    if (thing && thing.front - this.x < frame.length) { if (this.#failed === far) x = thing.back + frame.length - frame.startX; this.#failed = far; }
    // On a course there is room for the whole body between two things, and not only for its feet.
    const spots = hurdles ? [...frame.x] : this.#feet.map((p) => frame.x[p]!); while (spots.some((dx) => bad(x + dx))) x += cell;
    const y = Math.max(...frame.x.map((_, p) => under(p, x) - frame.y[p]!)); if (frame.eats) this.#eaten = this.eaten; rest(frame, state, 0); this.rose++; if (frame.eats) this.#make();
    for (let p = 0; p < frame.points; p++) { state[p * PLACE] = state[p * PLACE]! + x; state[p * PLACE + 1] = state[p * PLACE + 1]! + y; }
    this.#was.set(state); this.#zero = this.at; this.#again();
  }
  /** Leaves a stretch of the floor behind, or goes back over one. */
  #wrap(): void {
    const { long, climb } = this.track, x = this.x, by = x > long + EDGE ? 1 : x < -2 * EDGE ? -1 : 0; if (!by) return;
    this.#move(by * long, by * climb); if (this.world?.level) { this.#way.gone += by * STRETCH.long; this.#lay(); }
  }
  #move(x: number, y: number): void { this.gone += x; this.climbed += y; for (const state of [this.state, this.#was]) { if (this.frame.eats) state[mealsAt(this.frame) + MEAL.place] = state[mealsAt(this.frame) + MEAL.place]! - x; for (let p = 0; p < this.frame.points; p++) { state[p * PLACE] = state[p * PLACE]! - x; state[p * PLACE + 1] = state[p * PLACE + 1]! - y; } } }
}
/** How far past a stretch's end it goes before the stretch is left behind, and how deep a hole is a pit, in the world's units. */
const EDGE = 0.1, PIT = 0.1;
/** A thing is behind it once it is this many body lengths past the thing's back edge. */
const HALF = 0.5;

