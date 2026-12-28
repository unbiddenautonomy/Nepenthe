/** Weights with nothing learnt in them, for the checks: the right shape, and random numbers. */
import type { WeightsHead } from '../core/policy.ts';
import { noise } from '../core/rng.ts';
import { SPEC, SPEC_HASH } from '../core/spec.ts';

export function gaussians(seed: number): () => number { let i = 0; return () => noise(seed, i >> 5, 0, i++ & 31); }
export function madeUpWeights(method: WeightsHead['method'], change: Partial<WeightsHead> = {}): Uint8Array {
  const { inputs, blocks, outputs, times, finest, levels } = SPEC.policy, hidden = 32, next = gaussians(1), shapes = [[inputs, hidden], ...Array.from({ length: 2 * blocks }, () => [hidden, hidden]), [hidden, outputs]] as [number, number][];
  const rows = method === 'regression' ? 0 : method === 'diffusion' ? levels : finest, sampler = method === 'diffusion' ? levels : 0;
  const head = { v: 2, spec: SPEC_HASH, method, inputs, hidden, blocks, outputs, trained: { rows: 'none', demos: { planner: 0, human: 0 }, seed: 0, steps: 0, minutes: 0, machine: 'made up' }, layers: shapes.map(([a, b]) => ({ in: a, out: b, bits: 8 })), times: rows, sampler, ...change };
  const text = new TextEncoder().encode(JSON.stringify(head)), parts: Uint8Array[] = [new TextEncoder().encode('RSW1'), new Uint8Array(new Uint32Array([text.length]).buffer), text], floats = (n: number, of: (i: number) => number) => parts.push(new Uint8Array(Float32Array.from({ length: n }, (_, i) => of(i)).buffer));
  for (const [a, b] of shapes) { floats(b, (i) => 0.003 + 0.002 * (i % 2)); parts.push(new Uint8Array(Int8Array.from({ length: a * b }, () => Math.max(-127, Math.min(127, Math.round(40 * next())))).buffer)); floats(b, () => next() * 0.1); }
  floats(rows * times, () => next()); floats(sampler, (i) => 1 - (i + 1) / (sampler + 1));
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
