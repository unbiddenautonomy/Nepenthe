/**
 * Records the house creatures. One training run gives a creature's lesson and its champion, which is stored as the
 * link that a visitor would share.
 *   npm run zoo -w @nepenthe/swarm-school -- --bodies dog
 *
 * --bodies house | all | ids. `house` is the six in the zoo, and `all` is every body ever drawn for it
 * --to a folder to write to instead of the zoo
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { packBrain, unpackBrain } from '../../packages/swarm-school/core/brain.ts';
import { floatsToText } from '../../packages/swarm-school/core/bytes.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { writeLink } from '../../packages/swarm-school/core/link.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { worldOf } from '../../packages/swarm-school/core/world.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import type { Champion } from '../../packages/swarm-school/zoo/champions.ts';
import { EVERY_FLOOR, floorName, LESSON, proofOf, setupOf, type StoredLesson } from '../../packages/swarm-school/zoo/lesson.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { spec } from './record.ts';

interface Job { body: Body; recorded: string }
interface Kept { lesson: StoredLesson; champion: Champion }
const short = (n: number) => Number(n.toFixed(4));

async function teach({ body, recorded }: Job): Promise<Kept> {
  const { n, seed, generations, shows } = LESSON, kept = new Map<number, Float32Array>();
  const run = await train(new CpuEngine(), { ...setupOf(body, seed), n }, { generations, keeps: (g) => shows.some((s) => s === g + 1), checkpoint: (g, middle) => kept.set(g, middle) });
  const middles = shows.map((g) => kept.get(g - 1)!), engine = new CpuEngine(), proofs: Record<string, string[]> = {};
  await engine.setup(setupOf(body, seed));
  const play = async (middle: Float32Array, g: number) => { engine.setMiddle(middle); engine.perturb(g); engine.reset(); engine.step(SPEC.world.episode); return engine.scores(); };
  for (const floor of EVERY_FLOOR) {
    engine.setWorld(worldOf(groundOf(floor))); proofs[floorName(floor)] = [];
    for (const [i, g] of shows.entries()) proofs[floorName(floor)]!.push(proofOf(await play(middles[i]!, g)));
  }
  engine.setWorld(worldOf(groundOf({ kind: 'flat' })));
  // Creature 0 of a swarm is its middle brain, unchanged.
  const small = packBrain(run.middle), walks = async (brain: Float32Array) => Number((await play(brain, 1))[0]!.toFixed(2)), list = (k: 'champion' | 'median' | 'best' | 'walking') => run.generations.map((g) => short(g[k]));
  return {
    lesson: { v: 1, spec: spec(), recorded, body: body.id, n, seed, champion: list('champion'), median: list('median'), best: list('best'), walking: list('walking'), reached: run.reached, middles: middles.map(floatsToText), proofs },
    champion: { spec: spec(), n, generations, seed, lengths: await walks(run.middle), lengthsIn8Bits: await walks(unpackBrain(small)), link: writeLink({ floor: { kind: 'flat' }, points: body.points, springs: body.springs, brain: { kind: 'network', ...small } }) },
  };
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await teach(job) }));
else {
  const { values: o } = parseArgs({ options: { bodies: { type: 'string', default: 'house' }, to: { type: 'string', default: fileURLToPath(new URL('../../packages/swarm-school/zoo', import.meta.url)) } } });
  const { house } = await import('../../packages/swarm-school/zoo/house.ts'), bodies = o.bodies === 'house' ? house : o.bodies === 'all' ? candidates : candidates.filter((b) => o.bodies.split(',').includes(b.id));
  const file = join(o.to, 'champions.json'), champions: Record<string, Champion> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}, recorded = new Date().toISOString().slice(0, 10);
  mkdirSync(join(o.to, 'lessons'), { recursive: true });
  await onEveryCore<Job, Kept>(new URL(import.meta.url), bodies.map((body) => ({ body, recorded })), ({ lesson, champion }, { body }) => {
    champions[body.id] = champion;
    const text = JSON.stringify(lesson); writeFileSync(join(o.to, 'lessons', `${body.id}.json`), `${text}\n`);
    console.log(`${body.id.padEnd(8)} half the swarm walked at generation ${lesson.reached}. The champion goes ${champion.lengths} body lengths, and ${champion.lengthsIn8Bits} in 8 bits. The lesson has ${(text.length / 1000).toFixed(0)} KB.`);
    writeFileSync(file, `{\n${Object.entries(champions).sort().map(([id, c]) => `  ${JSON.stringify(id)}: ${JSON.stringify(c)}`).join(',\n')}\n}\n`);
  });
}
