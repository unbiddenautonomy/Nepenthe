/** Writes the constants of the shaders, and of the twin's fast lanes, from the same values the twin uses, so that none of them can drift apart. */
import { HURDLES } from '../core/hurdles.ts';
import { f32, LN2, LOG, ROOT2, SINE, TANH } from '../core/maths.ts';
import { UPDATE } from '../core/learners.ts';
import { PCG, SECOND, WEYL } from '../core/rng.ts';
import { MARK, STEP } from '../core/sim.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from '../core/spec.ts';
import { SHOVE } from '../core/world.ts';

export const NO_MUSCLE = 255, NO_BEST = 0xffffffff, METHOD = { es: 0, ars: 1, random: 2 } as const;
const real = (n: number) => `${f32(n)}f`, whole = (n: number) => `${n >>> 0}u`;

const reals: Record<string, number> = {
  DT: STEP.dt, BONE: STEP.bone, LONGEST: STEP.longest, SHORTEST: STEP.shortest, ANSWER: STEP.answer, SOFTENING: STEP.softening, TOP_SPEED: STEP.topSpeed, FEEL: STEP.feel,
  FLOOR_START: STEP.floorStart, CELLS_A_UNIT: STEP.cellsAUnit, LAST_CELL: STEP.lastCell,
  EYES_FAR: HURDLES.eyes.far, EYES_BACK: HURDLES.eyes.back, EYES_LOUD: HURDLES.eyes.loud, BAR_KEEPS: HURDLES.keeps, LN2, ROOT2, TANH_LIMIT: TANH.limit,
  KEEP_MEAN: UPDATE.keep1, ADD_MEAN: UPDATE.add1, KEEP_SQUARE: UPDATE.keep2, ADD_SQUARE: UPDATE.add2, TINY: UPDATE.tiny, ARS_RATE: UPDATE.arsRate, LEAST_SPREAD: UPDATE.least,
};
SINE.forEach((n, i) => { reals[`SINE_${2 * i + 1}`] = n; });
LOG.forEach((n, i) => { reals[`LOG_${2 * i + 1}`] = n; });
for (let i = 1; i < TANH.top.length; i++) { reals[`TANH_TOP_${i}`] = TANH.top[i]!; reals[`TANH_UNDER_${i}`] = TANH.under[i]!; }

const { mostPoints, mostSprings, mostOnAPoint } = SPEC.body, { cells } = SPEC.floor;
export const ROOM = {
  /** The rows of four that hold a number for each sense. */
  mirrors: Math.ceil(((INPUTS_A_POINT + 1) * mostPoints + HURDLES.senses) / 4),
  /** Each bone is in at most as many triangles as its ends have other springs, and each triangle has three bones. */
  triangles: (mostSprings * (mostOnAPoint - 1)) / 3,
} as const;
const wholes: Record<string, number> = {
  MOST_POINTS: mostPoints, MOST_SPRINGS: mostSprings, MOST_INPUTS: METRONOME + (INPUTS_A_POINT + 1) * mostPoints + HURDLES.senses, METRONOME, HIDDEN: SPEC.brain.hidden, EYES: HURDLES.senses,
  MIRRORS: ROOM.mirrors, MOST_TRIANGLES: ROOM.triangles,
  MOST_BEATS: SPEC.brain.longest, TICK: SPEC.world.tick, FLOOR_CELLS: cells, SHOVES: SHOVE.count, MARKS: MARK.all,
  PCG_MULTIPLY: PCG.multiply, PCG_ADD: PCG.add, PCG_MIX: PCG.mix, WEYL, SECOND, NO_MUSCLE, NO_BEST, METHOD_ARS: METHOD.ars, METHOD_RANDOM: METHOD.random, STARTS: SPEC.learner.starts,
  // Where the bars and what a creature sees begin among the rows of the floor.
  BAR_ROWS: cells * 1.25, EYE_ROWS: cells * 2.25,
};

export const constants = (workgroup = 64): string => [
  ...Object.entries(reals).map(([name, n]) => `const ${name} = ${real(n)};`),
  ...Object.entries({ ...wholes, WORKGROUP: workgroup }).map(([name, n]) => `const ${name} = ${whole(n)};`),
].join('\n');
/** The same in C. */
export const cConstants = (): string => [
  ...Object.entries(reals).map(([name, n]) => `#define ${name} ${Number.isInteger(f32(n)) ? `${f32(n)}.` : f32(n)}f`),
  ...Object.entries(wholes).map(([name, n]) => `#define ${name} ${n >>> 0}${n > 0x7fffffff ? 'u' : ''}`),
].join('\n');
