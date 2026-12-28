/**
 * Hurdles to climb over and bars to duck under, for a creature of any shape. It walks first. Then they come in an order
 * nobody knows, and each kind grows harder only while the creature gets past it. Like the food, none of this is part of
 * the spec: a creature without a course is worked out as it always was, to the bit.
 */
import { weightsIn, type BrainKind } from './brain.ts';
import type { Frame } from './body.ts';
import { groundFrom, type Ground } from './ground.ts';
import { f32 } from './maths.ts';
import { pairKey, stream } from './rng.ts';
import { SPEC, specText } from './spec.ts';

const { cell, cells, start, grip } = SPEC.floor;
export const HURDLES = {
  /** How near the next thing is, then how high a hurdle it is, then how low a bar. */
  senses: 3,
  /** The generations that only walk, all generations of a lesson, and the steps to a run in each of them. */
  lesson: { walks: 60, generations: 260, steps: 1500 },
  /** How far the first thing stands from the start, and each next one from the last, with any distance alike in between, in body lengths. */
  nearest: 2.5, within: 1.5,
  /** The cells of a hurdle's top, which has a ramp of one cell on each side. How wide a bar is, in body lengths, and the least cells of that. */
  top: 3, wide: 0.5, least: 4,
  /** The share of its sideways speed that a point keeps where it is pressed against the underside of a bar. */
  keeps: 0.5,
  /** The first hurdle and the first bar, in the creature's own heights. */
  begins: { up: 0.05, under: 1.4 },
  /** Every so many generations the champion tries a few courses that nobody practised. Where it gets past enough things of a kind they grow harder by one step, and where it gets past few, easier by another. */
  ladder: { every: 5, harder: 0.04, easier: 0.02, enough: 0.75, few: 0.35 },
  /** How far a creature sees, and how far behind its middle a thing's back edge is when it looks at the next one, in body lengths. Then how loud the three senses are, and the height under which a bar counts as low, in the creature's own heights. */
  eyes: { far: 3, back: 0.5, loud: 3, high: 1.5 },
  /** A thing is reached when the creature's middle is this close to its front edge, and passed when it is this far beyond its back edge, in body lengths. One that was reached in the last steps of a run does not count, unless it was passed or the creature fell there. */
  tried: { near: 0.8, past: 0.4, late: 400 },
  /** What a champion walks to be judged: this many courses at each height, from this many starts each. The heights are so far apart, up to the last one. */
  exam: { courses: 2, starts: 16, apart: 0.1, highest: 1.5, lowest: 0.3 },
  /** It is good at this if it gets over hurdles as high as this on average, and under bars as low as that, in its own heights. */
  good: { up: 0.15, under: 0.8 },
} as const;

/** Everything that decides how a creature lives on a course. Records of such lessons carry a fingerprint of it. */
export const hurdlesText = (): string => specText() + JSON.stringify(HURDLES);

/** How high the hurdles are and how high the undersides of the bars, in the creature's own heights. */
export interface Level { up: number; under: number }
export type Kind = 'hurdle' | 'bar';
/** One thing on the way: where it begins and ends, in the world's units. */
export interface Thing { kind: Kind; front: number; back: number }

/** What a course adds to its floor. Each row has one number for each of the floor's cells. */
export interface Hurdles {
  things: readonly Thing[];
  /** What hangs overhead, worked out like the floor. Where nothing does, it is out of reach. */
  over: Float32Array; overRise: Float32Array; overX: Float32Array; overY: Float32Array;
  /** 1 where any point may touch, because it is on a hurdle or under a bar. */
  loose: Uint8Array;
  /** For a creature that looks from this cell: where the next thing begins, and how loud a hurdle or a bar that is. */
  front: Float32Array; up: Float32Array; low: Float32Array;
}
const NOTHING = 99, NEVER = 1e9;

/** The key of a course. No pair of a swarm has this one, and neither do the shoves or the food. */
export const courseKey = (seed: number, generation: number): number => pairKey(seed, generation, 0xfffffffc);

/**
 * The course of one run. Everybody in a generation gets the same, so that a replay is exact. `only` asks for one kind of
 * thing. `gone` leaves so many cells of it behind, for a creature that walks on for good, and `things` still holds what
 * stands there, so that it can be drawn.
 */
export function layOut({ length, startX, y }: Pick<Frame, 'length' | 'startX' | 'y'>, key: number, { up, under }: Level, only: Kind | null = null, gone = 0): Ground {
  const height = new Float32Array(cells), over = new Float32Array(cells).fill(NOTHING), loose = new Uint8Array(cells), things: (Thing & { ends: number })[] = [], next = stream(key), tall = Math.max(...y), wide = Math.max(HURDLES.least, Math.round((HURDLES.wide * length) / cell));
  const put = (row: Float32Array | Uint8Array, from: number, to: number, value: number) => { for (let c = Math.max(0, from); c <= Math.min(cells - 1, to); c++) row[c] = value; }, apart = () => (HURDLES.nearest + next() * HURDLES.within) * length;
  for (let x = startX + apart(); ;) {
    const coin = next(), kind = only ?? (coin < 0.5 ? 'bar' : 'hurdle'), c = Math.round((x - start) / cell) - gone, long = kind === 'bar' ? wide : HURDLES.top;
    if (c + long + 2 >= cells) break;
    if (c + long >= -cells) {
      if (kind === 'bar') put(over, c, c + long, under * tall); else put(height, c, c + long, up * tall);
      put(loose, c - 1, c + long, 1); things.push({ kind, front: f32(start + c * cell), back: f32(start + (c + long) * cell), ends: c + long });
    }
    x += long * cell + apart();
  }
  const { loud, high } = HURDLES.eyes, rise = new Float32Array(cells), overX = new Float32Array(cells), overY = new Float32Array(cells), front = new Float32Array(cells).fill(NEVER), ups = new Float32Array(cells), low = new Float32Array(cells);
  for (let c = 0; c < cells; c++) {
    const by = c < cells - 1 ? f32(over[c + 1]! - over[c]!) : 0, long = Math.sqrt(by * by + cell * cell), thing = things.find(({ ends }) => ends > c); rise[c] = by; overX[c] = by ? -by / long : 0; overY[c] = cell / long;
    if (thing) { front[c] = thing.front; if (thing.kind === 'bar') low[c] = loud * 2 * Math.max(0, high - under); else ups[c] = loud * 2 * up; }
  }
  return { ...groundFrom({ kind: 'flat' }, height, new Float32Array(cells).fill(grip)), hurdles: { things: things.map(({ kind, front, back }) => ({ kind, front, back })), over, overRise: rise, overX, overY, loose, front, up: ups, low } };
}

/** How many things of a kind a champion came to, and how many of those it got past. */
export interface Tries { hurdle: [came: number, past: number]; bar: [came: number, past: number] }
/** Whether something is due once this generation has moved the middle brain: the course begins, or the champion tries it. */
export const isDue = (generation: number): boolean => generation >= HURDLES.lesson.walks && (generation - HURDLES.lesson.walks) % HURDLES.ladder.every === 0;
const rounded = (n: number) => Math.round(1000 * n) / 1000;
/** The level after a trial of this one. */
export function nextLevel({ up, under }: Level, { hurdle, bar }: Tries): Level {
  const { harder, easier, enough, few } = HURDLES.ladder, { begins } = HURDLES, by = ([came, past]: readonly [number, number]) => (!came ? 0 : past >= enough * came ? harder : past < few * came ? -easier : 0);
  return { up: Math.max(begins.up, rounded(up + by(hurdle))), under: Math.min(begins.under, rounded(under - by(bar))) };
}
/** The brain with its eyes shut: the weights of the three senses at zero. That is how a course begins, so that a walk learned without it does not change until the swarm learns to use them. */
export function eyesShut(brain: Float32Array, kind: BrainKind, frame: Pick<Frame, 'inputs' | 'muscles'>): Float32Array {
  const rows = kind === 'one-layer' ? frame.muscles : SPEC.brain.hidden, shut = brain.slice(); if (weightsIn(kind, frame) > brain.length) throw new Error('That brain is too short.');
  for (let r = 1; r <= rows; r++) shut.fill(0, r * frame.inputs - HURDLES.senses, r * frame.inputs);
  return shut;
}
