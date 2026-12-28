/**
 * The runs that decide which creatures may be made to eat, and that the Board shows: each house creature at its own
 * weight, in a whole lesson with food. Every champion is examined once with its senses, and once with a blindfold.
 * Then what it pays for the way to its food is measured, ahead and back.
 */
import { MAIN } from '../core/engine.ts';
import { passes, type Exam } from '../core/exam.ts';
import { FOOD } from '../core/food.ts';
import { timesOf, WAY, type Price } from '../core/way.ts';
import { house, likeAnAnimal } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import { SEEDS, type Group } from './plan.ts';

/** A creature gets the switch only if this many of its twenty swarms find their food. */
export const EATERS = { enough: 16 } as const;
export const foodGroup = (body: string): string => `${body}_${likeAnAnimal(body).weight}_food`;
export const FOOD_GROUPS: readonly Group[] = house.map((body) => ({ id: foodGroup(body.id), body, method: MAIN, brain: 'network', n: LESSON.n, generations: FOOD.lesson.generations, untilPassed: false, floors: false, limits: likeAnAnimal(body.id), eats: true }));
/** The Board's seeds. The goal, the food and the length of the lesson were chosen on others. */
export const FOOD_SEEDS = SEEDS;

/** The shares of the food ahead and of the food behind that a champion took in its exam. */
export type Ate = [ahead: number, behind: number];
/** What one run left behind. Each is a line of `board/food/<group>.jsonl`. */
export interface FoodRecord {
  v: number; spec: string; group: string; seed: number;
  /** The champion's exam after each generation. */
  ahead: number[]; behind: number[];
  /** The first generation whose champion finds its food. */
  reached: number | null;
  /** On how many starts the last champion was up at the end. Then what it took with a blindfold on, and with its brain in 8 bits. */
  upright: number; blind: Ate; eight: Ate;
  /** What a body length toward the food ahead cost it, and one toward the food behind. */
  price: Price;
  /** As on the Board: a fingerprint of the numbers above and of the last brain's bits, then where it was made and how long it took. */
  hash: string; node: string; on: string; seconds: number;
}
/** What the exam says of two such shares. */
export const finds = ([ahead, behind]: Ate): boolean => passes({ upright: 0, lengths: 0, ate: { ahead, behind } });
export const ateIn = ({ ate }: Exam): Ate => [ate!.ahead, ate!.behind];
export const endOf = ({ ahead, behind }: Pick<FoodRecord, 'ahead' | 'behind'>): Ate => [ahead.at(-1)!, behind.at(-1)!];

/** Whether a champion pays little enough for the way back. */
export const paysFair = (price: Price): boolean => (timesOf(price) ?? Infinity) <= WAY.fair;

/** How many of a creature's swarms learned something, and whether that is enough for it to be asked. `zoo/eaters.json` keeps who may be made to eat. */
export interface Eater { good: number; of: number; suits: boolean }
export function settleEater(records: readonly FoodRecord[], body: string): Eater {
  const good = records.filter((r) => r.group === foodGroup(body) && finds(endOf(r))).length;
  return { good, of: FOOD_SEEDS.length, suits: good >= EATERS.enough };
}
