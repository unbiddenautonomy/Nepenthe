/**
 * Floors. A floor is 256 cells, each with a height at its left edge and a grip, and the height between two edges is
 * a straight line. A step's riser is therefore a steep ramp one cell wide. Only points touch the floor, so a spring
 * can rest across a corner.
 */
import { f32, smallTangent } from './maths.ts';
import { SPEC } from './spec.ts';

export type FloorKind = 'flat' | 'tilt' | 'steps' | 'gap' | 'ice';
export const FLOORS: readonly FloorKind[] = ['flat', 'tilt', 'steps', 'gap', 'ice'];
export const STEEPEST = 10;
/** What a visitor sets. Only a tilt has degrees, and they rise to the right. */
export interface Floor { kind: FloorKind; degrees?: number }

export interface Ground {
  floor: Floor;
  height: Float32Array; grip: Float32Array;
  /** Worked out once for each cell, so that both engines use the same numbers: how far it rises, its normal, and 1 - grip. */
  rise: Float32Array; normalX: Float32Array; normalY: Float32Array; slide: Float32Array;
}

const { cell, cells, start, pad, grip, iceGrip } = SPEC.floor;
/** Steps, the gap and the ice patch, in units. */
const SHAPES = { riser: 0.02, tread: 0.3, gapAt: 0.6, gapCells: 3, gapDeep: 0.5, iceFrom: 0.6, iceTo: 1.1 } as const;
const cellAt = (x: number) => Math.round((x - start) / cell);

function heightAt({ kind, degrees = 0 }: Floor, i: number): number {
  if (kind === 'tilt') return i > cellAt(pad) ? smallTangent((degrees * 3.141592653589793) / 180) * (i - cellAt(pad)) * cell : 0;
  // The first riser stands just past the start pad, and each riser fills one cell.
  if (kind === 'steps') return SHAPES.riser * Math.max(0, Math.ceil((i - cellAt(pad)) / Math.round(SHAPES.tread / cell)));
  if (kind === 'gap') return i > cellAt(SHAPES.gapAt) && i < cellAt(SHAPES.gapAt) + SHAPES.gapCells ? -SHAPES.gapDeep : 0;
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
  if (floor.kind === 'tilt' && !(Math.abs(floor.degrees ?? 0) <= STEEPEST)) throw new Error(`A floor tilts at most ${STEEPEST} degrees.`);
  const icy = (i: number) => floor.kind === 'ice' && i >= cellAt(SHAPES.iceFrom) && i < cellAt(SHAPES.iceTo);
  return groundFrom(floor, Float32Array.from({ length: cells }, (_, i) => heightAt(floor, i)), Float32Array.from({ length: cells }, (_, i) => (icy(i) ? iceGrip : grip)));
}

/** Every cell sliding alike. The Board does not use it: it is for tests and for the exploit gallery. */
export const allIce = (): Ground => groundFrom({ kind: 'ice' }, new Float32Array(cells), new Float32Array(cells).fill(iceGrip));

/** How high the floor is at x. */
export function floorHeight(ground: Ground, x: number): number {
  const u = (x - start) / cell, i = Math.min(cells - 1, Math.max(0, Math.floor(u)));
  return ground.height[i]! + ground.rise[i]! * (u - i);
}
