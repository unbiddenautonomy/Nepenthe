// One body learns to walk, and then meets hurdles and low bars in an order it cannot know. Both grow harder only while it passes them.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { B } from './lesson.ts';
const SS = process.env['SS']!;
const { frameOf } = await import(`${SS}/core/body.ts`), { firstBrain } = await import(`${SS}/core/brain.ts`), { groundOf } = await import(`${SS}/core/ground.ts`), { stream } = await import(`${SS}/core/rng.ts`), { SPEC } = await import(`${SS}/core/spec.ts`), { HIDDEN = SPEC.brain.hidden } = {} as { HIDDEN?: number };
const { freshAdam, moveMiddle, noMemory, perturbPair, weighPairs } = await import(`${SS}/core/learners.ts`), { course, limit, rest, runnerFor, score, setGravity, stateSize } = await import(`${SS}/core/course.ts`), { house } = await import(`${SS}/zoo/house.ts`) as { house: B[] };
const { values: o } = parseArgs({ options: { body: { type: 'string', default: 'dog' }, bodies: { type: 'string', default: '' }, seed: { type: 'string', default: '1' }, n: { type: 'string', default: '256' }, walk: { type: 'string', default: '60' }, gens: { type: 'string', default: '200' }, blind: { type: 'boolean', default: false }, free: { type: 'boolean', default: false }, weight: { type: 'string', default: '12' }, steps: { type: 'string', default: '1500' }, only: { type: 'string', default: '' }, grace: { type: 'string', default: '0' }, nofood: { type: 'boolean', default: false }, food: { type: 'string', default: '1' }, knock: { type: 'string', default: '0' }, save: { type: 'string', default: '' }, stroke: { type: 'string', default: '0.15' }, ramp: { type: 'boolean', default: false }, solo: { type: 'boolean', default: false }, courses: { type: 'string', default: '1' } } });
const seed = +o.seed!, n = +o.n!, T = +o.steps!, limits = !o.free, WEIGHT = limits ? +o.weight! : 4.8, t0 = performance.now();
const b = (o.bodies ? JSON.parse(readFileSync(o.bodies, 'utf8')) as B[] : house).find((x) => x.id === o.body)!, f = { ...frameOf(b) }; f.inputs += 3; f.reach = f.reach.map((v: number) => Math.fround(v * +o.stroke! / 0.15));
const P: number = f.points, L: number = f.length, { cell, cells, start } = SPEC.floor, tall = Math.max(...f.y), I: number = f.inputs;
setGravity(WEIGHT); for (let p = 0; p < P; p++) limit.foot[p] = f.y[p] === 0 ? 1 : 0; limit.on = limits; limit.tank = limits ? 8.2 * (T / 1000) * P * WEIGHT * L : Infinity;
const ground = groundOf({ kind: 'flat' }), state = new Float32Array(stateSize(f, 1)), run = runnerFor(f, ground, 'network');
/** Lays out a course: things two and a half to four lengths apart. A hurdle is `up` heights tall, and a bar leaves `under` heights free. */
const HURDLE = 3, BAR = Math.max(4, Math.round(L / cell / 2));
function lay(id: number, up: number, under: number, first = 2.5) {
  const next = stream(o.solo ? 5 : id), { height, rise, normalX, normalY } = ground; height.fill(0); course.roof.fill(99); course.open.fill(0); course.things = [];
  let x = f.startX + (first + next() * 1.5) * L;
  for (;;) {
    const bar = o.only ? o.only === 'bar' : next() < 0.5, c = Math.round((x - start) / cell), wide = bar ? BAR : HURDLE; if (c + wide + 2 >= cells) break;
    if (bar) { if (under < 9) for (let i = 0; i <= wide; i++) course.roof[c + i] = under * tall; } else for (let i = 0; i <= wide; i++) height[c + i] = up * tall;
    for (let i = -1; i <= wide; i++) course.open[c + i] = 1;
    course.things.push({ front: start + c * cell, back: start + (c + wide) * cell, bar, size: bar ? Math.max(0, 1.5 - under) * 2 : up * 2 }); x += wide * cell + (2.5 + next() * 1.5) * L; if (o.solo) break;
  }
  for (let i = 0; i < cells; i++) {
    const e = Math.min(cells - 1, i + 1), r = i > 0 ? height[e]! - height[i]! : 0, q = Math.hypot(r, cell); rise[i] = r; normalX[i] = -r / q; normalY[i] = cell / q;
    const s = course.roof[e]! - course.roof[i]!, w = Math.hypot(s, cell); course.roofRise[i] = s; course.roofX[i] = -s / w; course.roofY[i] = cell / w;
  }
}
/** Things that a knee, a belly or a head has touched. A foot may step on a hurdle. */
const touched = (c: { front: number; back: number }) => { for (let i = Math.round((c.front - start) / cell) - 1, e = Math.round((c.back - start) / cell); i <= e; i++) if (course.knocked[i]) return true; return false; };
const KNOCK = +o.knock!, go = (w: Float32Array) => { const d = far(w); if (!KNOCK) return d; let k = 0; for (const c of course.things) if (touched(c)) k++; return d - k * KNOCK; };
const far = (w: Float32Array) => { limit.start(); course.knocked.fill(0); course.down = 0; rest(f, state, 0); run(w, state, 0, 0, T); return limit.dead < 0 ? score(f, state, 0) : limit.at; };
/** Where the middle was, every ten steps. */
const track: number[] = [], follow = (w: Float32Array) => { track.length = 0; course.watch = (x: Float32Array, _y: Float32Array, s: number) => { if (s % 10 === 0) { let c = 0; for (let p = 0; p < P; p++) c += x[p]! / P; track.push(c); } }; const d = far(w); course.watch = null; return d; };
/** What the middle did at each thing it reached: passed or not. A thing it came to in the last 400 steps does not count, unless it passed it or fell. */
const passes = (d: number) => { const at = f.startX + d * L, best = Math.max(at, ...track); return course.things.filter((c: { front: number; back: number }) => { const came = track.findIndex((x) => x > c.front - 0.8 * L); return best > c.back + 0.4 * L || (came >= 0 && (limit.dead >= 0 || T - came * 10 > 400)); }).map((c: { back: number; bar: boolean }) => ({ bar: c.bar, ok: best > c.back + 0.4 * L, clean: best > c.back + 0.4 * L && !touched(c) })); };
course.sees = !o.blind; course.grace = +o.grace!; limit.tank *= +o.food!; if (o.nofood) limit.tank = Infinity; course.ramp = o.ramp!;
const m: Float32Array = firstBrain('network', f, seed); for (let h = 0; h < HIDDEN; h++) for (const e of [1, 2, 3]) m[h * I + I - e] = 0;
const D = m.length, brains = new Float32Array(n * D), adam = freshAdam(D), memory = noMemory(), scores = new Float32Array(n);
let up = 0, under = 99; const seen: { bar: boolean; ok: boolean; clean: boolean }[] = [], WALK = +o.walk!, G = +o.gens!, line = (s: string) => console.log(`${o.body} seed ${seed}${o.blind ? ' blind' : ''} ${s}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
lay(0, 0, 99); course.things = [];
for (let g = 1; g <= WALK + G; g++) {
  if (g === WALK + 1) { line(`walks ${far(m).toFixed(2)} lengths, lived ${limit.dead < 0 ? T : limit.dead}`); up = 0.05; under = 1.4; }
  for (let p = 0; p < n / 2; p++) perturbPair('es', m, brains, seed, g, p);
  scores.fill(0); const many = g > WALK ? +o.courses! : 1;
  for (let k = 0; k < many; k++) { if (g > WALK) lay(seed * 100000 + g + 10000 * k, up, under); for (let i = 0; i < n; i++) scores[i] = scores[i]! + go(brains.subarray(i * D, (i + 1) * D)) / many; }
  moveMiddle('es', m, brains, weighPairs('es', scores, memory), adam);
  if (g > WALK) {
    for (const k of [0, 1]) { lay(seed * 100000 + 50000 + 2 * g + k, up, under); seen.push(...passes(follow(m))); }
    if ((g - WALK) % 5 === 0) { const rate = (bar: boolean) => { const a = seen.filter((s) => s.bar === bar).slice(-14); return a.length < 6 ? -1 : a.filter((s) => KNOCK ? s.clean : s.ok).length / a.length; }, h = rate(false), w = rate(true);
      if (h >= 0.75) up += 0.04; else if (h >= 0 && h < 0.35) up = Math.max(0.05, up - 0.02);
      if (w >= 0.75) under -= 0.04; else if (w >= 0 && w < 0.35) under = Math.min(1.4, under + 0.02);
      if ((g - WALK) % 20 === 0) line(`gen ${g}: hurdles ${up.toFixed(2)} tall, passed ${h.toFixed(2)}; bars at ${under.toFixed(2)}, passed ${w.toFixed(2)}`); }
  }
}
// The examination: 40 unseen courses at each level.
const exam = (u: number, w: number) => { let all = [0, 0, 0, 0, 0, 0], long = 0, air = 0; for (let q = 0; q < 40; q++) { lay(7e8 + q, u, w); const d = follow(m); long += d / 40; air += limit.air / T / 40; for (const p of passes(d)) { all[p.bar ? 2 : 0]!++; if (p.ok) all[p.bar ? 3 : 1]!++; if (p.clean) all[p.bar ? 5 : 4]!++; } } return { hurdles: all[1]! / Math.max(1, all[0]!), bars: all[3]! / Math.max(1, all[2]!), cleanHurdles: all[4]! / Math.max(1, all[0]!), cleanBars: all[5]! / Math.max(1, all[2]!), far: long, air }; };
const told = { body: o.body, seed, blind: o.blind, up, under, plain: exam(0.001, 99), own: exam(up, under), levels: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((u) => ((e) => [u, e.hurdles, e.cleanHurdles])(exam(u, 99))), lows: [1.3, 1.2, 1.1, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7].map((u) => ((e) => [u, e.bars, e.cleanBars])(exam(0.001, u))) };
line(`EXAM ${JSON.stringify(told, (_, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)}`);
if (o.save) writeFileSync(o.save, JSON.stringify({ ...told, options: o, m: [...m].map((v) => Math.round(v * 1e5) / 1e5) }));
