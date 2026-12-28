/** Writes the constants of the shaders, and of the twin's fast lanes, from the same values the twin uses, so that none of them can drift apart. */
import { BEAT } from '../core/brain.ts';
import { FOOD, PRICE } from '../core/food.ts';
import { HURDLES } from '../core/hurdles.ts';
import { f32, LN2, LOG, ROOT2, SINE, TANH } from '../core/maths.ts';
import { UPDATE } from '../core/learners.ts';
import { PCG, SECOND, WEYL } from '../core/rng.ts';
import { MEAL, STEP } from '../core/sim.ts';
import { INPUTS_A_POINT, METRONOME, SPEC } from '../core/spec.ts';
import { SHOVE } from '../core/world.ts';

export const NO_MUSCLE = 255, NO_BEST = 0xffffffff, METHOD = { es: 0, ars: 1, random: 2 } as const;
const real = (n: number) => `${f32(n)}f`, whole = (n: number) => `${n >>> 0}u`;

const reals: Record<string, number> = {
  DT: STEP.dt, DRAG: STEP.drag, FALL: STEP.fall, PUSH: STEP.push, ANSWER: STEP.answer, SOFTENING: STEP.softening, TOP_SPEED: STEP.topSpeed, FEEL: STEP.feel,
  FLOOR_START: STEP.floorStart, CELLS_A_UNIT: STEP.cellsAUnit, LAST_CELL: STEP.lastCell,
  LN2, ROOT2, TANH_LIMIT: TANH.limit,
  KEEP_MEAN: UPDATE.keep1, ADD_MEAN: UPDATE.add1, KEEP_SQUARE: UPDATE.keep2, ADD_SQUARE: UPDATE.add2, TINY: UPDATE.tiny, ARS_RATE: UPDATE.arsRate, LEAST_SPREAD: UPDATE.least,
};
SINE.forEach((n, i) => { reals[`SINE_${2 * i + 1}`] = n; });
LOG.forEach((n, i) => { reals[`LOG_${2 * i + 1}`] = n; });
for (let i = 1; i < TANH.top.length; i++) { reals[`TANH_TOP_${i}`] = TANH.top[i]!; reals[`TANH_UNDER_${i}`] = TANH.under[i]!; }

const wholes: Record<string, number> = {
  MOST_POINTS: SPEC.body.mostPoints, MOST_SPRINGS: SPEC.body.mostSprings, MOST_INPUTS: METRONOME + INPUTS_A_POINT * SPEC.body.mostPoints + FOOD.senses + HURDLES.senses, METRONOME, HIDDEN: SPEC.brain.hidden,
  BEAT, TICK: SPEC.world.tick, FLOOR_CELLS: SPEC.floor.cells,
  PCG_MULTIPLY: PCG.multiply, PCG_ADD: PCG.add, PCG_MIX: PCG.mix, WEYL, SECOND, NO_MUSCLE, NO_BEST, METHOD_ARS: METHOD.ars, METHOD_RANDOM: METHOD.random,
};

export const constants = (workgroup = 64): string => [
  ...Object.entries(reals).map(([name, n]) => `const ${name} = ${real(n)};`),
  ...Object.entries({ ...wholes, WORKGROUP: workgroup }).map(([name, n]) => `const ${name} = ${whole(n)};`),
].join('\n');
/** What only creatures with limits need, and among them those that eat, and those on a course. */
const limits: Record<string, number> = { STIFFNESS: STEP.stiffness, FOOD_NEAREST: FOOD.nearest, FOOD_WITHIN: FOOD.within, FOOD_REACH: PRICE.reach, FOOD_STAYS: FOOD.stays, EYES_FAR: HURDLES.eyes.far, EYES_BACK: HURDLES.eyes.back, EYES_LOUD: HURDLES.eyes.loud, BAR_KEEPS: HURDLES.keeps };
/** The same in C. */
export const cConstants = (): string => [
  ...Object.entries({ ...reals, ...limits }).map(([name, n]) => `#define ${name} ${Number.isInteger(f32(n)) ? `${f32(n)}.` : f32(n)}f`),
  ...Object.entries({ ...wholes, SHOVES: SHOVE.count, FOOD_SENSES: FOOD.senses, EYES: HURDLES.senses, MEAL_ALL: MEAL.all }).map(([name, n]) => `#define ${name} ${n >>> 0}${n > 0x7fffffff ? 'u' : ''}`),
].join('\n');
/** What only the program with limits needs. It stands in front of that one alone, so that the other's text does not move. */
export const limitedConstants = (): string => `${Object.entries({ ...limits, HUNGER: PRICE.tick, PIECE: PRICE.piece }).map(([name, n]) => `const ${name} = ${real(n)};\n`).join('')}const SHOVES = ${whole(SHOVE.count)};\nconst BAR_ROWS = ${whole(SPEC.floor.cells * 1.25)};\nconst EYE_ROWS = ${whole(SPEC.floor.cells * 2.25)};\n`;
