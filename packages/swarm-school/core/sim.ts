/**
 * The world, one creature at a time: this is the reference that the shaders are tested against. Every sum and
 * product is rounded to 32 bits, in the order the plan gives, because the order is part of the specification.
 */
import { BEAT, brainSize, metronome, sensesOf, weightsIn, type BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { HURDLES } from './hurdles.ts';
import { mealsOf, pieceOf, PRICE, FOOD, type Course } from './food.ts';
import { slideOf, type Ground } from './ground.ts';
import { f32, tanh } from './maths.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from './spec.ts';
import { endsOf, FREE, isFree, rubOf, STORE, type Limits, type Shoves } from './world.ts';

const { dt, tick: TICK, gravity, drag, stiffness, answer, softening, topSpeed } = SPEC.world, { hidden: HIDDEN, feel } = SPEC.brain, { cell, cells, start } = SPEC.floor;
/** The numbers a step uses, in 32 bits. The shaders' constants are written from this same list. */
export const STEP = {
  dt: f32(dt), drag: f32(drag), fall: f32(dt * gravity), push: f32(dt * stiffness), stiffness: f32(stiffness), answer: f32(answer), softening: f32(softening), topSpeed,
  feel, floorStart: start, cellsAUnit: Math.round(1 / cell), lastCell: cells - 1,
} as const;
const { dt: DT, push: PUSH, stiffness: STIFF, softening: SOFT, topSpeed: TOP, feel: FEEL, floorStart: START, cellsAUnit: PER, lastCell: LAST } = STEP;
/** What a creature lives under beside its floor. The first two are what the exploit gallery switches off, to replay creatures that lived by their absence. */
export interface Rules {
  drag: number; answer: number; limits?: Limits; pull?: Float32Array | null; shoves?: Shoves | null;
  /** Where the food of this run falls, for a creature that eats. `blind` hides from it where that is. Without a course it is never hungry, and its food lies ahead, out of its reach: that is how it races, and how its gait is measured. */
  course?: Course | null; blind?: boolean;
}

/**
 * A creature's state. First four numbers for each point: x, y, and the two parts of its velocity. Then how far each
 * muscle is pulled, from -1 to 1, filled up to a whole number of fours because the GPU reads fours. Last come four
 * marks: the work its muscles have done, where a limit ended its run, 1 if one did, and how much of its store of
 * energy is gone, which can be a little more than all of it. Every creature has them, so that limits can be switched on
 * while a swarm learns.
 *
 * One that eats has twelve more in front of its marks. Where the piece of food lies, on which side of it that piece
 * fell, with 0 for none, how many ticks ago it fell or was eaten, and how many have fallen. How far away the piece was
 * at the last tick, the way made toward food, the squares of how empty the store was, added up, and the ticks until its
 * run was over. Then how many pieces fell behind it, how many it ate of those ahead and of those behind, and a spare.
 */
export const PLACE = 4;
export const MEAL = { place: 0, side: 1, clock: 2, count: 3, away: 4, toward: 5, hunger: 6, lived: 7, behind: 8, ateAhead: 9, ateBehind: 10, all: 12 } as const;
export const mealsAt = (frame: Frame): number => PLACE * (frame.points + Math.ceil(frame.muscles / PLACE));
export const marksAt = (frame: Frame): number => mealsAt(frame) + (frame.eats ? MEAL.all : 0);
export const MARK = { work: 0, score: 1, over: 2, gone: 3 } as const;
export const stride = (frame: Frame): number => marksAt(frame) + PLACE;
export const stateSize = (frame: Frame, creatures: number): number => creatures * stride(frame);

/** Puts one creature back at rest on the start pad, with every muscle slack. */
export function rest(frame: Frame, state: Float32Array, creature: number): void {
  const home = creature * stride(frame);
  state.fill(0, home, home + stride(frame));
  for (let p = 0; p < frame.points; p++) { state[home + p * PLACE] = frame.x[p]!; state[home + p * PLACE + 1] = frame.y[p]!; }
}

/** One shove for one creature, between two steps: it changes the speed of the top more than that of the bottom. A run that is over is left alone. */
export function shove(frame: Frame, state: Float32Array, creature: number, push: number): void {
  const home = creature * stride(frame), top = Math.max(...frame.y);
  if (state[home + marksAt(frame) + MARK.over]) return;
  for (let p = 0, o = home; p < frame.points; p++, o += PLACE) state[o + 2] = f32(state[o + 2]! + f32(push * f32(0.5 + f32(state[o + 1]! / top))));
}

/** Body lengths moved since the start, or up to the step in which a limit ended the run. */
export function score(frame: Frame, state: Float32Array, creature: number): number {
  let sum = 0;
  const marks = creature * stride(frame) + marksAt(frame);
  if (state[marks + MARK.over]) return state[marks + MARK.score]!;
  for (let p = 0, o = creature * stride(frame); p < frame.points; p++, o += PLACE) sum = f32(sum + state[o]!);
  return f32(f32(f32(sum / frame.points) - frame.startX) / frame.length);
}
/**
 * What the run of a creature that eats is worth after so many ticks: the way toward food and the pieces. In life its
 * hunger is taken off that, and one that fell went hungry from then on. The distance ahead earns it nothing. While it
 * did, a creature forgot in life how to go back, and the way back cost it three times as much as the way ahead.
 */
export function worth(frame: Frame, state: Float32Array, creature: number, practice: boolean, ticks: number): number {
  const at = creature * stride(frame) + mealsAt(frame), of = (k: number) => state[at + k]!, found = f32(of(MEAL.toward) + f32(PRICE.piece * (of(MEAL.ateAhead) + of(MEAL.ateBehind))));
  return practice ? found : f32(found - f32(PRICE.tick * f32(of(MEAL.hunger) + (ticks - of(MEAL.lived)))));
}

/** Runs one creature from one brain tick to a later one. `steps` is a multiple of 5. */
export type Runner = (brains: Float32Array, state: Float32Array, creature: number, from: number, steps: number) => void;
export interface Watch { /** Called after every step, for tests and traces. */ after?: (step: number, signals: Float32Array) => void; /** Sets the muscles' signals at each tick in place of the brain, for the wobble test. */ drive?: (step: number, signals: Float32Array) => void; /** Adds up what the creature feels, for `rescale` in learners.ts. */ felt?: Float32Array }
/** What a walk is added up in: two numbers for each sense, then the ticks and a spare. */
export const feltSize = (frame: Frame): number => 2 * sensesOf(frame) + 2;

export function runnerFor(frame: Frame, ground: Ground, kind: BrainKind, watch: Watch = {}, { drag, answer: ANSWER, limits = FREE, pull: strength = null, shoves = null, course = null, blind = false }: Rules = STEP): Runner {
  const { points: P, springs: S, muscles: M, inputs: I, a: A, b: B, rest: REST, muscle: MUSCLE, length: LENGTH, startX: START_X } = frame, D = brainSize(kind, frame), SENSES = sensesOf(frame), MIDDLES = weightsIn(kind, frame), SPREADS = MIDDLES + SENSES, beat = metronome(kind);
  const { height, rise, normalX, normalY } = ground, { after, drive, felt } = watch, deep = kind !== 'one-layer';
  const x = new Float32Array(P), y = new Float32Array(P), vx = new Float32Array(P), vy = new Float32Array(P), dx = new Float32Array(P), dy = new Float32Array(P);
  const input = new Float32Array(I), middle = new Float32Array(HIDDEN), signals = new Float32Array(M), pull = new Float32Array(M), target = Float32Array.from(REST);
  const strung = Uint8Array.from(MUSCLE.keys()).filter((s) => MUSCLE[s]! >= 0), STRIDE = stride(frame), MARKS = marksAt(frame);
  // Every line that only a limited run needs stands behind LIMITED, so that a free run goes through the sums it always did.
  const EATS = frame.eats && course !== null, MEALS = mealsOf(frame, limits.weight, course?.practice ?? false), WAY = ground.hurdles ?? null, LIMITED = EATS || WAY !== null || !isFree(limits), FALL = f32(dt * limits.weight), ENDS = endsOf(frame, limits), { store: STORED, back: BACK } = EATS ? MEALS : ENDS, { foot: FOOT } = ENDS, HUNGRY = EATS || (limits.energy !== null && !frame.eats), WEAK = f32(STORED * STORE.weak), DRAG = limits.air === FREE.air ? drag : f32(limits.air), RUB = rubOf(frame, limits.joints), slide = slideOf(ground, limits.grip), TOP_Y = Math.max(...frame.y), REACH = strength ? frame.reach.map((r, s) => (MUSCLE[s]! < 0 ? r : f32(r * strength[MUSCLE[s]!]!))) : frame.reach, was = Float32Array.from(REST), meals = new Float32Array(MEAL.all), LARDER = mealsAt(frame);
  const BEHIND = f32(HURDLES.eyes.back * LENGTH), SIGHT = f32(HURDLES.eyes.far * LENGTH), LOUD = HURDLES.eyes.loud, KEEPS = HURDLES.keeps;
  let gone = 0;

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

  /** A tick of a creature that eats, whose middle is at `cx`: it grows hungry, it takes the piece of food that it has come near enough to, and the next one falls. */
  const eat = (cx: number) => {
    let side = meals[MEAL.side]!, clock = meals[MEAL.clock]! + 1, count = meals[MEAL.count]!;
    if (count === 0) gone = MEALS.gone;
    if (gone > STORED) gone = STORED;
    const empty = f32(gone / STORED); meals[MEAL.hunger] = meals[MEAL.hunger]! + f32(empty * empty); meals[MEAL.lived]!++;
    if (side) {
      const away = f32(Math.abs(f32(meals[MEAL.place]! - cx)) / LENGTH); meals[MEAL.toward] = meals[MEAL.toward]! + f32(meals[MEAL.away]! - away); meals[MEAL.away] = away;
      if (away < PRICE.reach) { gone = f32(gone - MEALS.meal); if (gone < 0) gone = 0; meals[side > 0 ? MEAL.ateAhead : MEAL.ateBehind]!++; side = 0; clock = 0; }
      else if (clock >= FOOD.stays) { side = 0; clock = MEALS.next; }
    }
    if (side === 0 && (count === 0 || clock >= MEALS.next)) {
      const piece = pieceOf(course!.key, count); side = piece.side; clock = 0; count++; if (side < 0) meals[MEAL.behind]!++;
      meals[MEAL.place] = cx + f32(side * f32(LENGTH * piece.far)); meals[MEAL.away] = f32(Math.abs(f32(meals[MEAL.place]! - cx)) / LENGTH);
    }
    meals[MEAL.side] = side; meals[MEAL.clock] = clock; meals[MEAL.count] = count;
    // How full it is, and where the food lies, held between one body length behind and one ahead.
    const to = f32(f32(meals[MEAL.place]! - cx) / LENGTH), last = I - frame.own;
    input[last] = f32(1 - f32(2 * f32(gone / STORED))); input[last + 1] = side === 0 || blind ? 0 : to > 1 ? 1 : to < -1 ? -1 : to;
  };

  /** What a creature whose middle is at `cx` sees of the next thing in its way: nothing at all until it is near. */
  const look = (cx: number) => {
    const first = I - HURDLES.senses; let c = Math.floor(f32(f32(f32(cx - BEHIND) - START) * PER)); c = c < 0 ? 0 : c > LAST ? LAST : c;
    const far = WAY ? f32(f32(WAY.front[c]! - cx) / SIGHT) : 1;
    if (far < 1) { input[first] = f32(LOUD * f32(1 - (far < -1 ? -1 : far))); input[first + 1] = WAY!.up[c]!; input[first + 2] = WAY!.low[c]!; } else input.fill(0, first);
  };

  const think = (brains: Float32Array, at: number, step: number) => {
    let cx = 0, cy = 0;
    for (let p = 0; p < P; p++) { cx = f32(cx + x[p]!); cy = f32(cy + y[p]!); }
    cx = f32(cx / P); cy = f32(cy / P);
    if (EATS) eat(cx); else if (frame.eats) input.fill(1, I - frame.own, I - frame.own + FOOD.senses);
    if (frame.sees) look(cx);
    const now = ((step / TICK) % BEAT) * METRONOME;
    for (let k = 0; k < METRONOME; k++) input[k] = beat[now + k]!;
    for (let p = 0, k = METRONOME; p < P; p++, k += INPUTS_A_POINT) {
      input[k] = f32(f32(x[p]! - cx) / LENGTH); input[k + 1] = f32(f32(y[p]! - cy) / LENGTH);
      input[k + 2] = f32(vx[p]! * FEEL); input[k + 3] = f32(vy[p]! * FEEL);
    }
    for (let k = 0; k < SENSES; k++) {
      const off = f32(input[METRONOME + k]! - brains[at + MIDDLES + k]!);
      if (felt) { felt[2 * k] = felt[2 * k]! + off; felt[2 * k + 1] = felt[2 * k + 1]! + f32(off * off); }
      input[METRONOME + k] = f32(off * brains[at + SPREADS + k]!);
    }
    if (felt) felt[2 * SENSES]!++;
    if (deep) { layer(brains, at, HIDDEN, I, input, middle); layer(brains, at + HIDDEN * I + HIDDEN, M, HIDDEN, middle, signals); }
    else layer(brains, at, M, I, input, signals);
  };

  return (brains, state, creature, from, steps) => {
    const at = creature * D, home = creature * STRIDE, slack = home + P * PLACE;
    for (let p = 0, o = home; p < P; p++, o += PLACE) { x[p] = state[o]!; y[p] = state[o + 1]!; vx[p] = state[o + 2]!; vy[p] = state[o + 3]!; }
    for (let m = 0; m < M; m++) pull[m] = state[slack + m]!;
    const marks = home + MARKS; let work = state[marks + MARK.work]!, over = state[marks + MARK.over]! > 0; gone = state[marks + MARK.gone]!;
    if (EATS) for (let k = 0; k < MEAL.all; k++) meals[k] = state[home + LARDER + k]!;
    for (let step = from; step < from + steps; step++) {
      if (LIMITED && shoves && !over) for (let i = 0; i < shoves.at.length; i++) if (shoves.at[i] === step) for (let p = 0; p < P; p++) vx[p] = f32(vx[p]! + f32(shoves.push[i]! * f32(0.5 + f32(y[p]! / TOP_Y))));
      // A creature whose run is over lets go of every muscle, and drops where it is.
      if (step % TICK === 0) {
        if (over) signals.fill(0); else if (drive) drive(step, signals); else think(brains, at, step);
        if (HUNGRY && f32(STORED - gone) < WEAK) { const left = Math.max(f32(f32(STORED - gone) / WEAK), 0); for (let m = 0; m < M; m++) signals[m] = f32(signals[m]! * left); }
      }
      for (let m = 0; m < M; m++) {
        const s = strung[m]!, now = f32(pull[m]! + f32(ANSWER * f32(signals[m]! - pull[m]!)));
        if (LIMITED) was[s] = f32(REST[s]! + f32(REACH[s]! * pull[m]!));
        pull[m] = now; target[s] = f32(REST[s]! + f32(REACH[s]! * now));
      }
      for (let p = 0; p < P; p++) { dx[p] = 0; dy[p] = 0; }
      if (HUNGRY) { gone = f32(gone - BACK); if (gone < 0) gone = 0; }
      for (let s = 0; s < S; s++) {
        const a = A[s]!, b = B[s]!, ex = f32(x[a]! - x[b]!), ey = f32(y[a]! - y[b]!);
        const long = f32(f32(Math.sqrt(f32(f32(ex * ex) + f32(ey * ey)))) + SOFT);
        if (LIMITED) {
          // The muscle's target moved while its spring had this length. What that gave is added up, and what it took back is not refunded.
          const given = f32(f32(STIFF * f32(was[s]! - target[s]!)) * f32(long - f32(f32(was[s]! + target[s]!) * 0.5)));
          if (given > 0 && !over) { work = f32(work + given); if (HUNGRY) gone = f32(gone + given); }
        }
        let hold = f32(PUSH * f32(long - target[s]!));
        if (LIMITED) hold = f32(hold + f32(f32(RUB[s]! * f32(f32(f32(vx[a]! - vx[b]!) * ex) + f32(f32(vy[a]! - vy[b]!) * ey))) / long));
        const force = f32(hold / long), ix = f32(force * ex), iy = f32(force * ey);
        dx[a] = dx[a]! - ix; dy[a] = dy[a]! - iy; dx[b] = dx[b]! + ix; dy[b] = dy[b]! + iy;
      }
      let broken = false;
      for (let p = 0; p < P; p++) {
        let u = f32(f32(DRAG * vx[p]!) + dx[p]!), v = f32(f32(f32(DRAG * vy[p]!) + dy[p]!) - FALL);
        u = u > TOP ? TOP : u < -TOP ? -TOP : u; v = v > TOP ? TOP : v < -TOP ? -TOP : v;
        // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
        let nx = f32(x[p]! + f32(DT * u)), ny = f32(y[p]! + f32(DT * v)), place = f32(f32(nx - START) * PER), c = Math.floor(place);
        c = c < 0 ? 0 : c > LAST ? LAST : c;
        if (ny < f32(height[c]! + f32(rise[c]! * f32(place - c)))) {
          // A fall is a point on the floor that is no foot.
          if (LIMITED && !FOOT[p] && !WAY?.loose[c]) broken = true;
          const into = f32(f32(u * normalX[c]!) + f32(v * normalY[c]!));
          if (into < 0) {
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
      if (LIMITED && !over && broken) {
        let sum = 0;
        for (let p = 0; p < P; p++) sum = f32(sum + x[p]!);
        over = true; state[marks + MARK.score] = f32(f32(f32(sum / P) - START_X) / LENGTH); signals.fill(0);
      }
      if (after) {
        for (let p = 0, o = home; p < P; p++, o += PLACE) { state[o] = x[p]!; state[o + 1] = y[p]!; state[o + 2] = vx[p]!; state[o + 3] = vy[p]!; }
        for (let m = 0; m < M; m++) state[slack + m] = pull[m]!;
        state[marks + MARK.work] = work; state[marks + MARK.over] = over ? 1 : 0; state[marks + MARK.gone] = gone; if (EATS) state.set(meals, home + LARDER);
        after(step, signals);
      }
    }
    for (let p = 0, o = home; p < P; p++, o += PLACE) { state[o] = x[p]!; state[o + 1] = y[p]!; state[o + 2] = vx[p]!; state[o + 3] = vy[p]!; }
    for (let m = 0; m < M; m++) state[slack + m] = pull[m]!;
    state[marks + MARK.work] = work; state[marks + MARK.over] = over ? 1 : 0; state[marks + MARK.gone] = gone; if (EATS) state.set(meals, home + LARDER);
  };
}
