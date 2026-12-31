/**
 * Teaches a creature to walk on flat ground, puts the swarm on each other floor, and lets it learn on.
 *   npm run floors -w @nepenthe/swarm-school -- --bodies hound,kite --seeds 4
 *
 * --bodies all | ids     --seeds how many, from 1     --n swarm size
 * --before generations on flat ground                 --after generations on the other floor
 */
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { MAIN } from '../../packages/swarm-school/core/engine.ts';
import { groundOf, type Floor } from '../../packages/swarm-school/core/ground.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { floorName, LESSON } from '../../packages/swarm-school/zoo/lesson.ts';

/** The five floors that the plan's Board scores a flat champion on, and the two steepest that a visitor can set. */
const OTHERS: readonly Floor[] = [{ kind: 'tilt', degrees: 5 }, { kind: 'tilt', degrees: -5 }, { kind: 'steps' }, { kind: 'gap' }, { kind: 'ice' }, { kind: 'tilt', degrees: 10 }, { kind: 'tilt', degrees: -10 }];
const { module: lanes } = compiled(), twin = () => new CpuEngine({ lanes });
interface Job { body: Body; seed: number; n: number; before: number; after: number }
interface Row { floor: string; champion: number[]; walking: number[] }

async function learnOn({ body, seed, n, before, after }: Job): Promise<Row[]> {
  const setup = { body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: MAIN, n, seed } as const, first = await train(twin(), setup, { generations: before }), rows: Row[] = [];
  for (const floor of [{ kind: 'flat' } as const, ...OTHERS]) {
    const { generations } = await train(twin(), { ...setup, ground: groundOf(floor) }, { generations: before + after, from: { generation: before, middle: first.middle } });
    rows.push({ floor: floorName(floor), champion: generations.map((g) => g.champion), walking: generations.map((g) => g.walking) });
  }
  return rows;
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await learnOn(job) }));
else {
  const { values: o } = parseArgs({ options: { bodies: { type: 'string', default: 'hound,kite,stool,arch' }, seeds: { type: 'string', default: '2' }, n: { type: 'string', default: String(LESSON.n) }, before: { type: 'string', default: String(LESSON.generations) }, after: { type: 'string', default: '20' } } });
  const bodies = o.bodies === 'all' ? candidates : candidates.filter((b) => o.bodies.split(',').includes(b.id)), mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length;
  const jobs: Job[] = bodies.flatMap((body) => Array.from({ length: Number(o.seeds) }, (_, i) => ({ body, seed: i + 1, n: Number(o.n), before: Number(o.before), after: Number(o.after) }))), found = new Map<string, Row[][]>();
  await onEveryCore<Job, Row[]>(new URL(import.meta.url), jobs, (rows, { body }) => { found.set(body.id, [...(found.get(body.id) ?? []), rows]); });
  console.log(`${o.n} creatures, ${o.before} generations on flat ground, then ${o.after} on each floor. Means of ${o.seeds} seeds`);
  console.log('body     floor     champion, in body lengths    share of the swarm that walks');
  console.log('                   at once  after learning on    at once  after learning on');
  for (const [body, runs] of found) runs[0]!.forEach(({ floor }, f) => {
    const at = (what: 'champion' | 'walking', which: number) => mean(runs.map((rows) => rows[f]![what].at(which)!)), share = (x: number) => `${Math.round(100 * x)}%`;
    console.log(`${(f ? '' : body).padEnd(9)}${floor.padEnd(10)}${at('champion', 0).toFixed(1).padStart(7)}${at('champion', -1).toFixed(1).padStart(19)}${share(at('walking', 0)).padStart(12)}${share(at('walking', -1)).padStart(19)}`);
  });
}
