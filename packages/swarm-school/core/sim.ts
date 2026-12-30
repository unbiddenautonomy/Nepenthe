/**
 * The world, one creature at a time: this is the reference that the shaders are tested against. Every sum and
 * product is rounded to 32 bits, in the order the plan gives, because the order is part of the specification.
 */
import { beatOf, brainSize, metronome, sensesOf, weightsIn, type BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { HURDLES } from './hurdles.ts';
import { slideOf, type Ground } from './ground.ts';
import { f32, tanh } from './maths.ts';
import { ratesOf, TALLY, type Rates } from './pay.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from './spec.ts';
import { endsOf, HOME, rubOf, STORE, type Limits, type Shoves } from './world.ts';

const { dt, tick: TICK, bone, range, answer, softening, topSpeed } = SPEC.world, { hidden: HIDDEN, feel } = SPEC.brain, { cell, cells, start } = SPEC.floor;
/** The numbers a step uses, in 32 bits. The shaders' constants are written from this same list. */
export const STEP = {
  dt: f32(dt), bone: f32(bone), longest: f32(1 + range), shortest: f32(1 - range), answer: f32(answer), softening: f32(softening), topSpeed,
  feel, floorStart: start, cellsAUnit: Math.round(1 / cell), lastCell: cells - 1,
} as const;
const { dt: DT, bone: BONE, longest: LONG, shortest: SHORT, softening: SOFT, topSpeed: TOP, feel: FEEL, floorStart: START, cellsAUnit: PER, lastCell: LAST } = STEP;
/** What a creature lives under beside its floor. The first is what the exploit gallery switches off, to replay creatures that lived by its absence. */
export interface Rules {
  answer: number; limits?: Limits; pull?: Float32Array | null; shoves?: Shoves | null;
  /** What a tick adds up with, where that is not what it is for everybody. A reader can count one cost alone with it, and no walk changes. */
  counts?: Partial<Rates>;
}

/**
 * A creature's state. First four numbers for each point: x, y, and the two parts of its velocity. Then how far each
 * muscle is pulled, from -1 to 1, filled up to a whole number of fours because the GPU reads fours. Last come twelve
 * marks. The work its muscles have done, where its run ended, 1 if it did, and how much of its store of energy is gone,
 * which can be a little more than all of it. Its speed, evened out, the x of its centre at the last tick, the pace it
 * earned and what that cost it, see pay.ts. The ticks it lived, and two rows of bits, one for each point: those that
 * touched the floor since the last tick, which it feels, and those that were on it in the last step. And how many ticks
 * its metronome is ahead.
 */
export const PLACE = 4;
export const marksAt = (frame: Frame): number => PLACE * (frame.points + Math.ceil(frame.muscles / PLACE));
export const MARK = { work: 0, score: 1, over: 2, gone: 3, slow: 4, last: 5, paid: 6, cost: 7, alive: 8, touch: 9, floor: 10, phase: 11, all: 12 } as const;
export const stride = (frame: Frame): number => marksAt(frame) + MARK.all;
export const stateSize = (frame: Frame, creatures: number): number => creatures * stride(frame);

/** Puts one creature back at rest on the start pad, with every muscle slack. */
export function rest(frame: Frame, state: Float32Array, creature: number): void {
  const home = creature * stride(frame);
  state.fill(0, home, home + stride(frame));
  let feet = 0; for (let p = 0; p < frame.points; p++) { state[home + p * PLACE] = frame.x[p]!; state[home + p * PLACE + 1] = frame.y[p]!; if (frame.y[p] === 0) feet += 1 << p; }
  const marks = home + marksAt(frame); state[marks + MARK.last] = frame.startX; state[marks + MARK.touch] = feet; state[marks + MARK.floor] = feet;
}

/** One shove for one creature, between two steps: it changes the speed of the top more than that of the bottom. A run that is over is left alone. */
export function shove(frame: Frame, state: Float32Array, creature: number, push: number): void {
  const home = creature * stride(frame), top = Math.max(...frame.y);
  if (state[home + marksAt(frame) + MARK.over]) return;
  for (let p = 0, o = home; p < frame.points; p++, o += PLACE) state[o + 2] = f32(state[o + 2]! + f32(push * f32(0.5 + f32(state[o + 1]! / top))));
}

/** Body lengths that its centre of mass moved since the start, or up to the step in which its run ended. */
export function score(frame: Frame, state: Float32Array, creature: number): number {
  let sum = 0;
  const marks = creature * stride(frame) + marksAt(frame);
  if (state[marks + MARK.over]) return state[marks + MARK.score]!;
  for (let p = 0, o = creature * stride(frame); p < frame.points; p++, o += PLACE) sum = f32(sum + f32(frame.mass[p]! * state[o]!));
  return f32(f32(f32(sum / frame.points) - frame.startX) / frame.length);
}

/** What each creature of a swarm came to, in the order of `TALLY`. */
export function talliesOf(frame: Frame, state: Float32Array, n = state.length / stride(frame)): Float32Array {
  const tallies = new Float32Array(TALLY.size * n);
  for (let i = 0; i < n; i++) { const marks = i * stride(frame) + marksAt(frame); tallies.set([score(frame, state, i), state[marks + MARK.paid]!, state[marks + MARK.cost]!, state[marks + MARK.alive]!], TALLY.size * i); }
  return tallies;
}

/** Runs one creature from one brain tick to a later one. `steps` is a whole number of ticks. */
export type Runner = (brains: Float32Array, state: Float32Array, creature: number, from: number, steps: number) => void;
export interface Watch { /** Called after every step, for tests and traces. */ after?: (step: number, signals: Float32Array) => void; /** Sets the muscles' signals at each tick in place of the brain, for the wobble test. */ drive?: (step: number, signals: Float32Array) => void; /** Adds up what the creature feels, for `rescale` in learners.ts. */ felt?: Float32Array }
/** What a walk is added up in: two numbers for each sense, then how often it was felt and a spare. */
export const feltSize = (frame: Frame): number => 2 * sensesOf(frame) + 2;

export function runnerFor(frame: Frame, ground: Ground, kind: BrainKind, watch: Watch = {}, { answer: ANSWER, limits = HOME, pull: strength = null, shoves = null, counts = {} }: Rules = STEP): Runner {
  const { points: P, springs: S, muscles: M, inputs: I, voices: V, voice: VOICE, side: SIDE, feet: FEET, mirror: MIRROR, a: A, b: B, rest: REST, stiff: STIFF, muscle: MUSCLE, mass: MASS, light: LIGHT, length: LENGTH, startX: START_X, triangles: T, round: ROUND } = frame;
  const D = brainSize(kind, frame), SENSES = sensesOf(frame), MIDDLES = weightsIn(kind, frame), SPREADS = MIDDLES + SENSES, BEAT = beatOf(frame, limits.weight), beat = metronome(kind, BEAT), PAIRED = SIDE.some((far) => far === 1);
  const { height, rise, normalX, normalY } = ground, { after, drive, felt } = watch, deep = kind !== 'one-layer', { pace: PACE, keeps: KEEP, adds: ADD, often: OFTEN, force: FORCE, load: LOAD, energy: ENERGY, effort: EFFORT, landing: LANDING, shake: SHAKE, haste: HASTE, scuff: SCUFF, bears: BEARS } = { ...ratesOf(frame, limits.weight), ...counts };
  const x = new Float32Array(P), y = new Float32Array(P), vx = new Float32Array(P), vy = new Float32Array(P), dx = new Float32Array(P), dy = new Float32Array(P), load = new Float32Array(P);
  const raw = new Float32Array(SENSES), input = new Float32Array(I), middle = new Float32Array(HIDDEN), said = new Float32Array(V), signals = new Float32Array(M), pull = new Float32Array(M), before = new Float32Array(M), target = Float32Array.from(REST), was = Float32Array.from(REST);
  const strung = Uint8Array.from(MUSCLE.keys()).filter((s) => MUSCLE[s]! >= 0), STRIDE = stride(frame), MARKS = marksAt(frame), MOST = REST.map((long) => long * LONG), LEAST = REST.map((long) => long * SHORT);
  const WAY = ground.hurdles ?? null, FALL = f32(dt * limits.weight), ENDS = endsOf(frame, limits), { store: STORED, back: BACK, foot: FOOT } = ENDS, HUNGRY = limits.energy !== null, FRAIL = limits.fragility > 0, WEAK = f32(STORED * STORE.weak), DRAG = f32(limits.air), RUB = rubOf(frame, limits.joints), slide = slideOf(ground, limits.grip), TOP_Y = Math.max(...frame.y), REACH = strength ? frame.reach.map((r, s) => (MUSCLE[s]! < 0 ? r : f32(r * strength[MUSCLE[s]!]!))) : frame.reach;
  const BEHIND = f32(HURDLES.eyes.back * LENGTH), SIGHT = f32(HURDLES.eyes.far * LENGTH), LOUD = HURDLES.eyes.loud, KEEPS = HURDLES.keeps;
  let gone = 0, touch = 0;

  /** rows x columns of weights at `at`, then one bias a row. Four rows go side by side, which changes the speed and not the sums. */
  const layer = (w: Float32Array, at: number, rows: number, columns: number, from: Float32Array, to: Float32Array) => {
    const bias = at + rows * columns;
    let r = 0;
    for (; r + 4 <= rows; r += 4) {
      const p = at + r * columns, q = p + columns, s = q + columns, t = s + columns;
      let e = w[bias + r]!, f = w[bias + r + 1]!, g = w[bias + r + 2]!, h = w[bias + r + 3]!;
      for (let c = 0; c < columns; c++) {
        const v = from[c]!;
        e = f32(e + f32(w[p + c]! * v)); f = f32(f + f32(w[q + c]! * v)); g = f32(g + f32(w[s + c]! * v)); h = f32(h + f32(w[t + c]! * v));
      }
      to[r] = tanh(e); to[r + 1] = tanh(f); to[r + 2] = tanh(g); to[r + 3] = tanh(h);
    }
    for (; r < rows; r++) {
      let e = w[bias + r]!;
      for (let c = 0, p = at + r * columns; c < columns; c++) e = f32(e + f32(w[p + c]! * from[c]!));
      to[r] = tanh(e);
    }
  };

  /** What a creature whose middle is at `cx` sees of the next thing in its way: nothing at all until it is near. */
  const look = (cx: number) => {
    const first = SENSES - HURDLES.senses; let c = Math.floor(f32(f32(f32(cx - BEHIND) - START) * PER)); c = c < 0 ? 0 : c > LAST ? LAST : c;
    const far = WAY ? f32(f32(WAY.front[c]! - cx) / SIGHT) : 1;
    if (far < 1) { raw[first] = f32(LOUD * f32(1 - (far < -1 ? -1 : far))); raw[first + 1] = WAY!.up[c]!; raw[first + 2] = WAY!.low[c]!; } else raw.fill(0, first);
  };

  const centre = (of: Float32Array) => { let sum = 0; for (let p = 0; p < P; p++) sum = f32(sum + f32(MASS[p]! * of[p]!)); return f32(sum / P); };

  /**
   * One half of the brain: the near one, or the far one with all senses of the two sides changed over and its metronome
   * half a beat on. Each half speaks to the muscles of its own side.
   */
  const half = (brains: Float32Array, at: number, tick: number, far: 0 | 1) => {
    const now = ((tick + (far ? BEAT / 2 : 0)) % BEAT) * METRONOME;
    for (let k = 0; k < METRONOME; k++) input[k] = beat[now + k]!;
    for (let k = 0; k < SENSES; k++) {
      const off = f32(raw[far ? MIRROR[k]! : k]! - brains[at + MIDDLES + k]!);
      if (felt) { felt[2 * k] = felt[2 * k]! + off; felt[2 * k + 1] = felt[2 * k + 1]! + f32(off * off); }
      input[METRONOME + k] = f32(off * brains[at + SPREADS + k]!);
    }
    if (felt) felt[2 * SENSES]!++;
    if (deep) { layer(brains, at, HIDDEN, I, input, middle); layer(brains, at + HIDDEN * I + HIDDEN, V, HIDDEN, middle, said); }
    else layer(brains, at, V, I, input, said);
    for (let m = 0; m < M; m++) if (SIDE[m] === far) signals[m] = said[VOICE[m]!]!;
  };
  const think = (brains: Float32Array, at: number, tick: number) => {
    const cx = centre(x), cy = centre(y);
    if (frame.sees) look(cx);
    for (let p = 0, k = 0; p < P; p++, k += INPUTS_A_POINT) {
      raw[k] = f32(f32(x[p]! - cx) / LENGTH); raw[k + 1] = f32(f32(y[p]! - cy) / LENGTH);
      raw[k + 2] = f32(vx[p]! * FEEL); raw[k + 3] = f32(vy[p]! * FEEL);
    }
    for (let f = 0; f < FEET.length; f++) raw[INPUTS_A_POINT * P + f] = (touch >> FEET[f]!) & 1;
    half(brains, at, tick, 0); if (PAIRED) half(brains, at, tick, 1);
  };

  return (brains, state, creature, from, steps) => {
    const at = creature * D, home = creature * STRIDE, slack = home + P * PLACE, marks = home + MARKS;
    for (let p = 0, o = home; p < P; p++, o += PLACE) { x[p] = state[o]!; y[p] = state[o + 1]!; vx[p] = state[o + 2]!; vy[p] = state[o + 3]!; }
    for (let m = 0; m < M; m++) pull[m] = state[slack + m]!;
    let work = state[marks + MARK.work]!, over = state[marks + MARK.over]! > 0, slow = state[marks + MARK.slow]!, last = state[marks + MARK.last]!, paid = state[marks + MARK.paid]!, cost = state[marks + MARK.cost]!, alive = state[marks + MARK.alive]!, floor = state[marks + MARK.floor]!; const ahead = state[marks + MARK.phase]!;
    gone = state[marks + MARK.gone]!; touch = state[marks + MARK.touch]!; let spent = 0, tense = 0, scuffed = 0;
    const end = () => { over = true; state[marks + MARK.score] = f32(f32(centre(x) - START_X) / LENGTH); signals.fill(0); };
    const keep = () => {
      for (let p = 0, o = home; p < P; p++, o += PLACE) { state[o] = x[p]!; state[o + 1] = y[p]!; state[o + 2] = vx[p]!; state[o + 3] = vy[p]!; }
      for (let m = 0; m < M; m++) state[slack + m] = pull[m]!;
      state[marks + MARK.work] = work; state[marks + MARK.over] = over ? 1 : 0; state[marks + MARK.gone] = gone; state[marks + MARK.slow] = slow; state[marks + MARK.last] = last; state[marks + MARK.paid] = paid; state[marks + MARK.cost] = cost; state[marks + MARK.alive] = alive; state[marks + MARK.touch] = touch; state[marks + MARK.floor] = floor;
    };
    for (let step = from; step < from + steps; step++) {
      if (step % TICK === 0) {
        if (shoves && !over) for (let i = 0; i < shoves.at.length; i++) if (shoves.at[i] === step) for (let p = 0; p < P; p++) vx[p] = f32(vx[p]! + f32(shoves.push[i]! * f32(0.5 + f32(y[p]! / TOP_Y))));
        // A creature whose run is over lets go of every muscle, and drops where it is.
        if (over) signals.fill(0); else if (drive) drive(step, signals); else think(brains, at, step / TICK + ahead);
        if (HUNGRY && f32(STORED - gone) < WEAK) { const left = Math.max(f32(f32(STORED - gone) / WEAK), 0); for (let m = 0; m < M; m++) signals[m] = f32(signals[m]! * left); }
        before.set(pull); load.fill(0); touch = 0; spent = 0; tense = 0; scuffed = 0;
      }
      for (let m = 0; m < M; m++) {
        const s = strung[m]!, now = f32(pull[m]! + f32(ANSWER * f32(signals[m]! - pull[m]!)));
        was[s] = f32(REST[s]! + f32(REACH[s]! * pull[m]!)); pull[m] = now; target[s] = f32(REST[s]! + f32(REACH[s]! * now));
      }
      for (let p = 0; p < P; p++) { dx[p] = 0; dy[p] = 0; }
      if (HUNGRY) { gone = f32(gone - BACK); if (gone < 0) gone = 0; }
      for (let s = 0; s < S; s++) {
        const a = A[s]!, b = B[s]!, ex = f32(x[a]! - x[b]!), ey = f32(y[a]! - y[b]!);
        const long = f32(f32(Math.sqrt(f32(f32(ex * ex) + f32(ey * ey)))) + SOFT);
        let pulls = f32(STIFF[s]! * f32(long - target[s]!));
        if (MUSCLE[s]! >= 0) {
          // The muscle's target moved while its spring had this length. What that gave is added up, and what it took back is not refunded.
          const given = f32(f32(STIFF[s]! * f32(was[s]! - target[s]!)) * f32(long - f32(f32(was[s]! + target[s]!) * 0.5))), hard = f32(pulls * FORCE);
          if (!over) { if (given > 0) { spent = f32(spent + given); if (HUNGRY) gone = f32(gone + given); } tense = f32(tense + f32(hard * hard)); }
          // Where its joint goes no further it stops like a bone.
          if (long > MOST[s]!) pulls = f32(pulls + f32(BONE * f32(long - MOST[s]!))); else if (long < LEAST[s]!) pulls = f32(pulls + f32(BONE * f32(long - LEAST[s]!)));
        }
        const hold = f32(f32(DT * pulls) + f32(f32(RUB[s]! * f32(f32(f32(vx[a]! - vx[b]!) * ex) + f32(f32(vy[a]! - vy[b]!) * ey))) / long));
        const force = f32(hold / long), ix = f32(force * ex), iy = f32(force * ey);
        dx[a] = dx[a]! - ix; dy[a] = dy[a]! - iy; dx[b] = dx[b]! + ix; dy[b] = dy[b]! + iy;
      }
      let broken = false, down = 0;
      for (let p = 0; p < P; p++) {
        let u = f32(f32(DRAG * vx[p]!) + f32(dx[p]! * LIGHT[p]!)), v = f32(f32(f32(DRAG * vy[p]!) + f32(dy[p]! * LIGHT[p]!)) - FALL);
        u = u > TOP ? TOP : u < -TOP ? -TOP : u; v = v > TOP ? TOP : v < -TOP ? -TOP : v;
        // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
        let nx = f32(x[p]! + f32(DT * u)), ny = f32(y[p]! + f32(DT * v)), place = f32(f32(nx - START) * PER), c = Math.floor(place);
        c = c < 0 ? 0 : c > LAST ? LAST : c;
        if (ny < f32(height[c]! + f32(rise[c]! * f32(place - c)))) {
          // A fall is a point on the floor that is no foot.
          if (!FOOT[p] && !WAY?.loose[c]) broken = true;
          down += 1 << p;
          const into = f32(f32(u * normalX[c]!) + f32(v * normalY[c]!));
          if (into < 0) {
            load[p] = f32(load[p]! - f32(MASS[p]! * into));
            // A foot that comes down fast is a stumble, and one that is down already is not.
            if (!((floor >> p) & 1) && !over) scuffed = f32(scuffed + f32(f32(0.5 * MASS[p]!) * f32(f32(u * u) + f32(v * v))));
            const along = f32(f32(f32(u * normalY[c]!) - f32(v * normalX[c]!)) * slide[c]!);
            u = f32(along * normalY[c]!); v = f32(-along * normalX[c]!);
            nx = f32(x[p]! + f32(DT * u)); ny = f32(y[p]! + f32(DT * v)); place = f32(f32(nx - START) * PER); c = Math.floor(place);
            c = c < 0 ? 0 : c > LAST ? LAST : c;
          }
          // Still under the ground after the move: out along the cell's normal to the surface.
          const under = f32(f32(height[c]! + f32(rise[c]! * f32(place - c))) - ny);
          if (under > 0) { const out = f32(under * normalY[c]!); nx = f32(nx + f32(out * normalX[c]!)); ny = f32(ny + f32(out * normalY[c]!)); }
        }
        if (WAY) {
          // The underside of a bar is the floor's rule upside down, and it never ends a run.
          place = f32(f32(nx - START) * PER); c = Math.floor(place); c = c < 0 ? 0 : c > LAST ? LAST : c;
          if (ny > f32(WAY.over[c]! + f32(WAY.overRise[c]! * f32(place - c)))) {
            if (f32(f32(u * WAY.overX[c]!) + f32(v * WAY.overY[c]!)) > 0) {
              const along = f32(f32(f32(u * WAY.overY[c]!) - f32(v * WAY.overX[c]!)) * KEEPS); u = f32(along * WAY.overY[c]!); v = f32(-along * WAY.overX[c]!);
              nx = f32(x[p]! + f32(DT * u)); ny = f32(y[p]! + f32(DT * v)); place = f32(f32(nx - START) * PER); c = Math.floor(place); c = c < 0 ? 0 : c > LAST ? LAST : c;
            }
            const above = f32(ny - f32(WAY.over[c]! + f32(WAY.overRise[c]! * f32(place - c))));
            if (above > 0) { const out = f32(above * WAY.overY[c]!); nx = f32(nx - f32(out * WAY.overX[c]!)); ny = f32(ny - f32(out * WAY.overY[c]!)); }
          }
        }
        x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;
      }
      floor = down; touch |= down;
      if (broken && !over) end();
      if (step % TICK === TICK - 1) {
        // A triangle of bones that has turned inside out is a broken body.
        if (FRAIL && !over) for (let t = 0, k = 0; t < ROUND.length && !over; t++, k += 3) {
          const a = T[k]!, b = T[k + 1]!, c = T[k + 2]!, turn = f32(f32(f32(x[b]! - x[a]!) * f32(y[c]! - y[a]!)) - f32(f32(y[b]! - y[a]!) * f32(x[c]! - x[a]!)));
          if (turn * ROUND[t]! < 0) end();
        }
        if (!over) {
          const now = centre(x); slow = f32(f32(slow * KEEP) + f32(f32(f32(now - last) * OFTEN) * ADD)); last = now; work = f32(work + spent); alive++;
          let pressed = 0, hurt = 0, quick = 0;
          for (let p = 0; p < P; p++) { const by = f32(load[p]! * LOAD), much = f32(by - BEARS); pressed = f32(pressed + by); if (much > 0) hurt = f32(hurt + much); }
          for (let m = 0; m < M; m++) { const by = f32(pull[m]! - before[m]!); quick = f32(quick + f32(by * by)); }
          const share = f32(slow * PACE), rocks = f32(pressed - 1); paid = f32(paid + (share > 1 ? 1 : share));
          cost = f32(cost + f32(f32(f32(f32(f32(f32(ENERGY * spent) + f32(EFFORT * tense)) + f32(LANDING * hurt)) + f32(SHAKE * f32(rocks * rocks))) + f32(HASTE * quick)) + f32(SCUFF * scuffed)));
        }
      }
      if (after) { keep(); after(step, signals); }
    }
    keep();
  };
}
