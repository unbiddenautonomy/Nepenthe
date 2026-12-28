/**
 * Records the house creatures. The first swarm that ends with a good walker gives a creature's lesson and its champion,
 * which is stored as the link that a visitor would share. Last it measures how each champion moves, which the room says before anything has run.
 *   npm run zoo -w @nepenthe/swarm-school -- --bodies dog
 *
 * --bodies house | all | ids. `house` is the six in the zoo, and `all` is every body ever drawn for it
 * --kinds free,animal,lame,food,course. What the creatures live under. Only the dog has a lame one, one with food, and one with hurdles and bars
 * --to a folder to write to instead of the zoo
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { championGait } from './gaits.ts';
import { packBrain, unpackBrain } from '../../packages/swarm-school/core/brain.ts';
import { floatsToText } from '../../packages/swarm-school/core/bytes.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { writeLink } from '../../packages/swarm-school/core/link.ts';
import { EXAM, passes, type Exam } from '../../packages/swarm-school/core/exam.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { worldAt } from '../../packages/swarm-school/core/world.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { stepsIn } from '../../packages/swarm-school/core/engine.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { crosser, examiner } from '../../packages/swarm-school/twin/examiner.ts';
import { BARS } from '../../packages/swarm-school/board/bars.ts';
import type { Champion } from '../../packages/swarm-school/zoo/champions.ts';
import { EVERY_FLOOR, floorName, HUNGRY, HURDLED, KINDS, laid, LAME, LESSON, lessonId, recordedOf, proofOf, setupOf, worldsOf, type Kind, type StoredLesson, type StoredLevel } from '../../packages/swarm-school/zoo/lesson.ts';
import { candidates } from './candidates.ts';
import { onEveryCore } from './pool.ts';
import { spec } from './record.ts';

interface Job { body: Body; kind: Kind; recorded: string }
interface Kept { lesson: StoredLesson; champion: Champion }
const short = (n: number) => Number(n.toFixed(4)), lanes = compiled().module, twin = () => new CpuEngine({ lanes, brief: true });

async function teach({ body, kind, recorded }: Job): Promise<Kept> {
  const { n } = LESSON, eats = kind === 'food', sees = kind === 'course', { generations, shows } = kind === 'lame' ? LAME : eats ? HUNGRY : sees ? HURDLED : LESSON, frame = frameOf(body, [], eats, sees), setup = (seed: number) => ({ ...setupOf(body, seed), eats, sees, ...worlds[0]! }), kept = new Map<number, Float32Array>(), stored = worldsOf(body, kind), worlds = laid(stored, groundOf({ kind: 'flat' })), examine = examiner(frame, 'network', lanes), tries = sees ? { tries: crosser(frame, 'network', lanes).tries } : {};
  // The lame one is judged before its foot goes, so its lesson is the sound one's, and then goes on.
  const learn = (seed: number) => train(twin(), { ...setup(seed), n }, { generations, examine, ...tries, changes: worlds, keeps: (g) => shows.some((s) => s === g + 1), checkpoint: (g, middle) => kept.set(g, middle) });
  let seed = 1, run = await learn(seed); const judged = (kind === 'lame' ? LESSON.generations : generations) - 1;
  while (!passes(run.generations[judged]!.exam!)) { if (seed === BARS.seeds) throw new Error(`No swarm of the ${body.name.toLowerCase()} passes its exam.`); run = await learn(++seed); }
  const middles = shows.map((g) => kept.get(g - 1)!), engine = twin(), proofs: Record<string, string[]> = {};
  await engine.setup(setup(seed));
  const play = async (middle: Float32Array, g: number) => { engine.setMiddle(middle); engine.perturb(g); engine.reset(); engine.step(stepsIn({ eats, sees }, g)); return engine.scores(); };
  const levels = run.generations.flatMap(({ generation, level }, i): StoredLevel[] => { const was = run.generations[i - 1]?.level; return level && (was?.up !== level.up || was.under !== level.under) ? [{ from: generation, up: level.up, under: level.under }] : []; });
  // A course stands on the flat.
  for (const floor of sees ? EVERY_FLOOR.slice(0, 1) : EVERY_FLOOR) {
    const here = laid(stored, groundOf(floor), levels); proofs[floorName(floor)] = [];
    for (const [i, g] of shows.entries()) { engine.setWorld(worldAt(here, g)!); proofs[floorName(floor)]!.push(proofOf(await play(middles[i]!, g))); }
  }
  const last = laid(stored, groundOf({ kind: 'flat' }), levels).at(-1)!, { limits, pull } = last; engine.setWorld(last);
  // Creature 0 of a swarm is its middle brain, unchanged.
  const small = packBrain(run.middle, frame), exam = (e: Exam): Exam => ({ upright: e.upright, lengths: short(e.lengths), ...(e.ate ? { ate: e.ate } : {}), ...(e.past ? { past: e.past } : {}) }), walks = async (brain: Float32Array) => Number((await play(brain, 1))[0]!.toFixed(2)), list = (k: 'champion' | 'median' | 'best' | 'walking') => run.generations.map((g) => short(g[k]));
  return {
    lesson: { v: 2, spec: spec({ eats, sees }), recorded, body: body.id, n, seed, champion: list('champion'), median: list('median'), best: list('best'), walking: list('walking'), lengths: run.generations.map((g) => short(g.exam!.lengths)), upright: run.generations.map((g) => g.exam!.upright), ...(eats ? { ahead: run.generations.map((g) => short(g.exam!.ate!.ahead)), behind: run.generations.map((g) => short(g.exam!.ate!.behind)) } : {}), ...(sees ? { climbs: run.generations.map((g) => short(g.exam!.past!.climbs)), ducks: run.generations.map((g) => short(g.exam!.past!.ducks)), levels } : {}), reached: run.reached, ...(kind === 'free' ? {} : { worlds: stored, shows: [...shows] }), middles: middles.map(floatsToText), proofs },
    champion: { spec: spec(), n, generations, seed, lengths: await walks(run.middle), lengthsIn8Bits: await walks(unpackBrain(small)), exam: exam(examine(unpackBrain(small), last)), link: writeLink({ floor: { kind: 'flat' }, points: body.points, springs: body.springs, brain: { kind: 'network', ...small }, limits, pull, eats, sees }) },
  };
}

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await teach(job) }));
else {
  const { values: o } = parseArgs({ options: { bodies: { type: 'string', default: 'house' }, kinds: { type: 'string', default: KINDS.join() }, to: { type: 'string', default: fileURLToPath(new URL('../../packages/swarm-school/zoo', import.meta.url)) } } });
  const { house } = await import('../../packages/swarm-school/zoo/house.ts'), bodies = o.bodies === 'house' ? house : o.bodies === 'all' ? candidates : candidates.filter((b) => o.bodies.split(',').includes(b.id));
  const file = join(o.to, 'champions.json'), champions: Record<string, Champion> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}, recorded = new Date().toISOString().slice(0, 10);
  mkdirSync(join(o.to, 'lessons'), { recursive: true });
  await onEveryCore<Job, Kept>(new URL(import.meta.url), KINDS.filter((kind) => o.kinds.split(',').includes(kind)).flatMap((kind) => bodies.filter((b) => kind === 'lame' ? b.id === LAME.id : kind === 'food' ? b.id === HUNGRY.id : kind !== 'course' || b.id === HURDLED.id).map((body) => ({ body, kind, recorded }))), ({ lesson, champion }, { body, kind }) => {
    const name = lessonId(body.id, kind); if (kind === 'free' || kind === 'animal') champions[name] = champion;
    // One with bones has a champion of the room as built, for a race there, and no lesson of it.
    const text = JSON.stringify(lesson); if (recordedOf(body.id).includes(kind)) writeFileSync(join(o.to, 'lessons', `${name}.json`), `${text}\n`);
    console.log(`${name.padEnd(14)} seed ${lesson.seed}, it passes at generation ${lesson.reached}. The champion goes ${champion.lengths} body lengths in the test, and ${champion.lengthsIn8Bits} in 8 bits. In the exam it stays up on ${champion.exam.upright} of ${EXAM.starts} starts and goes ${champion.exam.lengths.toFixed(1)}.${champion.exam.ate ? ` It takes ${(100 * champion.exam.ate.ahead).toFixed(0)}% of the food ahead and ${(100 * champion.exam.ate.behind).toFixed(0)}% of that behind.` : ''}${champion.exam.past ? ` It climbs ${champion.exam.past.climbs.toFixed(2)} and ducks to ${champion.exam.past.ducks.toFixed(2)} of its height.` : ''} The lesson has ${(text.length / 1000).toFixed(0)} KB.`);
    writeFileSync(file, `{\n${Object.entries(champions).sort().map(([id, c]) => `  ${JSON.stringify(id)}: ${JSON.stringify(c)}`).join(',\n')}\n}\n`);
  });
  const gaits = Object.entries(champions).sort().map(([name, { link }]) => { const gait = championGait(link); return `  ${JSON.stringify(name)}: ${JSON.stringify(gait)}`; });
  writeFileSync(join(o.to, 'gaits.json'), `{\n${gaits.join(',\n')}\n}\n`);
}
