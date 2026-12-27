/**
 * Trains swarms on the CPU twin, one run to a core, and prints a table of what became of them.
 *   npm run learn -w @nepenthe/swarm-school -- --bodies dog,kite --seeds 4
 *
 * --bodies all | ids     --seeds how many, from 1     --n swarm size         --generations the most a run may take
 * --method es|ars|random --brain network|one-layer|no-metronome              --floor flat|tilt|steps|gap|ice
 * --full keeps going after half the swarm walks       --keep a folder for the records. A run already in it is skipped
 * --save a file for the table
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import type { BrainKind } from '../../packages/swarm-school/core/brain.ts';
import type { Method } from '../../packages/swarm-school/core/engine.ts';
import type { FloorKind } from '../../packages/swarm-school/core/ground.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { jobName, record, spec, type Job, type RunRecord } from './record.ts';

/** The zoo's rule: half the swarm walks within 100 generations in at least 18 of 20 seeds. */
export const QUALIFIES = { seeds: 20, atLeast: 18, within: 100 } as const;

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await record(job) }));
else {
  const { values: o } = parseArgs({ options: {
    bodies: { type: 'string', default: 'all' }, seeds: { type: 'string', default: '20' }, n: { type: 'string', default: '1024' }, generations: { type: 'string', default: '100' },
    method: { type: 'string', default: 'es' }, brain: { type: 'string', default: 'network' }, floor: { type: 'string', default: 'flat' }, full: { type: 'boolean', default: false }, keep: { type: 'string' }, save: { type: 'string' },
  } });
  const bodies = o.bodies === 'all' ? candidates : o.bodies.split(',').map((id) => { const body = candidates.find((b) => b.id === id); if (!body) throw new Error(`There is no body called ${id}.`); return body; });
  const jobs: Job[] = Array.from({ length: Number(o.seeds) }, (_, i) => bodies.map((body) => ({ body, floor: { kind: o.floor as FloorKind }, brain: o.brain as BrainKind, method: o.method as Method, n: Number(o.n), seed: i + 1, generations: Number(o.generations), untilHalfWalks: !o.full, checkpoints: false }))).flat();
  const records: RunRecord[] = [], file = (j: Job) => join(o.keep!, `${jobName(j)}.json`), todo: Job[] = [];
  if (o.keep) mkdirSync(o.keep, { recursive: true });
  for (const job of jobs) {
    const kept = o.keep && existsSync(file(job)) ? (JSON.parse(readFileSync(file(job), 'utf8')) as RunRecord) : null;
    if (kept?.spec === spec()) records.push(kept); else todo.push(job);
  }
  if (records.length) console.log(`${records.length} of ${jobs.length} runs are already recorded.`);
  await onEveryCore<Job, RunRecord>(new URL(import.meta.url), todo, (r, job) => {
    records.push(r);
    // Written beside and then renamed, so that a stopped recording never leaves half a record.
    if (o.keep) { writeFileSync(`${file(job)}.part`, JSON.stringify(r)); renameSync(`${file(job)}.part`, file(job)); }
  });
  console.log(`${o.method}, ${o.brain}, ${o.floor}, ${o.n} creatures, at most ${o.generations} generations`);
  console.log('body      points muscles  walked   generation at which half the swarm walked, seed by seed');
  const table: { body: string; walked: number; qualifies: boolean; reached: (number | null)[]; ended: string[] }[] = [];
  for (const body of bodies) {
    const mine = records.filter((r) => r.body === body.id).sort((a, b) => a.seed - b.seed), walked = mine.filter((r) => r.reached !== null && r.reached <= QUALIFIES.within).length;
    const verdict = mine.length < QUALIFIES.seeds ? '' : walked >= QUALIFIES.atLeast ? '  qualifies' : '  does not qualify';
    console.log(`${body.id.padEnd(10)}${String(body.points.length).padEnd(7)}${String(body.springs.filter((s) => s[2]).length).padEnd(9)}${`${walked}/${mine.length}`.padEnd(9)}${mine.map((r) => r.reached ?? `never (${r.median.at(-1)!.toFixed(1)})`).join(' ')}${verdict}`);
    table.push({ body: body.id, walked, qualifies: mine.length >= QUALIFIES.seeds && walked >= QUALIFIES.atLeast, reached: mine.map((r) => r.reached), ended: mine.map((r) => r.ended) });
  }
  // `ended` is a fingerprint of each run's last middle brain, so that another machine can see whether it got the same run.
  if (o.save) writeFileSync(o.save, `{ "v": 1, "spec": "${spec()}", "method": "${o.method}", "brain": "${o.brain}", "floor": "${o.floor}", "n": ${Number(o.n)}, "seeds": ${Number(o.seeds)}, "generations": ${Number(o.generations)}, "bodies": [\n${table.map((t) => `  ${JSON.stringify(t)}`).join(',\n')}\n] }\n`);
}
