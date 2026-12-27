/**
 * Trains a house creature and stores its champion as the link that a visitor would share.
 *   npm run champion -w @nepenthe/swarm-school -- --bodies dog
 *
 * --bodies all | ids     --n swarm size     --generations how many     --seed
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { packBrain, unpackBrain } from '../../packages/swarm-school/core/brain.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { writeLink } from '../../packages/swarm-school/core/link.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import type { Champion } from '../../packages/swarm-school/zoo/champions.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { spec } from './record.ts';

const FILE = new URL('../../packages/swarm-school/zoo/champions.json', import.meta.url);
interface Job { body: Body; n: number; generations: number; seed: number }

async function crown({ body, n, generations, seed }: Job): Promise<Champion> {
  const setup = { body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: 'es', n, seed } as const, { middle } = await train(new CpuEngine(), setup, { generations }), small = packBrain(middle);
  /** Body lengths in one episode. Creature 0 of a swarm is its middle brain. */
  const walk = async (brain: Float32Array) => { const engine = new CpuEngine(); await engine.setup({ ...setup, n: 4 }); engine.setMiddle(brain); engine.perturb(1); engine.reset(); engine.step(1000); return Number((await engine.scores())[0]!.toFixed(2)); };
  return { spec: spec(), n, generations, seed, lengths: await walk(middle), lengthsIn8Bits: await walk(unpackBrain(small)), link: writeLink({ floor: { kind: 'flat' }, points: body.points, springs: body.springs, brain: { kind: 'network', ...small } }) };
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await crown(job) }));
else {
  const { values: o } = parseArgs({ options: { bodies: { type: 'string', default: 'dog' }, n: { type: 'string', default: '1024' }, generations: { type: 'string', default: '40' }, seed: { type: 'string', default: '1' } } });
  const bodies = o.bodies === 'all' ? candidates : candidates.filter((b) => o.bodies.split(',').includes(b.id)), kept: Record<string, Champion> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  await onEveryCore<Job, Champion>(new URL(import.meta.url), bodies.map((body) => ({ body, n: Number(o.n), generations: Number(o.generations), seed: Number(o.seed) })), (c, { body }) => {
    kept[body.id] = c; console.log(`${body.id.padEnd(8)} ${c.lengths} body lengths, and ${c.lengthsIn8Bits} with its brain in 8 bits. The link has ${c.link.length} characters.`);
  });
  writeFileSync(FILE, `{\n${Object.entries(kept).sort().map(([id, c]) => `  ${JSON.stringify(id)}: ${JSON.stringify(c)}`).join(',\n')}\n}\n`);
}
