/**
 * Floors. A floor is 512 cells, each with a height at its left edge and a grip, and the height between two edges is
 * a straight line. A step's riser is therefore a steep ramp one cell wide. Only points touch the floor, so a spring
 * can rest across a corner.
 */
import { f32, smallTangent } from './maths.ts';
import type { Hurdles } from './hurdles.ts';
import { SPEC } from './spec.ts';

export type FloorKind = 'flat' | 'tilt' | 'steps' | 'gap' | 'ice';
export const FLOORS: readonly FloorKind[] = ['flat', 'tilt', 'steps', 'gap', 'ice'];
/** What a visitor sets. Only a tilt has degrees, and they rise to the right. */
export interface Floor { kind: FloorKind; degrees?: number }

export interface Ground {
  floor: Floor;
  height: Float32Array; grip: Float32Array;
  /** Worked out once for each cell, so that both engines use the same numbers: how far it rises, its normal, and 1 - grip. */
  rise: Float32Array; normalX: Float32Array; normalY: Float32Array; slide: Float32Array;
  /** What stands on it and what hangs over it, on a course. See hurdles.ts. */
  hurdles?: Hurdles;
}

const { cell, cells, start, pad, grip, steepest, riser, tread, gapAt, gapCells, gapDeep, iceFrom, iceTo, iceGrip } = SPEC.floor;
const cellAt = (x: number) => Math.round((x - start) / cell);

function heightAt({ kind, degrees = 0 }: Floor, i: number): number {
  if (kind === 'tilt') return i > cellAt(pad) ? smallTangent((degrees * 3.141592653589793) / 180) * (i - cellAt(pad)) * cell : 0;
  // The first riser stands just past the start pad, and each riser fills one cell.
  if (kind === 'steps') return riser * Math.max(0, Math.ceil((i - cellAt(pad)) / Math.round(tread / cell)));
  if (kind === 'gap') return i > cellAt(gapAt) && i < cellAt(gapAt) + gapCells ? -gapDeep : 0;
  return 0;
}

/** Any row of heights and grips as a floor. It is held flat past both ends. */
export function groundFrom(floor: Floor, height: Float32Array, gripOf: Float32Array): Ground {
  const rise = new Float32Array(cells), normalX = new Float32Array(cells), normalY = new Float32Array(cells);
  for (let i = 0; i < cells; i++) {
    const up = i > 0 && i < cells - 1 ? f32(height[i + 1]! - height[i]!) : 0, long = Math.sqrt(up * up + cell * cell);
    rise[i] = up; normalX[i] = up ? -up / long : 0; normalY[i] = cell / long;
  }
  return { floor, height, grip: gripOf, rise, normalX, normalY, slide: Float32Array.from(gripOf, (g) => 1 - g) };
}

export function groundOf(floor: Floor): Ground {
  if (floor.kind === 'tilt' && !(Math.abs(floor.degrees ?? 0) <= steepest)) throw new Error(`A floor tilts at most ${steepest} degrees.`);
  const icy = (i: number) => floor.kind === 'ice' && i >= cellAt(iceFrom) && i < cellAt(iceTo);
  return groundFrom(floor, Float32Array.from({ length: cells }, (_, i) => heightAt(floor, i)), Float32Array.from({ length: cells }, (_, i) => (icy(i) ? iceGrip : grip)));
}

/** What is left of a pressed point's sideways speed in each cell, where only some of the floor's grip is left. */
export const slideOf = ({ slide, grip }: Ground, left: number): Float32Array => (left === 1 ? slide : Float32Array.from(grip, (g) => 1 - g * left));

/** Every cell sliding alike. The Board does not use it: it is for tests and for the exploit gallery. */
export const allIce = (): Ground => groundFrom({ kind: 'ice' }, new Float32Array(cells), new Float32Array(cells).fill(iceGrip));

/** How high the floor is at x. */
export function floorHeight(ground: Ground, x: number): number {
  const u = (x - start) / cell, i = Math.min(cells - 1, Math.max(0, Math.floor(u)));
  return ground.height[i]! + ground.rise[i]! * (u - i);
}

/** A floor without an end: the first `long` cells after the cell `from` of a floor, again and again. Each stretch begins as high as the one before it ended. */
export const STRETCH = { from: cellAt(-pad), long: 128 } as const;
export interface Track { ground: Ground; /** How long a stretch is, and how much higher the next one lies, in the world's units. */ long: number; climb: number }
export function trackOf({ floor, height, grip: gripOf }: Ground): Track {
  const { from, long } = STRETCH, climb = f32(height[from + long]! - height[from]!), at = (i: number) => from + ((i - from + long) % long);
  return { ground: groundFrom(floor, Float32Array.from(height, (_, i) => height[at(i)]! + climb * Math.floor((i - from) / long)), Float32Array.from(height, (_, i) => gripOf[at(i)]!)), long: long * cell, climb };
}
