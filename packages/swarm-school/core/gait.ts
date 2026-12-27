/**
 * How a creature moves, in numbers that a biologist would use. None of them needs to know what a leg is, so they work
 * for any body a visitor draws. They describe a walk and never score it.
 */
import type { BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { floorHeight, type Ground } from './ground.ts';
import { PLACE, rest, runnerFor, stateSize } from './sim.ts';
import { SPEC } from './spec.ts';

/** How near the floor a point is down, and the body lengths below which energy per distance says nothing. */
export const GAIT = { near: 0.002, least: 0.1 } as const;
const { dt, gravity, stiffness, episode } = SPEC.world;

export interface Gait {
  /** Body lengths moved. */
  distance: number;
  /** Speed for its size, the Froude number: speed squared, over gravity times the height of the centre at rest. */
  froude: number;
  /** Energy per distance: the muscles' work, over weight times distance. Null for a creature that hardly moved. */
  cost: number | null;
  /** Jolts to the head: the root mean square of the up and down acceleration of the point that is highest at rest, in gravities. */
  jolt: number;
  /** The share of the time in which every foot is off the floor, and in which something that is not a foot is on it. */
  air: number; dragged: number;
  /** One row a foot, from hind to fore: 1 on each step in which it is down. */
  falls: Uint8Array[];
}

/** The points that touch the floor when the body stands at rest, from hind to fore. */
export const feetOf = (frame: Frame): number[] => [...frame.y.keys()].filter((p) => frame.y[p] === 0).sort((a, b) => frame.x[a]! - frame.x[b]!);

/** How many times its own weight a creature pushes on the ground with its two hindmost feet, standing at rest. */
export function pushOf(frame: Frame): number {
  const hind = feetOf(frame).slice(0, 2), up = (foot: number, s: number) => (frame.a[s] === foot ? frame.y[frame.b[s]!]! : frame.b[s] === foot ? frame.y[frame.a[s]!]! : 0);
  let force = 0;
  for (const foot of hind) for (let s = 0; s < frame.springs; s++) force += (stiffness * frame.reach[s]! * up(foot, s)) / frame.rest[s]!;
  return force / (frame.points * gravity);
}

/** Adds a walk up, one step at a time. `add` takes one creature's state after each step, and the walk starts at rest. */
export function gauge(frame: Frame, ground: Ground, steps: number): { add(state: Float32Array): void; read(): Gait } {
  const { points: P, springs: S, a: A, b: B, rest: REST, reach: REACH, muscle: MUSCLE } = frame, feet = feetOf(frame), head = frame.y.indexOf(Math.max(...frame.y)), falls = feet.map(() => new Uint8Array(steps));
  const was = new Float32Array(stateSize(frame, 1)), row = Int8Array.from({ length: P }, (_, p) => feet.indexOf(p));
  rest(frame, was, 0);
  let work = 0, shaken = 0, air = 0, dragged = 0, at = 0;
  return {
    add(state) {
      for (let s = 0; s < S; s++) {
        const m = MUSCLE[s]!;
        if (m < 0) continue;
        // A muscle's target moves while its spring still has the length of the step before. What it gives is added up, and what it takes back is not refunded.
        const a = A[s]! * PLACE, b = B[s]! * PLACE, dx = was[a]! - was[b]!, dy = was[a + 1]! - was[b + 1]!, before = REST[s]! + REACH[s]! * was[P * PLACE + m]!, now = REST[s]! + REACH[s]! * state[P * PLACE + m]!;
        const given = stiffness * (before - now) * (Math.sqrt(dx * dx + dy * dy) - (before + now) / 2);
        if (given > 0) work += given;
      }
      let foot = false, other = false;
      for (let p = 0, o = 0; p < P; p++, o += PLACE) if (state[o + 1]! - floorHeight(ground, state[o]!) < GAIT.near) { if (row[p]! < 0) other = true; else { foot = true; falls[row[p]!]![at] = 1; } }
      if (!foot) air++;
      if (other) dragged++;
      const jolt = (state[head * PLACE + 3]! - was[head * PLACE + 3]!) / dt;
      shaken += jolt * jolt; was.set(state.subarray(0, was.length)); at++;
    },
    read() {
      let x = 0, high = 0;
      for (let p = 0; p < P; p++) { x += was[p * PLACE]! - frame.x[p]!; high += frame.y[p]!; }
      const moved = x / P, distance = moved / frame.length, speed = moved / (at * dt);
      return { distance, froude: (speed * speed * P) / (gravity * high), cost: distance < GAIT.least ? null : work / (P * gravity * moved), jolt: Math.sqrt(shaken / at) / gravity, air: air / at, dragged: dragged / at, falls: falls.map((f) => f.subarray(0, at)) };
    },
  };
}

/** One creature with this brain, walked once on the twin. */
export function gaitOf(frame: Frame, ground: Ground, kind: BrainKind, brain: Float32Array, steps: number = episode): Gait {
  const state = new Float32Array(stateSize(frame, 1)), walk = gauge(frame, ground, steps);
  rest(frame, state, 0); runnerFor(frame, ground, kind, { after: () => walk.add(state) })(brain, state, 0, 0, steps);
  return walk.read();
}
