/**
 * Simple random search, after Mania, Guy and Recht (2018), and its two rivals: the evolution strategy of Salimans and
 * others (2017), and blind guessing. A method decides three things: how the swarm's brains are made, how scores become
 * one weight for each pair of creatures, and how the middle brain moves. The first and the last also run on the GPU, so
 * they are written here in 32 bits, in the order the shaders use.
 */
import type { Method } from './engine.ts';
import { f32 } from './maths.ts';
import { noiseAt, pairKey } from './rng.ts';
import { SPEC } from './spec.ts';
import { HOME, type Limits } from './world.ts';

const { es, ars, random, senses: SENSES, starts: STARTS } = SPEC.learner;
export const spreadOf = (method: Method, { noise }: Pick<Limits, 'noise'> = HOME): number => noise * { es: es.spread, ars: ars.spread, random: random.spread }[method];

/**
 * Creature 2p is the middle brain plus the pair's noise, and creature 2p + 1 is the middle brain minus it. Only the
 * first `weights` numbers get any, and the scale of the senses behind them is everybody's. Pair 0 has no noise, so
 * creatures 0 and 1 are the champion itself. Blind guessing leaves the middle brain out. `at` is where in `brains` the
 * pair goes, if that is not its own place.
 */
export function perturbPair(method: Method, middle: Float32Array, weights: number, brains: Float32Array, seed: number, generation: number, pair: number, at = pair, limits?: Limits): void {
  const size = middle.length, plus = 2 * at * size, minus = plus + size, spread = f32(spreadOf(method, limits)), fresh = method === 'random';
  brains.set(middle, plus); brains.set(middle, minus);
  if (pair === 0) return;
  const key = pairKey(seed, generation, pair);
  for (let j = 0; j < weights; j++) {
    const nudge = f32(spread * noiseAt(key, j)), from = fresh ? 0 : middle[j]!;
    brains[plus + j] = from + nudge; brains[minus + j] = from - nudge;
  }
}

/** The brain of one creature of a generation, made again from the middle brain. */
export function brainOf(method: Method, middle: Float32Array, weights: number, seed: number, generation: number, creature: number, limits?: Limits): Float32Array {
  const pair = new Float32Array(2 * middle.length);
  perturbPair(method, middle, weights, pair, seed, generation, creature >> 1, 0, limits);
  return pair.slice((creature % 2) * middle.length, (creature % 2 + 1) * middle.length);
}

/** The best score that blind guessing has seen. The other methods do not use it. */
export interface Memory { best: number }
export const noMemory = (): Memory => ({ best: -Infinity });

/** The creatures from lowest score to highest. Equal scores go by creature number, so a run repeats exactly. */
const inOrder = (scores: Float32Array): Uint32Array => Uint32Array.from(scores, (_, i) => i).sort((a, b) => scores[a]! - scores[b]! || a - b);

/** Turns scores into one weight for each pair. Simple random search takes a step so many times as large as in spec.ts, and the other two have no such dial. */
export function weighPairs(method: Method, scores: Float32Array, memory: Memory, step = 1): Float32Array {
  const n = scores.length, pairs = n / 2, weights = new Float32Array(pairs);
  if (method === 'es') {
    // Ranks from -1/2 to 1/2 in place of scores, so that one lucky creature cannot pull the whole step its way.
    const rank = new Float32Array(n);
    inOrder(scores).forEach((creature, place) => { rank[creature] = place / (n - 1) - 0.5; });
    for (let p = 0; p < pairs; p++) weights[p] = rank[2 * p]! - rank[2 * p + 1]!;
  } else if (method === 'ars') {
    // Each pair by how far its two halves differ, against the spread of all the scores from the same start. Pair 0 has no direction to give, so it is left out.
    const spreadFrom = (first: number, step: number) => {
      let sum = 0, square = 0, count = 0;
      for (let p = first; p < pairs; p += step) { const a = scores[2 * p]!, b = scores[2 * p + 1]!; sum += a + b; square += a * a + b * b; count += 2; }
      return count ? Math.sqrt(Math.max(0, square / count - (sum / count) * (sum / count))) : 0;
    };
    // Where nearly all fall from a start, or none do, the little that is left between them says little. It is not blown up beyond this.
    const all = spreadFrom(1, 1), each = Array.from({ length: STARTS }, (_, k) => Math.max(ars.least * all, spreadFrom(k || STARTS, STARTS)));
    if (all > 0) for (let p = 1; p < pairs; p++) weights[p] = (step * (scores[2 * p]! - scores[2 * p + 1]!)) / ((pairs - 1) * each[p % STARTS]!);
  } else {
    // Blind guessing keeps the best brain so far: 1 names a pair's plus creature and -1 its minus creature.
    let top = 0;
    for (let i = 1; i < n; i++) if (scores[i]! > scores[top]!) top = i;
    if (memory.best === -Infinity) memory.best = scores[0]!;
    if (scores[top]! > memory.best) { memory.best = scores[top]!; weights[top >> 1] = top % 2 ? -1 : 1; }
  }
  return weights;
}

/** What Adam remembers between steps, and how many steps it has taken. */
export interface Adam { mean: Float32Array; square: Float32Array; fade1: number; fade2: number }
export const freshAdam = (size: number): Adam => ({ mean: new Float32Array(size), square: new Float32Array(size), fade1: 1, fade2: 1 });
/** The two corrections for Adam's cold start, for the step about to be taken. */
export function warmUp(adam: Pick<Adam, 'fade1' | 'fade2'>): [number, number] {
  adam.fade1 *= es.beta1; adam.fade2 *= es.beta2;
  return [f32(1 / (1 - adam.fade1)), f32(1 / (1 - adam.fade2))];
}

/** The numbers an update uses, for either engine. */
export const UPDATE = {
  /** Turns a creature's distance from the middle brain back into the noise that made it. */
  unspread: (method: Method, limits?: Limits) => f32(1 / spreadOf(method, limits)),
  esScale: (n: number, limits?: Limits) => f32(1 / (n * spreadOf('es', limits))),
  esRate: (n: number) => f32(es.rate * Math.min(1, Math.sqrt(n / es.fullStep))),
  keep1: f32(es.beta1), add1: f32(1 - es.beta1), keep2: f32(es.beta2), add2: f32(1 - es.beta2), tiny: f32(es.tiny), arsRate: f32(ars.rate),
  /** How much the newest walk counts for in the scale of the senses. The first generation's counts for all of it. */
  newest: (generation: number) => f32(Math.max(1 / generation, SENSES.newest)), least: f32(SENSES.least),
} as const;

/**
 * Every pair's noise times its weight, added up. The noise is read back out of the brains and not made again, so an
 * update can never disagree with what was perturbed.
 */
export function pairSum(method: Method, middle: Float32Array, brains: Float32Array, weights: Float32Array, limits?: Limits): Float32Array {
  const size = middle.length, sum = new Float32Array(size), unspread = UPDATE.unspread(method, limits);
  for (let p = 0; p < weights.length; p++) for (let j = 0, at = 2 * p * size, w = weights[p]!; j < size; j++) sum[j] = sum[j]! + f32(w * f32(f32(brains[at + j]! - middle[j]!) * unspread));
  return sum;
}

/** Moves the first `moved` numbers of the middle brain, in place. The scale of the senses behind them is for `rescale`. */
export function moveMiddle(method: Method, middle: Float32Array, moved: number, brains: Float32Array, weights: Float32Array, adam: Adam, limits?: Limits): void {
  const size = middle.length;
  if (method === 'random') {
    const pair = weights.findIndex((w) => w !== 0);
    if (pair >= 0) middle.set(brains.subarray((2 * pair + (weights[pair]! < 0 ? 1 : 0)) * size).subarray(0, size));
    return;
  }
  const sum = pairSum(method, middle, brains, weights, limits);
  if (method === 'ars') { for (let j = 0; j < moved; j++) middle[j] = middle[j]! + f32(UPDATE.arsRate * sum[j]!); return; }
  const [c1, c2] = warmUp(adam), n = weights.length * 2, scale = UPDATE.esScale(n, limits), rate = UPDATE.esRate(n), { keep1, add1, keep2, add2, tiny } = UPDATE;
  for (let j = 0; j < moved; j++) {
    const g = f32(sum[j]! * scale), m = f32(f32(keep1 * adam.mean[j]!) + f32(add1 * g)), v = f32(f32(keep2 * adam.square[j]!) + f32(add2 * f32(g * g)));
    adam.mean[j] = m; adam.square[j] = v;
    middle[j] = middle[j]! + f32(f32(rate * f32(m * c1)) / f32(f32(Math.sqrt(f32(v * c2))) + tiny));
  }
}

/**
 * Moves the scale of a middle brain's senses toward what its champion felt on the walk that is over. `felt` holds, for
 * each sense, the sum of its distances from the brain's middle for it and the sum of their squares, and then the ticks.
 * Everything it needs to go on is in the brain itself, so a run can be taken up again from any middle brain. The scale
 * of a brain that never walked stays as it is. The last `own` senses come on a scale of their own, and keep it.
 */
export function rescale(middle: Float32Array, felt: Float32Array, generation: number, own = 0): void {
  const senses = (felt.length >> 1) - 1, ticks = felt[2 * senses]!, newest = UPDATE.newest(generation), older = f32(1 - newest);
  if (ticks === 0) return;
  for (let k = 0, at = middle.length - 2 * senses; k < senses - own; k++) {
    const shift = f32(newest * f32(felt[2 * k]! / ticks)), per = middle[at + senses + k]!, was = f32(1 / f32(per * per));
    const square = f32(f32(older * was) + f32(newest * f32(felt[2 * k + 1]! / ticks))), left = f32(square - f32(shift * shift));
    middle[at + k] = middle[at + k]! + shift; middle[at + senses + k] = f32(1 / f32(Math.sqrt(left > UPDATE.least ? left : UPDATE.least)));
  }
}
