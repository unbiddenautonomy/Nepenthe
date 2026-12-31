/**
 * How a creature moves, in numbers that a biologist would use. None of them needs to know what a leg is, so they work
 * for any body a visitor draws. They describe a walk and never score it.
 */
import type { BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { floorHeight } from './ground.ts';
import { costsOf, type Rates } from './pay.ts';
import { MARK, marksAt, PLACE, rest, runnerFor, stateSize, STEP, talliesOf } from './sim.ts';
import { SPEC } from './spec.ts';
import { shovesOf, type Limits, type Shoves, type World } from './world.ts';

/** How near the floor a point is down, the body lengths below which energy per distance says nothing, and the steps of a footfall diagram: its last four seconds. */
export const GAIT = { near: 0.002, least: 0.1, seen: 2000 } as const;
const { dt, tick: TICK, episode } = SPEC.world;

export interface Gait {
  /** Body lengths moved. */
  distance: number;
  /** Speed for its size, the Froude number: speed squared, over gravity times the height of the hip. */
  froude: number;
  /** Energy per distance: the muscles' work, over weight times distance. Null for a creature that hardly moved. */
  cost: number | null;
  /** Jolts to the head: the root mean square of the up and down acceleration of the point that is highest at rest, from one tick to the next, in gravities. */
  jolt: number;
  /** The share of the time in which every foot is off the floor, in which something that is not a foot is on it, and in which a foot is down, on average. */
  air: number; dragged: number; duty: number;
  /** How far the whole body leans from its shape at rest, in degrees: the root mean square over the time. */
  tilt: number;
  /** One row a foot, from hind to fore: 1 on each step in which it is down. */
  falls: Uint8Array[];
  /** How many steps the run lasted. A limit may have ended it, and then everything above is counted up to that step. */
  steps: number;
  /** What ended it, if anything did. */
  ended: 'fall' | null;
}

/** The points that touch the floor when the body stands at rest, from hind to fore. */
export const feetOf = (frame: Frame): number[] => [...frame.y.keys()].filter((p) => frame.y[p] === 0).sort((a, b) => frame.x[a]! - frame.x[b]!);

/** A muscle that was made weak or slack reaches less far. A spring that is no muscle does not reach at all. */
const strengthOf = (frame: Frame, pull: Float32Array | null, s: number): number => (frame.muscle[s]! < 0 ? 0 : pull ? pull[frame.muscle[s]!]! : 1);

/**
 * How many times its own weight a creature pushes on the ground with its two hindmost feet, standing at rest. A leg of
 * bones pushes no harder than its weakest joint can hold: the ground turns each joint by its force times how far the
 * foot stands to the side of it, and the muscles that cross the joint turn it back. A foot that hangs from muscles alone
 * pushes with as much of their pull as goes straight up.
 */
export function pushOf(frame: Frame, { limits, pull }: Pick<World, 'limits' | 'pull'>): number {
  const { springs: S, a: A, b: B, x: X, y: Y } = frame, every = [...Array(S).keys()], most = every.map((s) => frame.stiff[s]! * strengthOf(frame, pull, s) * frame.reach[s]!);
  const boned = (p: number) => every.flatMap((s) => (frame.muscle[s]! >= 0 ? [] : A[s] === p ? [B[s]!] : B[s] === p ? [A[s]!] : []));
  const push = (foot: number): number => {
    let least = Infinity; const above = boned(foot).filter((p) => Y[p]! > 0);
    for (let joint = above.length === 1 ? above[0]! : -1; joint >= 0; ) {
      // What hangs from the joint, and what it hangs from. Where that is nothing, the foot is on more than a leg.
      const below = new Set([foot]); for (const p of below) for (const q of boned(p)) if (q !== joint) below.add(q);
      const on = boned(joint).filter((p) => !below.has(p)), aside = Math.abs(X[joint]! - X[foot]!); if (!on.length) break;
      const turn = every.reduce((sum, s) => { const a = A[s]!, b = B[s]!; return below.has(a) === below.has(b) ? sum : sum + (most[s]! * Math.abs((X[joint]! - X[a]!) * (Y[b]! - Y[a]!) - (Y[joint]! - Y[a]!) * (X[b]! - X[a]!))) / frame.rest[s]!; }, 0);
      if (aside > 1e-6) least = Math.min(least, turn / aside);
      joint = on.length === 1 ? on[0]! : -1;
    }
    return least < Infinity ? least : every.reduce((sum, s) => sum + (A[s] === foot ? most[s]! * Y[B[s]!]! : B[s] === foot ? most[s]! * Y[A[s]!]! : 0) / frame.rest[s]!, 0);
  };
  return feetOf(frame).slice(0, 2).reduce((sum, foot) => sum + push(foot), 0) / (frame.points * limits.weight);
}

/** Adds a walk up, one step at a time. `add` takes one creature's state after each step, and the walk starts at rest. */
export function gauge(frame: Frame, { ground, limits, pull }: World, steps: number): { add(state: Float32Array): void; read(): Gait } {
  const { points: P, springs: S, a: A, b: B, rest: REST, stiff: STIFF, muscle: MUSCLE, mass: MASS } = frame, REACH = frame.reach.map((r, s) => r * strengthOf(frame, pull, s)), OVER = marksAt(frame) + MARK.over, feet = feetOf(frame), head = frame.y.indexOf(Math.max(...frame.y)), falls = feet.map(() => new Uint8Array(steps));
  const was = new Float32Array(stateSize(frame, 1)), row = Int8Array.from({ length: P }, (_, p) => feet.indexOf(p));
  rest(frame, was, 0);
  const middle = (of: Float32Array) => of.reduce((sum, at, p) => sum + MASS[p]! * at, 0) / P, middleX = middle(frame.x), middleY = middle(frame.y);
  const gravity = limits.weight; let ended: Gait['ended'] = null;
  let work = 0, shaken = 0, air = 0, dragged = 0, stood = 0, leaned = 0, at = 0, rose = 0;
  return {
    add(state) {
      if (was[OVER]) return;
      for (let s = 0; s < S; s++) {
        const m = MUSCLE[s]!;
        if (m < 0) continue;
        // A muscle's target moves while its spring still has the length of the step before. What it gives is added up, and what it takes back is not refunded.
        const a = A[s]! * PLACE, b = B[s]! * PLACE, dx = was[a]! - was[b]!, dy = was[a + 1]! - was[b + 1]!, before = REST[s]! + REACH[s]! * was[P * PLACE + m]!, now = REST[s]! + REACH[s]! * state[P * PLACE + m]!;
        const given = STIFF[s]! * (before - now) * (Math.sqrt(dx * dx + dy * dy) - (before + now) / 2);
        if (given > 0) work += given;
      }
      let foot = false, other = false, x = 0, y = 0, along = 0, across = 0;
      for (let p = 0, o = 0; p < P; p++, o += PLACE) { x += (MASS[p]! * state[o]!) / P; y += (MASS[p]! * state[o + 1]!) / P; if (state[o + 1]! - floorHeight(ground, state[o]!) < GAIT.near) { if (row[p]! < 0) other = true; else { foot = true; falls[row[p]!]![at] = 1; stood++; } } }
      // The turn that brings the resting shape closest to this one. Twice 1 less its cosine is the square of a small angle.
      for (let p = 0, o = 0; p < P; p++, o += PLACE) { const ax = frame.x[p]! - middleX, ay = frame.y[p]! - middleY, bx = state[o]! - x, by = state[o + 1]! - y; along += MASS[p]! * (ax * bx + ay * by); across += MASS[p]! * (ax * by - ay * bx); }
      leaned += 2 * (1 - along / (Math.sqrt(along * along + across * across) || 1));
      if (!foot) air++;
      if (other) dragged++;
      if (state[OVER]) ended = 'fall';
      was.set(state.subarray(0, was.length)); at++;
      if (at % TICK === 0) { const up = state[head * PLACE + 3]!, jolt = (up - rose) / (dt * TICK); shaken += jolt * jolt * TICK; rose = up; }
    },
    read() {
      let x = 0;
      for (let p = 0; p < P; p++) x += MASS[p]! * (was[p * PLACE]! - frame.x[p]!);
      const moved = x / P, distance = moved / frame.length, speed = moved / (at * dt);
      return { distance, froude: (speed * speed) / (gravity * frame.hip), cost: distance < GAIT.least ? null : work / (P * gravity * moved), jolt: Math.sqrt(shaken / at) / gravity, air: air / at, dragged: dragged / at, duty: stood / (at * feet.length), tilt: (Math.sqrt(leaned / at) * 180) / Math.PI, falls: falls.map((f) => f.subarray(0, at)), steps: at, ended };
    },
  };
}

/** In how many of some walks a creature falls, when it is shoved in each at moments that it cannot know. */
export function fallsWhenShoved(frame: Frame, { ground, limits, pull }: World, kind: BrainKind, brain: Float32Array, walks: readonly number[]): number {
  // It does not tire here, because what is asked is whether it falls. The key is one that no lesson uses.
  const state = new Float32Array(stateSize(frame, 1)), over = marksAt(frame) + MARK.over, safe: Limits = { ...limits, energy: null, fragility: 1 };
  return walks.filter((walk) => { rest(frame, state, 0); runnerFor(frame, ground, kind, {}, { ...STEP, limits: safe, pull, shoves: shovesOf(SHOVED, walk) })(brain, state, 0, 0, episode); return state[over] === 1; }).length;
}
const SHOVED = 0x5b0e;

/** What a walk costs a body, part by part, and what each part is made of. See `pay` in spec.ts. */
export const COSTS = ['energy', 'effort', 'landing', 'scuff', 'shake', 'haste'] as const satisfies readonly (keyof Rates)[];
export type Cost = (typeof COSTS)[number];
/** Walks the same walk once for each part, and counts that one alone. Together they are what the lesson counted, but for the last bits. */
export function costParts(frame: Frame, { ground, limits, pull }: World, kind: BrainKind, brain: Float32Array): Record<Cost, number> {
  const none = Object.fromEntries(COSTS.map((c) => [c, 0]));
  return Object.fromEntries(COSTS.map((only) => {
    const { [only]: _, ...others } = none, state = new Float32Array(stateSize(frame, 1)); rest(frame, state, 0);
    runnerFor(frame, ground, kind, {}, { ...STEP, limits, pull, counts: others })(brain, state, 0, 0, episode); return [only, costsOf(frame, talliesOf(frame, state), limits)[0]!];
  })) as Record<Cost, number>;
}

/** One creature with this brain, walked once on the twin. */
export function gaitOf(frame: Frame, world: World, kind: BrainKind, brain: Float32Array, shoves: Shoves | null = null): Gait {
  const state = new Float32Array(stateSize(frame, 1)), walk = gauge(frame, world, episode), { ground, limits, pull } = world;
  rest(frame, state, 0); runnerFor(frame, ground, kind, { after: () => walk.add(state) }, { ...STEP, limits, pull, shoves })(brain, state, 0, 0, episode);
  return walk.read();
}
