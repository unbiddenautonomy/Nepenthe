/**
 * Trains swarms on the CPU twin, one run to a core, and prints a table of what became of them.
 *   npm run learn -w @nepenthe/swarm-school -- --bodies dog,kite --seeds 4
 *
 * --bodies all | ids     --seeds how many, from 1     --n swarm size         --generations the most a run may take
 * --method ars|es|random --brain network|one-layer|no-metronome              --floor flat|tilt|steps|gap|ice
 * --limits energy=1,weight=24,shoves     what ends a creature's run. A leading number and a colon, as in 40:weight=24, make it
 *   hold from that generation on, and a space goes before the next one. What a later one leaves out stays as it was
 * --full keeps going after the champion passes         --keep a folder for the records. A run already in it is skipped
 * --save a file for the table
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import { BARS, limitsName } from '../../packages/swarm-school/board/bars.ts';
import type { BrainKind } from '../../packages/swarm-school/core/brain.ts';
import { MAIN, type Method } from '../../packages/swarm-school/core/engine.ts';
import { passes } from '../../packages/swarm-school/core/exam.ts';
import type { FloorKind } from '../../packages/swarm-school/core/ground.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { HOME, TURNS, type Dials, type Limits } from '../../packages/swarm-school/core/world.ts';
import { LESSON } from '../../packages/swarm-school/zoo/lesson.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { jobName, record, spec, type Job, type RunRecord } from './record.ts';

/** The zoo's rule: at least 16 of 20 swarms make a good walker. */
export const QUALIFIES = { seeds: BARS.seeds, atLeast: 16 } as const;

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await record(job) }));
else {
  const { values: o } = parseArgs({ options: {
    bodies: { type: 'string', default: 'all' }, seeds: { type: 'string', default: '20' }, n: { type: 'string', default: String(LESSON.n) }, generations: { type: 'string', default: String(LESSON.generations) },
    method: { type: 'string', default: MAIN }, brain: { type: 'string', default: 'network' }, floor: { type: 'string', default: 'flat' }, limits: { type: 'string' }, full: { type: 'boolean', default: false }, keep: { type: 'string' }, save: { type: 'string' },
  } });
  const bodies = o.bodies === 'all' ? candidates : o.bodies.split(',').map((id) => { const body = candidates.find((b) => b.id === id); if (!body) throw new Error(`There is no body called ${id}.`); return body; });
  let now: Limits = HOME;
  const limits = o.limits?.split(' ').map((one) => {
    const [, from = '1', list] = /^(?:(\d+):)?(.*)$/.exec(one)!, set = Object.fromEntries(list!.split(',').map((part) => part.split('='))) as Record<string, string | undefined>;
    for (const name of Object.keys(set)) if (!(name in HOME)) throw new Error(`There is no limit called ${name}.`);
    const number = (name: Exclude<keyof Limits, 'shoves' | 'energy'>) => Number(set[name] ?? now[name]);
    now = { ...Object.fromEntries(TURNS.map((dial) => [dial, number(dial)])) as Record<keyof Dials, number>, energy: set['energy'] ? (set['energy'] === 'endless' ? null : Number(set['energy'])) : now.energy, weight: number('weight'), fragility: number('fragility') as Limits['fragility'], air: number('air'), joints: number('joints'), grip: number('grip'), shoves: 'shoves' in set ? set['shoves'] !== 'off' : now.shoves };
    return { from: Number(from), ...now };
  });
  const jobs: Job[] = Array.from({ length: Number(o.seeds) }, (_, i) => bodies.map((body) => ({ body, floor: { kind: o.floor as FloorKind }, brain: o.brain as BrainKind, method: o.method as Method, n: Number(o.n), seed: i + 1, generations: Number(o.generations), ...(o.full ? {} : { until: 'passes' as const }), checkpoints: false, ...(limits ? { limits } : {}) }))).flat();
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
  console.log(`${o.method}, ${o.brain}, ${o.floor}, ${o.n} creatures, at most ${o.generations} generations${limits ? `. Limits: ${limits.map((l) => `${limitsName(l)} from ${l.from}`).join(', ')}` : ''}`);
  console.log('body      points muscles  good     generation that left a good walker, seed by seed');
  const table: { body: string; good: number; qualifies: boolean; reached: (number | null)[]; ended: string[] }[] = [];
  for (const body of bodies) {
    const mine = records.filter((r) => r.body === body.id).sort((a, b) => a.seed - b.seed), good = mine.filter((r) => passes(r.exam)).length;
    const verdict = mine.length < QUALIFIES.seeds ? '' : good >= QUALIFIES.atLeast ? '  qualifies' : '  does not qualify';
    console.log(`${body.id.padEnd(10)}${String(body.points.length).padEnd(7)}${String(body.springs.filter((s) => s[2]).length).padEnd(9)}${`${good}/${mine.length}`.padEnd(9)}${mine.map((r) => r.reached ?? `never (${r.exam.upright} up, ${r.exam.lengths.toFixed(1)})`).join(' ')}${verdict}`);
    // Under limits a swarm is not asked to walk but to get far before its run ends, so what counts is where its champion got and how.
    for (const { seed, gait } of mine) if (gait) console.log(`          seed ${seed}: ${gait.score.toFixed(2)} body lengths in ${(gait.steps * SPEC.world.dt).toFixed(1)} s, ${Math.round(100 * gait.air)}% in the air, energy ${gait.cost?.toFixed(2) ?? '-'}, jolts ${gait.jolt.toFixed(1)}, tilt ${gait.tilt.toFixed(0)}`);
    table.push({ body: body.id, good, qualifies: mine.length >= QUALIFIES.seeds && good >= QUALIFIES.atLeast, reached: mine.map((r) => r.reached), ended: mine.map((r) => r.ended) });
  }
  // `ended` is a fingerprint of each run's last middle brain, so that another machine can see whether it got the same run.
  if (o.save) writeFileSync(o.save, `{ "v": 1, "spec": "${spec()}", "method": "${o.method}", "brain": "${o.brain}", "floor": "${o.floor}", "n": ${Number(o.n)}, "seeds": ${Number(o.seeds)}, "generations": ${Number(o.generations)}, "bodies": [\n${table.map((t) => `  ${JSON.stringify(t)}`).join(',\n')}\n] }\n`);
}
