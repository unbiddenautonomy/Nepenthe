/**
 * Random bodies through everything the drawing sheet does with one, on the twin, to find what could stall a frame.
 *   npm run fuzz -w @nepenthe/swarm-school -- --bodies 10200 --from 0
 */
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { wobble } from '../../packages/swarm-school/core/wobble.ts';
import { randomBody } from '../../packages/swarm-school/scripts/random-body.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { onEveryCore } from './pool.ts';

const MOST = 50, N = 256;
interface Found { refused: number; clamped: number; broken: number; test: number; slice: number; make: number }
interface Job { from: number; to: number }
const time = (go: () => void) => { const from = performance.now(); go(); return performance.now() - from; };
/** The shorter of two tries, so that a busy machine is not blamed on the body. */
const best = (go: () => void) => Math.min(time(go), time(go));

async function look({ from, to }: Job): Promise<Found> {
  const f: Found = { refused: 0, clamped: 0, broken: 0, test: 0, slice: 0, make: 0 }, engine = new CpuEngine();
  for (let seed = from; seed < to; seed++) {
    const body = randomBody(seed); let ok = true, clamped = 0;
    f.test = Math.max(f.test, best(() => { ({ ok, clamped } = wobble(body)); }));
    if (!ok) { f.refused++; continue; }
    f.clamped = Math.max(f.clamped, clamped);
    // The two pieces of the twin's work that cannot be cut any shorter: making a swarm's brains, and one brain tick.
    await engine.setup({ body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: 'ars', n: N, seed });
    f.make = Math.max(f.make, best(() => engine.perturb(1)));
    f.slice = Math.max(f.slice, best(() => engine.step(SPEC.world.tick)));
    if (!engine.state.every(Number.isFinite)) f.broken++;
  }
  return f;
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await look(job) }));
else {
  const { values: o } = parseArgs({ options: { bodies: { type: 'string', default: '10200' }, from: { type: 'string', default: '0' } } }), many = Number(o.bodies), first = Number(o.from), piece = 50, all: Found[] = [];
  // One core is left free, because these are times.
  await onEveryCore<Job, Found>(new URL(import.meta.url), Array.from({ length: Math.ceil(many / piece) }, (_, i) => ({ from: first + i * piece, to: first + Math.min(many, (i + 1) * piece) })), (f) => { all.push(f); }, Math.max(1, availableParallelism() - 1));
  const sum = (k: keyof Found) => all.reduce((n, f) => n + f[k], 0), most = (k: keyof Found) => Math.max(...all.map((f) => f[k])), long = Math.max(most('test'), most('slice'), most('make'));
  console.log(`${many} random bodies. The wobble test refused ${sum('refused')} and accepted ${many - sum('refused')}. Of those, none was at the speed limit for more than ${(100 * most('clamped')).toFixed(2)}% of its point-steps, and ${sum('broken')} gave a number that is not finite.`);
  console.log(`The longest pieces of work, in milliseconds: the wobble test ${most('test').toFixed(0)}, making the brains of ${N} creatures ${most('make').toFixed(0)}, and one brain tick of them ${most('slice').toFixed(0)}. The most allowed is ${MOST}.`);
  process.exitCode = long > MOST || sum('broken') || most('clamped') >= 0.01 ? 1 : 0;
}
