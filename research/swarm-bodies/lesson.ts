// One body, one fresh brain, one lesson. Used by the workers.
const SS = process.env['SS']!;
const { frameOf, problemsWith } = await import(`${SS}/core/body.ts`), { firstBrain } = await import(`${SS}/core/brain.ts`), { groundOf } = await import(`${SS}/core/ground.ts`);
const { freshAdam, moveMiddle, noMemory, perturbPair, weighPairs } = await import(`${SS}/core/learners.ts`), { limit, rest, runnerFor, score, setGravity, stateSize } = await import(`${SS}/core/limited.ts`);
export type P2 = [number, number]; export type Sp = [number, number, 0 | 1]; export interface B { v: 1; id: string; name: string; points: P2[]; springs: Sp[] }
export interface Ask { b: B; seed: number; n: number; gens: number; limits: boolean; weight: number }
export interface Told { d: number; air: number; other: number; cost: number | null; lived: number }
export const wrong = (b: B): number => problemsWith(b).length;
export function lesson({ b, seed, n, gens, limits, weight }: Ask): Told {
  const f = frameOf(b), P = f.points; setGravity(limits ? weight : 4.8);
  for (let p = 0; p < P; p++) limit.foot[p] = f.y[p] === 0 ? 1 : 0;
  limit.on = limits; const G = limits ? weight : 4.8; limit.tank = limits ? 8.2 * P * G * f.length : Infinity;
  const state = new Float32Array(stateSize(f, 1)), run = runnerFor(f, groundOf({ kind: 'flat' }), 'network');
  const go = (w: Float32Array) => { limit.start(); rest(f, state, 0); run(w, state, 0, 0, 1000); return limit.dead < 0 ? score(f, state, 0) : limit.at; };
  const m = firstBrain('network', f, seed), D = m.length, brains = new Float32Array(n * D), adam = freshAdam(D), memory = noMemory(), scores = new Float32Array(n);
  for (let g = 1; g <= gens; g++) { for (let p = 0; p < n / 2; p++) perturbPair('es', m, brains, seed, g, p); for (let i = 0; i < n; i++) scores[i] = go(brains.subarray(i * D, (i + 1) * D)); moveMiddle('es', m, brains, weighPairs('es', scores, memory), adam); }
  const d = go(m), steps = limit.dead < 0 ? 1000 : limit.dead + 1;
  return { d, air: limit.air / steps, other: limit.other / steps, cost: d > 0.1 ? limit.work / (P * G * d * f.length) : null, lived: steps / 1000 };
}
