// Throwaway: a rough third dimension. The room's rules (springs, muscle delay, drag, a floor that holds), in two or three dimensions by one piece of code, in 64 bits. Flat floor only.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
const SS = process.env['SS']!;
const { freshAdam, moveMiddle, noMemory, perturbPair, weighPairs } = await import(`${SS}/core/learners.ts`), { SPEC } = await import(`${SS}/core/spec.ts`), { noise } = await import(`${SS}/core/rng.ts`), { dog } = await import(`${SS}/zoo/dog.ts`);
const { values: o } = parseArgs({ options: { body: { type: 'string', default: 'dog3' }, seed: { type: 'string', default: '1' }, n: { type: 'string', default: '512' }, gens: { type: 'string', default: '60' }, g: { type: 'string', default: '4.8' }, food: { type: 'string', default: '0' }, falls: { type: 'boolean', default: false }, half: { type: 'string', default: '2' }, speed: { type: 'boolean', default: false }, later: { type: 'boolean', default: false }, out: { type: 'string' }, seek: { type: 'string', default: '' } } });
/** Food at a bearing nobody can know: 0 is straight ahead. `see` tells the brain which way it lies, `blind` does not. */
const EYES = o.seek ? 3 : 0, food = { x: 0, z: 0 };
let key = 1; const chance = () => { key = (Math.imul(key ^ (key >>> 15), 2246822519) + 0x6d2b79f5) >>> 0; return ((key ^ (key >>> 13)) >>> 0) / 4294967296; };
const place = (which: number) => { key = (which * 2654435761) >>> 0; chance(); chance(); const turn = (chance() * 2 - 1) * (80 * Math.PI) / 180; food.x = Math.cos(turn); food.z = Math.sin(turn); };
const { dt: DT, tick: TICK, episode: EP, drag: DRAG, stiffness: K, stroke, answer: ANSWER, softening: SOFT, topSpeed: TOP } = SPEC.world, H = 16, cell = 0.025, W = +o.half!;
/** With --later the first half of the lesson is as built, and food, falls and weight come in halfway. */
let limitsOn = !o.later, G = limitsOn ? +o.g! : 4.8;
/** Points are x, y (up) and z (across). */
const bodies: Record<string, { dims: number; points: number[][]; joins: string }> = {
  dog2: { dims: 2, points: dog.points.map((p: number[]) => [...p, 0]), joins: dog.springs.map((s: number[]) => `${s[0]}-${s[1]}`).join(' ') },
  // 0 to 3: feet, hind left and right, fore left and right. 4 to 7: the corners of the trunk above them. 8 and 9: the back. 10: the head.
  dog3: { dims: 3, points: [[2, 0, -W], [2, 0, W], [10, 0, -W], [10, 0, W], [2, 4, -W], [2, 4, W], [10, 4, -W], [10, 4, W], [2, 7, 0], [10, 7, 0], [13, 8, 0]],
    joins: '4-5 6-7 4-6 5-7 4-7 5-6 8-4 8-5 9-6 9-7 8-9 8-6 8-7 9-4 9-5 10-9 10-6 10-7 0-4 0-5 0-8 0-6 1-5 1-4 1-8 1-7 2-6 2-7 2-9 2-4 3-7 3-6 3-9 3-5' },
  // Feet out to the sides, like a lizard, and a low flat trunk.
  lizard3: { dims: 3, points: [[1, 0, -5], [1, 0, 5], [10, 0, -5], [10, 0, 5], [2, 3, -2], [2, 3, 2], [9, 3, -2], [9, 3, 2], [2, 5, 0], [9, 5, 0], [13, 4, 0]],
    joins: '4-5 6-7 4-6 5-7 4-7 5-6 8-4 8-5 9-6 9-7 8-9 8-6 8-7 9-4 9-5 10-9 10-6 10-7 0-4 0-5 0-8 0-6 1-5 1-4 1-8 1-7 2-6 2-7 2-9 2-4 3-7 3-6 3-9 3-5' },
};
const { dims: N, points, joins } = bodies[o.body!]!, P = points.length, pairs = joins.split(' ').map((j) => j.split('-').map(Number)), S = pairs.length, mid = [0, 1, 2].map((d) => (d === 1 ? 0 : points.reduce((a, p) => a + p[d]!, 0) / P));
const home = points.map((p) => [0, 1, 2].map((d) => (p[d]! - mid[d]!) * cell)), L = (Math.max(...points.map((p) => p[0]!)) - Math.min(...points.map((p) => p[0]!))) * cell, foot = points.map((p) => p[1] === 0), restY = home.reduce((a, p) => a + p[1]!, 0) / P;
const A = Uint8Array.from(pairs, (p) => p[0]!), B = Uint8Array.from(pairs, (p) => p[1]!), REST = Float64Array.from(pairs, ([a, b]) => Math.hypot(...[0, 1, 2].map((d) => home[a!]![d]! - home[b!]![d]!)));
const I = 4 + 2 * N * P + EYES, D = H * I + H + S * H + S, x = new Float64Array(P * N), v = new Float64Array(P * N), dv = new Float64Array(P * N), pull = new Float64Array(S), sig = new Float64Array(S), input = new Float64Array(I), hid = new Float64Array(H), was = new Float64Array(P * N);
const stats = { air: 0, work: 0, down: new Float64Array(P), other: 0, tilt: 0, roll: 0, end: 0 };
function go(w: Float32Array, measure: boolean) {
  for (let p = 0; p < P; p++) for (let d = 0; d < N; d++) x[p * N + d] = home[p]![d]!;
  v.fill(0); pull.fill(0); stats.air = stats.work = stats.other = stats.tilt = stats.roll = 0; stats.down.fill(0);
  const tank = limitsOn && +o.food! > 0 ? +o.food! * P * G * L : Infinity, limited = limitsOn && (+o.food! > 0 || o.falls!); let step = 0;
  for (; step < EP; step++) {
    if (step % TICK === 0) {
      const t = (step * DT) * 2 * Math.PI; input[0] = Math.sin(t); input[1] = Math.cos(t); input[2] = Math.sin(2 * t); input[3] = Math.cos(2 * t);
      let k = 4; const c = [0, 0, 0]; for (let p = 0; p < P; p++) for (let d = 0; d < N; d++) c[d] = c[d]! + x[p * N + d]! / P;
      for (let p = 0; p < P; p++) { for (let d = 0; d < N; d++) input[k++] = (x[p * N + d]! - c[d]!) / L; for (let d = 0; d < N; d++) input[k++] = v[p * N + d]! * SPEC.brain.feel; }
      if (EYES) { const sees = o.seek === 'see'; const fx = 10 * food.x - c[0]! / L, fz = 10 * food.z - c[2]! / L, r = Math.hypot(fx, fz) || 1; input[k++] = sees ? fx / r : 0; input[k++] = sees ? fz / r : 0; input[k++] = 0; }
      for (let h = 0; h < H; h++) { let e = w[H * I + h]!; for (let i = 0; i < I; i++) e += w[h * I + i]! * input[i]!; hid[h] = Math.tanh(e); }
      const at = H * I + H; for (let m = 0; m < S; m++) { let e = w[at + S * H + m]!; for (let h = 0; h < H; h++) e += w[at + m * H + h]! * hid[h]!; sig[m] = Math.tanh(e); }
    }
    dv.fill(0);
    for (let s = 0; s < S; s++) {
      const a = A[s]! * N, b = B[s]! * N; let q = 0; for (let d = 0; d < N; d++) { const e = x[a + d]! - x[b + d]!; q += e * e; }
      const long = Math.sqrt(q) + SOFT, t0 = REST[s]! * (1 + stroke * pull[s]!); pull[s] = pull[s]! + ANSWER * (sig[s]! - pull[s]!); const t1 = REST[s]! * (1 + stroke * pull[s]!), dE = K * (t0 - t1) * (long - (t0 + t1) / 2); if (dE > 0) stats.work += dE;
      const f = (DT * K * (long - t1)) / long; for (let d = 0; d < N; d++) { const e = f * (x[a + d]! - x[b + d]!); dv[a + d] = dv[a + d]! - e; dv[b + d] = dv[b + d]! + e; }
    }
    let any = false, hit = false;
    for (let p = 0; p < P; p++) {
      const at = p * N; for (let d = 0; d < N; d++) { let u = DRAG * v[at + d]! + dv[at + d]! - (d === 1 ? DT * G : 0); u = u > TOP ? TOP : u < -TOP ? -TOP : u; v[at + d] = u; }
      if (x[at + 1]! + DT * v[at + 1]! < 0) { for (let d = 0; d < N; d++) v[at + d] = 0; }
      for (let d = 0; d < N; d++) x[at + d] = x[at + d]! + DT * v[at + d]!; if (x[at + 1]! < 0) x[at + 1] = 0;
      if (x[at + 1]! < 0.002) { any = true; if (!foot[p]) hit = true; if (measure) stats.down[p] = stats.down[p]! + 1; }
    }
    if (!any) stats.air++; if (hit) stats.other++;
    // Across: how far the line from the left feet's corners to the right ones has rolled.
    if (measure && N === 3) { const dy = x[5 * N + 1]! - x[4 * N + 1]! + x[7 * N + 1]! - x[6 * N + 1]!, dz = x[5 * N + 2]! - x[4 * N + 2]! + x[7 * N + 2]! - x[6 * N + 2]!, dx = x[5 * N]! - x[4 * N]! + x[7 * N]! - x[6 * N]!; const roll = Math.atan2(dy, Math.sign(dz || 1) * Math.hypot(dz, dx)); stats.roll += roll * roll; }
    if (limited && (stats.work > tank || (o.falls && hit))) { step++; break; }
  }
  stats.end = step; let far = 0, side = 0; for (let p = 0; p < P; p++) { far += x[p * N]!; if (N === 3) side += x[p * N + 2]!; }
  const gx = far / P / L, gz = side / P / L; return { far: gx, side: gz, near: 10 - Math.hypot(10 * food.x - gx, 10 * food.z - gz) };
}
const seed = +o.seed!, n = +o.n!, middle = Float32Array.from({ length: D }, (_, j) => SPEC.brain.start * noise(seed, 0, 0, j)), t0 = performance.now();
if (o.speed) { for (let i = 0; i < 60; i++) go(middle, false); const t = performance.now(); for (let i = 0; i < 400; i++) go(middle, false); console.log(`${o.body}: ${P} points, ${S} springs, ${D} brain numbers, ${(((performance.now() - t) / 400) * 1000 / EP).toFixed(2)} microseconds a step`); process.exit(0); }
const brains = new Float32Array(n * D), adam = freshAdam(D), memory = noMemory(), scores = new Float32Array(n);
for (let g = 1; g <= +o.gens!; g++) {
  if (o.later && g > +o.gens! / 2) { limitsOn = true; G = +o.g!; }
  for (let p = 0; p < n / 2; p++) perturbPair('es', middle, brains, seed, g, p); if (EYES) { scores.fill(0); for (const q of [0, 1, 2]) { place(seed * 10000 + 3 * g + q); for (let i = 0; i < n; i++) scores[i] = scores[i]! + go(brains.subarray(i * D, (i + 1) * D), false).near / 3; } } else for (let i = 0; i < n; i++) scores[i] = go(brains.subarray(i * D, (i + 1) * D), false).far; moveMiddle('es', middle, brains, weighPairs('es', scores, memory), adam);
  if (EYES && g % 20 === 0) { let near = 0, wide = 0, wides = 0; for (let q = 0; q < 200; q++) { place(900000 + q); const r = go(middle, false); near += r.near; if (Math.abs(food.z) > 0.7) { wides++; wide += r.near; } } console.log(`seek ${o.seek} seed ${seed} gen ${g}  200 unseen places: ${(near / 200).toFixed(2)} lengths nearer, food off to the side: ${(wide / wides).toFixed(2)}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`); }
  else if (g % 20 === 0) { const r = go(middle, true), e = stats.end; console.log(`${o.body} g${G} food ${o.food} falls ${o.falls} half ${W} seed ${seed} gen ${g}  forward ${r.far.toFixed(2)} sideways ${r.side.toFixed(2)}  steps ${e}  air ${(stats.air / e).toFixed(2)} roll ${(Math.sqrt(stats.roll / e) * 57.3).toFixed(0)}deg otherdown ${(stats.other / e).toFixed(2)} cost ${(stats.work / (P * G * Math.max(1e-3, r.far) * L)).toFixed(1)} duty [${Array.from(stats.down).slice(0, 4).map((c) => (c / e).toFixed(2)).join(' ')}] walked ${(scores.filter((s) => s >= 5).length / n).toFixed(2)} (${((performance.now() - t0) / 1000).toFixed(0)} s)`); }
}
if (o.out) writeFileSync(o.out, JSON.stringify({ body: o.body, middle: Array.from(middle) }));
