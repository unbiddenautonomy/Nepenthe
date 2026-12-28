/**
 * What the policy sees, as 46 numbers, and how it writes a plan. Both are told from the fingertip, and turned to face
 * whatever is nearest to it: along the spoon when that is the spoon, and toward the thali or the tumbler otherwise. So
 * the same push, and the same way round, look the same wherever on the table they happen. They say where each thing is
 * from the fingertip, how far it moved in the last tenth of a second, and how far each outline is from the thing that
 * belongs in it. Where the fingertip and the spoon are on the table is in there too, for the walls. A thing that is
 * not on the table has zeros for its numbers, and so has its outline.
 */
import { SPEC } from './spec.ts';
import { gap, shapeOf } from './shapes.ts';
import { AT, present, type World } from './world.ts';

const { reach, step: quick, first, more } = SPEC.policy.scale;
export const SEEN = SPEC.policy.seen;
/** Where these numbers sit in the network's row: after the plan that is being refined and the time. */
export const FIRST = SPEC.policy.outputs + SPEC.policy.times;
/** Which of them are the x of an x and a y along the policy's own axes, and which along the table's. */
export const PAIRS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30] as const, TABLE_PAIRS = [32, 34, 36] as const;
/** Which other ones change sign when the table is mirrored. */
export const MIRRORED = [39] as const;

const THINGS = ['thali', 'spoon', 'tumbler'] as const;
/** Which thing is nearest to the fingertip, and the way the policy's own axes lie because of it. */
export function facing(now: World): { nearest: number; way: readonly [number, number] } {
  const finger = shapeOf(now, 'finger');
  let nearest = 0, least = Infinity;
  THINGS.forEach((body, i) => { if (present(now, body)) { const far = gap(finger, shapeOf(now, body)); if (far < least) { least = far; nearest = i; } } });
  if (nearest === 1) return { nearest, way: [now[AT.spoon + 3]!, now[AT.spoon + 4]!] };
  const at = AT[THINGS[nearest]!], x = now[at + 1]! - now[AT.finger]!, y = now[at + 2]! - now[AT.finger + 1]!, d = Math.sqrt(x * x + y * y);
  return { nearest, way: d > 0 ? [x / d, y / d] : [1, 0] };
}

export function observe(before: World, now: World, into: Float32Array, at = 0): void {
  const fx = now[AT.finger]!, fy = now[AT.finger + 1]!, sx = now[AT.spoon + 1]!, sy = now[AT.spoon + 2]!, spoon = now[AT.spoon] === 1, { nearest, way: [c, s] } = facing(now), ux = now[AT.spoon + 3]!, uy = now[AT.spoon + 4]!;
  let i = at;
  const pair = (on: boolean, x: number, y: number, times: number) => { into[i++] = on ? (x * c + y * s) * times : 0; into[i++] = on ? (y * c - x * s) * times : 0; };
  /** The same way as a direction, which stays clear however short the way is. */
  const toward = (on: boolean, x: number, y: number) => pair(on, x, y, 1 / (Math.sqrt(x * x + y * y) + 0.01));
  pair(true, fx - before[AT.finger]!, fy - before[AT.finger + 1]!, quick);
  for (const thing of [AT.thali, AT.spoon, AT.tumbler]) {
    const on = now[thing] === 1;
    pair(on, now[thing + 1]! - fx, now[thing + 2]! - fy, reach);
    pair(on, now[thing + 1]! - before[thing + 1]!, now[thing + 2]! - before[thing + 2]!, quick);
  }
  const thaliX = now[AT.thaliGoal]! - now[AT.thali + 1]!, thaliY = now[AT.thaliGoal + 1]! - now[AT.thali + 2]!, spoonX = now[AT.spoonGoal]! - sx, spoonY = now[AT.spoonGoal + 1]! - sy;
  pair(true, thaliX, thaliY, reach);
  pair(spoon, spoonX, spoonY, reach);
  pair(spoon, ux, uy, 1);
  pair(spoon, now[AT.spoonGoal + 2]!, now[AT.spoonGoal + 3]!, 1);
  pair(spoon, ux - before[AT.spoon + 3]!, uy - before[AT.spoon + 4]!, quick / 10);
  toward(true, now[AT.thali + 1]! - fx, now[AT.thali + 2]! - fy);
  toward(true, thaliX, thaliY);
  toward(spoon, spoonX, spoonY);
  toward(now[AT.tumbler] === 1, now[AT.tumbler + 1]! - fx, now[AT.tumbler + 2]! - fy);
  // As the table lies: the way it faces, and how far the fingertip and the spoon are from the middle.
  for (const [on, x, y] of [[true, c, s], [true, 2 * fx - 1, 2 * fy - 1], [spoon, 2 * sx - 1, 2 * sy - 1]] as const) { into[i++] = on ? x : 0; into[i++] = on ? y : 0; }
  // The fingertip beside the spoon once more, magnified close up: a hundredth further out turns it another way.
  const close = (v: number) => { const a = v < 0 ? -v : v; return (2 * v) / (a + 0.05); }, rx = fx - sx, ry = fy - sy;
  into[i++] = spoon ? close(rx * ux + ry * uy) : 0; into[i++] = spoon ? close(ry * ux - rx * uy) : 0;
  for (const thing of [AT.thali, AT.spoon, AT.tumbler]) into[i++] = now[thing]!;
  for (const n of [0, 1, 2]) into[i++] = n === nearest ? 1 : 0;
}

/** How far ahead a move usually is, by how late in the plan it comes. The network writes every move in units of this, so all sixteen are about as large. */
export const SPREAD = Float32Array.from({ length: SPEC.policy.plans }, (_, k) => first + more * k);
/** A plan's targets as the network writes them: from the fingertip, along the policy's own axes. */
export function toNet(now: World, moves: ArrayLike<number>, into: Float32Array, at = 0): void {
  const [c, s] = facing(now).way, fx = now[AT.finger]!, fy = now[AT.finger + 1]!;
  for (let k = 0; k < SPEC.policy.plans; k++) { const x = moves[2 * k]! - fx, y = moves[2 * k + 1]! - fy, far = SPREAD[k]!; into[at + 2 * k] = (x * c + y * s) / far; into[at + 2 * k + 1] = (y * c - x * s) / far; }
}
/** And back, as places on the table. */
export function fromNet(now: World, written: Float32Array, into: Float32Array, at = 0): void {
  const [c, s] = facing(now).way, fx = now[AT.finger]!, fy = now[AT.finger + 1]!;
  for (let k = 0; k < SPEC.policy.plans; k++) { const x = written[2 * k]! * SPREAD[k]!, y = written[2 * k + 1]! * SPREAD[k]!; into[at + 2 * k] = fx + (x * c - y * s); into[at + 2 * k + 1] = fy + (x * s + y * c); }
}
