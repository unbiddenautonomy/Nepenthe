/**
 * Teaches creatures that nobody chose: bodies drawn at random as a visitor might draw them, and plain tangles. It tells
 * how many of them come to walk, and what became of the others.
 *   npm run drawn -w @nepenthe/swarm-school                    # 40 animals and 20 tangles, into results/drawn.json
 *   npm run drawn -w @nepenthe/swarm-school -- --animals 8 --tangles 0 --from 100
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import { frameOf, type Body } from '../../packages/swarm-school/core/body.ts';
import { firstBrain } from '../../packages/swarm-school/core/brain.ts';
import { MAIN, worldIn, type Setup } from '../../packages/swarm-school/core/engine.ts';
import { passes } from '../../packages/swarm-school/core/exam.ts';
import { feetOf, gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { MARK, marksAt, rest, runnerFor, stateSize } from '../../packages/swarm-school/core/sim.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { wobble } from '../../packages/swarm-school/core/wobble.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { randomAnimal, randomBody } from '../../packages/swarm-school/scripts/random-body.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { examiner } from '../../packages/swarm-school/twin/examiner.ts';
import { LESSON } from '../../packages/swarm-school/zoo/lesson.ts';
import { onEveryCore } from './pool.ts';
import { spec } from './record.ts';

interface Job { made: 'animal' | 'tangle'; seed: number }
export interface Drawn extends Job {
  feet: number; /** Seconds that it stays up with muscles that do nothing, of the 8 of a test. */ stands: number;
  /** The exam of its last champion, and how many of the last twenty champions passed theirs. */
  upright: number; lengths: number; pace: number; good: boolean; steady: number;
  /** How its champion walks: the Froude number, the energy per distance, and the share of the time with no foot down. */
  froude: number; cost: number | null; air: number;
}
const flat = groundOf({ kind: 'flat' }), { episode, tick, dt } = SPEC.world, lanes = compiled().module, short = (n: number) => Number(n.toFixed(3)), bodyOf = ({ made, seed }: Job): Body => (made === 'animal' ? randomAnimal(seed) : randomBody(seed));

/** A brain of nothing but zeros pulls no muscle. */
function standsFor(body: Body): number {
  const frame = frameOf(body), state = new Float32Array(stateSize(frame, 1)), run = runnerFor(frame, flat, 'network'), still = firstBrain('network', frame, 1, 0); rest(frame, state, 0);
  for (let at = 0; at < episode; at += tick) { run(still, state, 0, at, tick); if (state[marksAt(frame) + MARK.over]) return short(at * dt); }
  return episode * dt;
}
async function teach(job: Job): Promise<Drawn> {
  const body = bodyOf(job), frame = frameOf(body), examine = examiner(frame, 'network', lanes), setup: Setup = { body, ground: flat, brain: 'network', method: MAIN, n: LESSON.n, seed: 1 }, world = worldIn(setup), last = LESSON.generations - 20; let steady = 0;
  const { middle } = await train(new CpuEngine({ lanes, brief: true }), setup, { generations: LESSON.generations, checkpoint: (g, m) => { if (g > last && passes(examine(m, world))) steady++; }, keeps: (g) => g > last });
  const exam = examine(middle, world), { froude, cost, air } = gaitOf(frame, world, 'network', middle);
  return { ...job, feet: feetOf(frame).length, stands: standsFor(body), upright: exam.upright, lengths: short(exam.lengths), pace: short(exam.pace), good: passes(exam), steady, froude: short(froude), cost: cost === null ? null : short(cost), air: short(air) };
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await teach(job) }));
else {
  const { values: o } = parseArgs({ options: { animals: { type: 'string', default: '40' }, tangles: { type: 'string', default: '20' }, from: { type: 'string', default: '1' }, dry: { type: 'boolean', default: false } } }), all: Drawn[] = [];
  // The room does not take a body that shakes itself apart, so neither does this. The next one stands in for it.
  const jobs = (made: Job['made'], many: number): Job[] => { const found: Job[] = []; for (let seed = Number(o.from); found.length < many; seed++) if (wobble(bodyOf({ made, seed })).ok) found.push({ made, seed }); return found; };
  const from = performance.now(); await onEveryCore<Job, Drawn>(new URL(import.meta.url), [...jobs('animal', Number(o.animals)), ...jobs('tangle', Number(o.tangles))], (d) => { all.push(d); console.log(`${((performance.now() - from) / 60_000).toFixed(1)} min  ${d.made} ${d.seed}: ${d.good ? 'walks' : 'no'}, up on ${d.upright}, ${(100 * d.pace).toFixed(0)}% of the pace, ${d.steady} of 20 steady. ${d.feet} feet, stands ${d.stands} s, Froude ${d.froude}, energy ${d.cost}, air ${d.air}`); });
  all.sort((a, b) => a.made.localeCompare(b.made) || a.seed - b.seed);
  for (const made of ['animal', 'tangle'] as const) { const of = all.filter((d) => d.made === made), count = (some: Drawn[]) => `${some.filter((d) => d.good).length} of ${some.length}`; console.log(`${made}s: ${count(of)} walk. Of those that stand by themselves ${count(of.filter((d) => d.stands >= episode * dt))}, of those that do not ${count(of.filter((d) => d.stands < episode * dt))}`); }
  if (!o.dry) writeFileSync(new URL('results/drawn.json', import.meta.url), `${JSON.stringify({ spec: spec(), n: LESSON.n, generations: LESSON.generations, drawn: all }, null, 1)}\n`);
}
