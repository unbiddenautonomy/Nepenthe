/**
 * The evolution strategy of Salimans and others (2017) and its two rivals. A method decides three things: how the
 * swarm's brains are made, how scores become one weight for each pair of creatures, and how the middle brain moves.
 * The first and the last also run on the GPU, so they are written here in 32 bits, in the order the shaders use.
 */
import type { Method } from './engine.ts';
import { f32 } from './maths.ts';
import { noiseAt, pairKey } from './rng.ts';
import { SPEC } from './spec.ts';

const { es, ars, random } = SPEC.learner;
export const spreadOf = (method: Method): number => ({ es: es.spread, ars: ars.spread, random: random.spread })[method];

/**
 * Creature 2p is the middle brain plus the pair's noise, and creature 2p + 1 is the middle brain minus it. Pair 0
 * has no noise, so creatures 0 and 1 are the champion itself. Blind guessing leaves the middle brain out. `at` is
 * where in `brains` the pair goes, if that is not its own place.
 */
export function perturbPair(method: Method, middle: Float32Array, brains: Float32Array, seed: number, generation: number, pair: number, at = pair): void {
  const size = middle.length, plus = 2 * at * size, minus = plus + size, spread = f32(spreadOf(method)), fresh = method === 'random';
  if (pair === 0) { brains.set(middle, plus); brains.set(middle, minus); return; }
  const key = pairKey(seed, generation, pair);
  for (let j = 0; j < size; j++) {
    const nudge = f32(spread * noiseAt(key, j)), from = fresh ? 0 : middle[j]!;
    brains[plus + j] = from + nudge; brains[minus + j] = from - nudge;
  }
}

/** The brain of one creature of a generation, made again from the middle brain. */
export function brainOf(method: Method, middle: Float32Array, seed: number, generation: number, creature: number): Float32Array {
  const pair = new Float32Array(2 * middle.length);
  perturbPair(method, middle, pair, seed, generation, creature >> 1, 0);
  return pair.slice((creature % 2) * middle.length, (creature % 2 + 1) * middle.length);
}

/** The best score that blind guessing has seen. The other methods do not use it. */
export interface Memory { best: number }
export const noMemory = (): Memory => ({ best: -Infinity });

/** The creatures from lowest score to highest. Equal scores go by creature number, so a run repeats exactly. */
const inOrder = (scores: Float32Array): Uint32Array => Uint32Array.from(scores, (_, i) => i).sort((a, b) => scores[a]! - scores[b]! || a - b);

/** Turns scores into one weight for each pair. */
export function weighPairs(method: Method, scores: Float32Array, memory: Memory): Float32Array {
  const n = scores.length, pairs = n / 2, weights = new Float32Array(pairs);
  if (method === 'es') {
    // Ranks from -1/2 to 1/2 in place of scores, so that one lucky creature cannot pull the whole step its way.
    const rank = new Float32Array(n);
    inOrder(scores).forEach((creature, place) => { rank[creature] = place / (n - 1) - 0.5; });
    for (let p = 0; p < pairs; p++) weights[p] = rank[2 * p]! - rank[2 * p + 1]!;
  } else if (method === 'ars') {
    // V1-t of Mania and others: the pairs whose better half did best, each by how far its two halves differ.
    // Pair 0 has no direction to give, so it is never one of them.
    const better = (p: number) => Math.max(scores[2 * p]!, scores[2 * p + 1]!), kept = Array.from({ length: pairs - 1 }, (_, i) => i + 1).sort((a, b) => better(b) - better(a) || a - b).slice(0, Math.max(1, Math.floor(pairs * ars.keep)));
    const used = kept.flatMap((p) => [scores[2 * p]!, scores[2 * p + 1]!]), mean = used.reduce((a, b) => a + b, 0) / used.length;
    const spread = Math.sqrt(used.reduce((sum, s) => sum + (s - mean) * (s - mean), 0) / used.length);
    if (spread > 0) for (const p of kept) weights[p] = (scores[2 * p]! - scores[2 * p + 1]!) / (kept.length * spread);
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
  unspread: (method: Method) => f32(1 / spreadOf(method)),
  esScale: (n: number) => f32(1 / (n * es.spread)),
  esRate: (n: number) => f32(es.rate * Math.min(1, Math.sqrt(n / es.fullStep))),
  keep1: f32(es.beta1), add1: f32(1 - es.beta1), keep2: f32(es.beta2), add2: f32(1 - es.beta2), tiny: f32(es.tiny), arsRate: f32(ars.rate),
} as const;

/**
 * Every pair's noise times its weight, added up. The noise is read back out of the brains and not made again, so an
 * update can never disagree with what was perturbed.
 */
export function pairSum(method: Method, middle: Float32Array, brains: Float32Array, weights: Float32Array): Float32Array {
  const size = middle.length, sum = new Float32Array(size), unspread = UPDATE.unspread(method);
  for (let p = 0; p < weights.length; p++) for (let j = 0, at = 2 * p * size, w = weights[p]!; j < size; j++) sum[j] = sum[j]! + f32(w * f32(f32(brains[at + j]! - middle[j]!) * unspread));
  return sum;
}

/** Moves the middle brain, in place. */
export function moveMiddle(method: Method, middle: Float32Array, brains: Float32Array, weights: Float32Array, adam: Adam): void {
  const size = middle.length;
  if (method === 'random') {
    const pair = weights.findIndex((w) => w !== 0);
    if (pair >= 0) middle.set(brains.subarray((2 * pair + (weights[pair]! < 0 ? 1 : 0)) * size).subarray(0, size));
    return;
  }
  const sum = pairSum(method, middle, brains, weights);
  if (method === 'ars') { for (let j = 0; j < size; j++) middle[j] = middle[j]! + f32(UPDATE.arsRate * sum[j]!); return; }
  const [c1, c2] = warmUp(adam), n = weights.length * 2, scale = UPDATE.esScale(n), rate = UPDATE.esRate(n), { keep1, add1, keep2, add2, tiny } = UPDATE;
  for (let j = 0; j < size; j++) {
    const g = f32(sum[j]! * scale), m = f32(f32(keep1 * adam.mean[j]!) + f32(add1 * g)), v = f32(f32(keep2 * adam.square[j]!) + f32(add2 * f32(g * g)));
    adam.mean[j] = m; adam.square[j] = v;
    middle[j] = middle[j]! + f32(f32(rate * f32(m * c1)) / f32(f32(Math.sqrt(f32(v * c2))) + tiny));
  }
}
