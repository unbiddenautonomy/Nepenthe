import { chances, labelOf } from '../reader/head.ts';
import { LABELS, type Label } from '../reader/verdict.ts';

export interface Row { vector: Float32Array; label: Label }

/** Three-way logistic regression by full-batch gradient descent with momentum. `keep` is the pull of every weight toward zero. */
export function fit(rows: Row[], keep: number, rounds = 1000): Float32Array {
  const n = rows[0]!.vector.length, m = rows.length, classes = LABELS.length, wide = n + 1, rate = 2;
  const w = new Float64Array(classes * wide), speed = new Float64Array(w.length), slope = new Float64Array(w.length), p = new Float64Array(classes);
  const x = new Float32Array(m * n), want = rows.map((r) => LABELS.indexOf(r.label));
  rows.forEach((r, i) => x.set(r.vector, i * n));
  for (let round = 0; round < rounds; round++) {
    slope.fill(0);
    for (let i = 0; i < m; i++) {
      const from = i * n;
      let all = 0;
      for (let k = 0; k < classes; k++) {
        let s = w[k * wide + n]!;
        for (let j = 0, at = k * wide; j < n; j++) s += w[at + j]! * x[from + j]!;
        all += p[k] = Math.exp(s);
      }
      for (let k = 0; k < classes; k++) {
        const off = (p[k]! / all - (want[i] === k ? 1 : 0)) / m, at = k * wide;
        for (let j = 0; j < n; j++) slope[at + j]! += off * x[from + j]!;
        slope[at + n]! += off;
      }
    }
    for (let i = 0; i < w.length; i++) {
      // The biases are left alone.
      const pull = i % wide === n ? 0 : keep * w[i]!;
      speed[i] = 0.9 * speed[i]! - rate * (slope[i]! + pull);
      w[i]! += speed[i]!;
    }
  }
  return Float32Array.from(w);
}
export const accuracy = (rows: Row[], w: Float32Array): number => rows.filter((r) => labelOf(chances(r.vector, w)) === r.label).length / rows.length;

/** Accuracy on the training set alone, each fifth judged by a head that never saw it. The held-back sets play no part in any choice. */
export function crossCheck(rows: Row[], keep: number): number {
  const folds = 5;
  let sum = 0;
  for (let f = 0; f < folds; f++) sum += accuracy(rows.filter((_, i) => i % folds === f), fit(rows.filter((_, i) => i % folds !== f), keep, 400));
  return sum / folds;
}
