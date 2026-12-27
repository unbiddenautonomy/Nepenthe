// Evolves bodies on several cores. One archive with a cell for each kind of shape, after MAP-Elites. Rounds of eight bodies, so that the same seed gives the same archive.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { lesson, wrong, type Ask, type B, type P2, type Sp, type Told } from './lesson.ts';
if (!isMainThread) parentPort!.on('message', ({ k, ask }: { k: number; ask: Ask }) => parentPort!.postMessage({ k, told: lesson(ask) }));
else {
  const { values: o } = parseArgs({ options: { recipe: { type: 'string', default: 'full' }, seed: { type: 'string', default: '1' }, minutes: { type: 'string', default: '100' }, start: { type: 'string', default: '64' }, weight: { type: 'string', default: '12' }, to: { type: 'string', default: 'out' }, max: { type: 'string', default: '100000' }, cores: { type: 'string', default: '0' } } });
  const { stream } = await import(`${process.env['SS']}/core/rng.ts`), { house } = await import(`${process.env['SS']}/zoo/house.ts`) as { house: B[] };
  mkdirSync(o.to!, { recursive: true }); const name = `${o.recipe}-${o.seed}`, t0 = Date.now(), over = (share: number) => Date.now() - t0 > share * +o.minutes! * 60000;
  const seed = +o.seed!, next = stream(9000 + seed), below = (n: number) => Math.floor(next() * n), pick = <T>(a: T[]) => a[below(a.length)]!;
  // The pool.
  const crew = Array.from({ length: +o.cores! || availableParallelism() }, () => new Worker(new URL(import.meta.url))), idle = [...crew], queue: { ask: Ask; done: (t: Told) => void }[] = [], busy = new Map<Worker, (t: Told) => void>();
  const deal = () => { while (idle.length && queue.length) { const w = idle.pop()!, q = queue.shift()!; busy.set(w, q.done); w.postMessage({ k: 0, ask: q.ask }); } };
  for (const w of crew) { w.on('message', ({ told }: { told: Told }) => { const done = busy.get(w)!; busy.delete(w); idle.push(w); deal(); done(told); }); w.on('error', (e) => { console.error(e); process.exit(1); }); }
  const teach = (ask: Ask) => new Promise<Told>((done) => { queue.push({ ask, done }); deal(); });
  // Bodies: as large as the house creatures, with short springs, so that a small one cannot win on body lengths alone.
  const span = (ps: P2[]) => { const s = (k: 0 | 1) => Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k])); return { w: s(0), h: s(1) }; };
  const fair = (b: B) => { const { w, h } = span(b.points), big = Math.max(w, h); return !wrong(b) && big >= 8 && big <= 14 && b.springs.length >= Math.min(2 * b.points.length - 3, 40) && b.springs.every(([p, q]) => Math.hypot(b.points[p]![0] - b.points[q]![0], b.points[p]![1] - b.points[q]![1]) <= 8.5); };
  let made = 0;
  const random = (): B => { for (;;) {
    const count = 5 + below(8), wide = 5 + below(10), tall = 3 + below(11), points: P2[] = Array.from({ length: count }, () => [below(wide + 1), below(tall + 1)]), springs: Sp[] = [];
    const low = Math.min(...points.map((p) => p[1])); for (let i = 0; i < 1 + below(3); i++) pick(points)[1] = low;
    const pairs = points.flatMap((p, i) => points.slice(i + 1).map((q, j) => ({ i, j: i + 1 + j, d: Math.hypot(p[0] - q[0], p[1] - q[1]) }))).sort((a, b) => a.d - b.d);
    for (const { i, j } of pairs.slice(0, 2 * count - 3 + below(5))) springs.push([i, j, 1]);
    const b: B = { v: 1, id: `r${made}`, name: 'r', points, springs }; if (fair(b)) { made++; return b; }
  } };
  const mutate = (a: B): B => { for (let tries = 0; tries < 400; tries++) {
    const b: B = { ...a, points: a.points.map((p) => [...p] as P2), springs: a.springs.map((s) => [...s] as Sp) };
    for (let i = 1 + below(3); i > 0; i--) {
      const r = next(), n = b.points.length;
      if (r < 0.45) { const p = pick(b.points); p[0] += below(5) - 2; p[1] += below(5) - 2; }
      else if (r < 0.6) b.springs.push([below(n), below(n), 1]);
      else if (r < 0.75) b.springs.splice(below(b.springs.length), 1);
      else if (r < 0.9) { const near = pick(b.points); b.points.push([near[0] + below(7) - 3, near[1] + below(7) - 3]); b.points.slice(0, n).map((p, j) => ({ j, d: Math.hypot(p[0] - b.points[n]![0], p[1] - b.points[n]![1]) })).sort((x, y) => x.d - y.d).slice(0, 2 + below(2)).forEach(({ j }) => b.springs.push([j, n, 1])); }
      else { const gone = below(n); b.points.splice(gone, 1); b.springs = b.springs.filter(([p, q]) => p !== gone && q !== gone).map(([p, q, m]) => [p > gone ? p - 1 : p, q > gone ? q - 1 : q, m]); }
    }
    if (b.points.length < 3) continue;
    const left = Math.min(...b.points.map((p) => p[0])), low = Math.min(...b.points.map((p) => p[1])); b.points.forEach((p) => { p[0] -= left; p[1] -= low; });
    if (JSON.stringify([b.points, b.springs]) !== JSON.stringify([a.points, a.springs]) && fair(b)) return b;
  } return random(); };
  const cellOf = (b: B) => { const { w, h } = span(b.points), r = h / Math.max(1, w), low = Math.min(...b.points.map((p) => p[1])), feet = b.points.filter((p) => p[1] === low).length; return `${Math.min(5, feet)}f-${r < 0.45 ? 'low' : r < 0.8 ? 'mid' : r < 1.25 ? 'square' : 'tall'}`; };
  // Recipes: how long a lesson is, and from when food, falls and weight count.
  const FULL = { n: 512, gens: 60, limits: true }, MEDIUM = { n: 256, gens: 60, limits: true }, SHORT = { n: 128, gens: 30, limits: false };
  const plan = ({ full: [FULL, FULL], drawn: [FULL, FULL], medium: [MEDIUM, MEDIUM], later: [SHORT, FULL], built: [SHORT, SHORT] } as Record<string, [typeof FULL, typeof FULL]>)[o.recipe!]!, weight = +o.weight!;
  interface Kept { b: B; r: Told; parent: string | null; i: number; stage: number }
  let archive = new Map<string, Kept>(); const say = (x: object) => appendFileSync(`${o.to}/${name}.jsonl`, JSON.stringify(x, (_, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v) + '\n');
  const keep = (k: Kept) => { const c = cellOf(k.b), was = archive.get(c), better = !was || k.r.d > was.r.d; if (better) archive.set(c, k); say({ i: k.i, id: k.b.id, parent: k.parent, stage: k.stage, cell: c, kept: better, ...k.r, p: k.b.points, s: k.b.springs.map(([p, q]) => [p, q]) }); };
  let i = 0, stage = 0; const END = 0.88;
  const round = async (bodies: { b: B; parent: string | null }[]) => { const told = await Promise.all(bodies.map(({ b }, k) => teach({ b, seed: 1 + seed * 100000 + i + k, ...plan[stage]!, weight }))); bodies.forEach(({ b, parent }, k) => keep({ b, r: told[k]!, parent, i: i + k, stage })); i += bodies.length; };
  if (o.recipe === 'drawn') await round(house.map((b) => ({ b: { ...b, springs: b.springs.map((s) => [...s] as Sp), points: b.points.map((p) => [...p] as P2) }, parent: null })));
  while (!over(END) && i < +o.max!) {
    if (o.recipe === 'later' && stage === 0 && over(0.35)) { stage = 1; const old = [...archive.values()]; archive = new Map(); for (let k = 0; k < old.length; k += 8) await round(old.slice(k, k + 8).map(({ b, parent }) => ({ b, parent }))); continue; }
    const fresh = o.recipe !== 'drawn' && i < +o.start!;
    await round(Array.from({ length: 8 }, (_, k) => { if (fresh) return { b: random(), parent: null }; const p = pick([...archive.values()]).b, b = mutate(p); b.id = `m${i + k}`; return { b, parent: p.id }; }));
    if (i % 40 === 0) console.log(`${name} ${i} bodies, ${archive.size} kinds, best ${Math.max(...[...archive.values()].map((k) => k.r.d)).toFixed(2)}, ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  }
  // The best ten are taught again from new seeds, so that a lucky lesson drops out.
  const best = [...archive.values()].sort((a, b) => b.r.d - a.r.d).slice(0, 10), again = await Promise.all(best.map((k) => Promise.all([1, 2, 3].map((s) => teach({ b: k.b, seed: 77000000 + s, ...plan[1]!, weight })))));
  writeFileSync(`${o.to}/${name}.json`, JSON.stringify({ recipe: o.recipe, seed, weight, bodies: i, minutes: (Date.now() - t0) / 60000, best: best.map((k, j) => ({ ...k, cell: cellOf(k.b), again: again[j] })) }));
  best.forEach((k, j) => console.log(`${name} ${cellOf(k.b).padEnd(10)} ${k.b.id.padEnd(6)} was ${k.r.d.toFixed(2)}, again ${again[j]!.map((r) => r.d.toFixed(2)).join(' ')}, air ${again[j]!.map((r) => r.air.toFixed(2)).join(' ')}`));
  process.exit(0);
}
