/** This month's boosted trees, run in the tab. For temperature they vote on the gap between the two models' average and the
 *  thermometer, in degrees. For rain they vote on the log of the odds that it rains. */
import { yearDay } from './days.ts';

/** `[input, limit in thousandths, left, right, gap, ends in millionths, how many learned from at each fork, and at each end]`.
 *  An end is written as -1, -2 and so on. */
export type Tree = [number[], number[], number[], number[], number[], number[], number[], number[]];
export interface Forest { inputs: string[]; trees: Tree[] }
export interface Trees { v: 1; month: string; temperature: Forest; rain: Forest }

const LEFT = 1, AS_ZERO = 2;

/** Where a fork sends a forecast: to another fork, or to an end. */
export function next([input, limit, left, right, gap]: Tree, fork: number, told: readonly number[]): number {
  const x = told[input[fork]!]!, missing = Number.isNaN(x);
  const goesLeft = missing && gap[fork] !== AS_ZERO ? gap[fork] === LEFT : Math.round((missing ? 0 : x) * 1000) <= limit[fork]!;
  return (goesLeft ? left : right)[fork]!;
}

/** What one tree says, and the forks that the forecast passed on the way. */
export function climb(tree: Tree, told: readonly number[]): { vote: number; forks: number[] } {
  const forks: number[] = [];
  let at = tree[0].length ? 0 : -1;
  while (at >= 0) { forks.push(at); at = next(tree, at, told); }
  return { vote: tree[5][-at - 1]! / 1e6, forks };
}

export const vote = (forest: Forest, told: readonly number[]): number => forest.trees.reduce((sum, tree) => sum + climb(tree, told).vote, 0);

/** What the trees are told of one forecast, in the order of `inputs`. */
export function told(o: { physics: number; ai: number; recent: readonly [number, number, number, number]; same: number; lead: number; day: number; place: number; evening: boolean }): number[] {
  const angle = (yearDay(o.day) * 2 * Math.PI) / 365.25;
  return [o.physics, o.ai, o.physics - o.ai, ...o.recent, o.same, o.lead, Math.sin(angle), Math.cos(angle), o.place, Number(o.evening)];
}

/** Our correction: the middle of the two models, moved by the trees. */
export const ours = (trees: Trees, inputs: readonly number[]): number => (inputs[0]! + inputs[1]!) / 2 + vote(trees.temperature, inputs);

/** The chance of rain, by the trees. */
export const wet = (trees: Trees, inputs: readonly number[]): number => 1 / (1 + Math.exp(-vote(trees.rain, inputs)));
