/**
 * Records the Board, on any machine: every run in `board/plan.ts` that has no record from this world yet. Or, with
 * `--plan bars`, the runs behind the bars, which are in `board/bars.ts`, with `--plan food` those of creatures that eat,
 * in `board/food.ts`, with `--plan course` those over hurdles and under bars, in `board/course.ts`, or with `--plan life`
 * those as built and like an animal, in `board/life.ts`.
 *   npm run board -w @nepenthe/swarm-school
 *
 * It can be stopped at any time and started again, and split across machines.
 * --plan bars      the runs behind the bars, in place of the Board's. `--plan weights` is the first part of them, which settles the weights. `--plan food` has the creatures that eat, `--plan course` those that learn on a course, and `--plan life` those as built and like an animal
 * --only text      only the groups whose name has this in it
 * --seeds n        only the first n seeds of each group
 * --part 3/18      one share of the work out of so many, all of about the same length
 * --minutes n      starts no run that it does not expect to finish in this time
 * --cores n        how many runs at once
 * --to folder      where new records go, in place of the Board's own folder. A run recorded in either is not made again
 * --check n        records n runs again that have a record, and fails if one differs. A cheap one from each part of the plan
 * --join folder    takes the records out of the folders in this one, and leaves out what is already there
 * --settle         reads the runs behind the bars, and writes each creature's own weight into `zoo/settled.json`. With `--plan food` it writes who may be made to eat into `zoo/eaters.json`, and with `--plan course` what each came to into `zoo/climbers.json`
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort } from 'node:worker_threads';
import { BAR_GROUPS, BAR_SEEDS, barGroup, BARS, good, settle, WEIGHT_GROUPS, type BarRecord } from '../../packages/swarm-school/board/bars.ts';
import { ateIn, FOOD_GROUPS, FOOD_SEEDS, foodGroup, settleEater, type FoodRecord } from '../../packages/swarm-school/board/food.ts';
import { COURSE_EVERY, COURSE_GROUPS, COURSE_SEEDS, courseGroup, examinesOf, pastIn, settleClimber, type CourseRecord } from '../../packages/swarm-school/board/course.ts';
import { LIFE_GROUPS, LIFE_SEEDS } from '../../packages/swarm-school/board/life.ts';
import { BOARD, GROUPS, SEEDS, type BoardRecord, type Group } from '../../packages/swarm-school/board/plan.ts';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { packBrain, unpackBrain } from '../../packages/swarm-school/core/brain.ts';
import { stepsIn, type Setup } from '../../packages/swarm-school/core/engine.ts';
import { COURSES, EXAM, examSteps, type Exam } from '../../packages/swarm-school/core/exam.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { HURDLES } from '../../packages/swarm-school/core/hurdles.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { PLACE, rest, runnerFor, stateSize, STEP } from '../../packages/swarm-school/core/sim.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { priceOf } from '../../packages/swarm-school/core/way.ts';
import { STOPS, worldOf } from '../../packages/swarm-school/core/world.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { crosser, examiner } from '../../packages/swarm-school/twin/examiner.ts';
import { house, likeAnAnimal } from '../../packages/swarm-school/zoo/house.ts';
import { floorName } from '../../packages/swarm-school/zoo/lesson.ts';
import { onEveryCore } from './pool.ts';
import { spec } from './record.ts';

const at = (path: string) => fileURLToPath(new URL(`../../packages/swarm-school/board/${path}`, import.meta.url));
export const PLANS: Readonly<Record<string, { home: string; groups: readonly Group[]; seeds: readonly number[] }>> = { board: { home: at('records'), groups: GROUPS, seeds: SEEDS }, weights: { home: at('bars'), groups: WEIGHT_GROUPS, seeds: BAR_SEEDS }, bars: { home: at('bars'), groups: BAR_GROUPS, seeds: BAR_SEEDS }, food: { home: at('food'), groups: FOOD_GROUPS, seeds: FOOD_SEEDS }, course: { home: at('course'), groups: COURSE_GROUPS, seeds: COURSE_SEEDS }, life: { home: at('life'), groups: LIFE_GROUPS, seeds: LIFE_SEEDS } };
const flat = groundOf({ kind: 'flat' }), lanes = compiled().module, twin = () => new CpuEngine({ lanes, brief: true });
interface Job { group: Group; seed: number; bars: boolean }
type Kept = BoardRecord | BarRecord | FoodRecord | CourseRecord;
const short = (n: number) => Number(n.toFixed(3));
/** Creature-steps, at most, those of the exams with them. A champion on a course walks about ten heights of each kind. */
const cost = ({ group: g }: Job) => (g.n * stepsIn(g, g.generations) + (g.sees ? (20 * COURSES.exam * COURSES.starts * HURDLES.lesson.steps) / COURSE_EVERY : EXAM.starts * examSteps({ eats: g.eats ?? false }))) * (g.generations * (g.sees ? 1.5 : 1) + (g.floors ? BOARD.floors.length * (BOARD.relearn + 1) : 0)) * (g.untilPassed ? 0.4 : 1);

/** The share of a creature's points that the world's speed limit holds, over one test. */
function clamped({ group: g }: Job, brain: Float32Array): number {
  const frame = frameOf(g.body), state = new Float32Array(stateSize(frame, 1)); let held = 0;
  const after = () => { for (let p = 0, o = 0; p < frame.points; p++, o += PLACE) if (Math.max(Math.abs(state[o + 2]!), Math.abs(state[o + 3]!)) >= SPEC.world.topSpeed) held++; };
  rest(frame, state, 0); runnerFor(frame, flat, g.brain, { after }, { ...STEP, limits: g.limits })(brain, state, 0, 0, SPEC.world.episode);
  return Number((held / frame.points / SPEC.world.episode).toFixed(5));
}
const stamp = (from: number) => ({ node: process.versions.node, on: process.env['GITHUB_ACTIONS'] ? 'github' : 'by hand', seconds: Math.round((performance.now() - from) / 1000) });
const round = ({ upright, lengths }: Exam): Exam => ({ upright, lengths: short(lengths) });
/** A run behind the bars leaves its last champion's exam and gait, and nothing of the way there. */
async function behindBars({ group: g, seed }: Job): Promise<BarRecord> {
  const from = performance.now(), frame = frameOf(g.body), { middle, reached, generations } = await train(twin(), { body: g.body, ground: flat, brain: g.brain, method: g.method, n: g.n, seed, limits: g.limits }, { generations: g.generations, examine: examiner(frame, g.brain, lanes) });
  const { falls: _, ended: __, ...exact } = gaitOf(frame, worldOf(flat, g.limits), g.brain, middle), gait = Object.fromEntries(Object.entries(exact).map(([k, v]) => [k, v === null ? null : short(v)])) as BarRecord['gait'], numbers = { reached, exam: round(generations.at(-1)!.exam!), gait };
  return { v: 2, spec: spec(), group: g.id, seed, ...numbers, hash: fingerprint(JSON.stringify(numbers) + fingerprint(middle)), ...stamp(from) };
}
/** A lesson with food leaves the exams on the way there, and at the end one with a blindfold and one with a smaller brain, and the price of the way to food. */
async function withFood({ group: g, seed }: Job): Promise<FoodRecord> {
  const from = performance.now(), frame = frameOf(g.body, [], true), examine = examiner(frame, g.brain, lanes), world = worldOf(flat, g.limits), shares = (exam: Exam) => ateIn(exam).map(short) as FoodRecord['blind'];
  const { middle, reached, generations } = await train(twin(), { body: g.body, ground: flat, brain: g.brain, method: g.method, n: g.n, seed, limits: g.limits, eats: true }, { generations: g.generations, examine }), all = generations.map((one) => shares(one.exam!));
  const numbers = { ahead: all.map(([ahead]) => ahead), behind: all.map(([, behind]) => behind), reached, upright: generations.at(-1)!.exam!.upright, blind: shares(examine(middle, world, true)), eight: shares(examine(unpackBrain(packBrain(middle, frame)), world)), price: priceOf(frame, world, g.brain, middle).map((n) => (n === null ? null : short(n))) as FoodRecord['price'] };
  return { v: 2, spec: spec({ eats: true }), group: g.id, seed, ...numbers, hash: fingerprint(JSON.stringify(numbers) + fingerprint(middle)), ...stamp(from) };
}
/** One on a course leaves how high it climbed and how low it ducked on the way there, and at the end once more with its eyes shut and with a smaller brain. Then the swarm goes back to where the course began, and learns on with nothing in its way. */
async function onCourse({ group: g, seed }: Job): Promise<CourseRecord> {
  const from = performance.now(), frame = frameOf(g.body, [], false, true), { exam: examine, tries } = crosser(frame, g.brain, lanes), heights = (exam: Exam) => pastIn(exam).map(short) as CourseRecord['shut'];
  const setup: Setup = { body: g.body, ground: flat, brain: g.brain, method: g.method, n: g.n, seed, limits: g.limits, sees: true }, { walks } = HURDLES.lesson; let walker: Float32Array | null = null;
  const { middle, reached, generations } = await train(twin(), setup, { generations: g.generations, examine, examines: examinesOf(g.generations), tries, keeps: (after) => after === walks, checkpoint: (after, brain) => { if (after === walks) walker = brain; } }), all = generations.filter((one) => one.exam).map((one) => heights(one.exam!)), level = generations.at(-1)!.level!, world = worldOf(flat, g.limits, null, level);
  const numbers = { climbs: all.map(([climbs]) => climbs), ducks: all.map(([, ducks]) => ducks), reached, level: [level.up, level.under] as CourseRecord['level'], shut: heights(examine(middle, world, true)), eight: heights(examine(unpackBrain(packBrain(middle, frame)), world)), walked: heights(examine((await train(twin(), setup, { generations: g.generations, from: { generation: walks, middle: walker! } })).middle, worldOf(flat, g.limits))) };
  return { v: 2, spec: spec({ sees: true }), group: g.id, seed, ...numbers, hash: fingerprint(JSON.stringify(numbers) + fingerprint(middle)), ...stamp(from) };
}
async function run(job: Job): Promise<Kept> {
  if (job.group.eats) return withFood(job);
  if (job.group.sees) return onCourse(job);
  if (job.bars) return behindBars(job);
  const { group: g, seed } = job, from = performance.now(), frame = frameOf(g.body), examine = examiner(frame, g.brain, lanes), setup: Setup = { body: g.body, ground: flat, brain: g.brain, method: g.method, n: g.n, seed, limits: g.limits };
  const { generations, reached, middle } = await train(twin(), setup, { generations: g.generations, examine, untilPassed: g.untilPassed });
  const numbers: Pick<BoardRecord, 'champion' | 'median' | 'lengths' | 'upright' | 'reached' | 'clamped' | 'eight' | 'floors'> = { champion: generations.map((one) => short(one.champion)), median: generations.map((one) => short(one.median)), lengths: generations.map((one) => short(one.exam!.lengths)), upright: generations.map((one) => one.exam!.upright), reached, clamped: clamped(job, middle) };
  if (g.floors) {
    numbers.eight = round(examine(unpackBrain(packBrain(middle, frame)), worldOf(flat, g.limits))); numbers.floors = {};
    for (const floor of BOARD.floors) {
      const ground = groundOf(floor), on = await train(twin(), { ...setup, ground }, { generations: g.generations + BOARD.relearn, examine, from: { generation: g.generations, middle } });
      numbers.floors[floorName(floor)] = [short(examine(middle, worldOf(ground, g.limits)).lengths), ...on.generations.map((one) => short(one.exam!.lengths))];
    }
  }
  return { v: 2, spec: spec(), group: g.id, seed, ...numbers, hash: fingerprint(JSON.stringify(numbers) + fingerprint(middle)), ...stamp(from) };
}

export const readRecords = <T extends Kept = BoardRecord>(folder = PLANS['board']!.home): T[] => (existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as T)) : []);
/** One file a group, one line a seed, in order. So the same records always make the same files. Each is written beside and then renamed, so that a stopped recording never leaves half a file. */
function writeRecords(folder: string, records: readonly Kept[]): void {
  mkdirSync(folder, { recursive: true });
  for (const id of new Set(records.map((r) => r.group))) { const file = join(folder, `${id}.jsonl`); writeFileSync(`${file}.part`, records.filter((r) => r.group === id).sort((a, b) => a.seed - b.seed).map((r) => `${JSON.stringify(r)}\n`).join('')); renameSync(`${file}.part`, file); }
}
const key = (r: { group: string; seed: number }) => `${r.group} ${r.seed}`;

if (!isMainThread) parentPort!.on('message', async ({ at, job }: { at: number; job: Job }) => parentPort!.postMessage({ at, result: await run(job) }));
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({ options: { plan: { type: 'string', default: 'board' }, only: { type: 'string', default: '' }, seeds: { type: 'string', default: '1000' }, part: { type: 'string', default: '1/1' }, minutes: { type: 'string', default: '100000' }, cores: { type: 'string', default: String(availableParallelism()) }, to: { type: 'string' }, check: { type: 'string' }, join: { type: 'string' }, settle: { type: 'boolean' } } });
  const plan = PLANS[o.plan]; if (!plan) throw new Error(`There is no plan called ${o.plan}.`);
  const { home, groups, seeds } = plan, to = o.to ?? home, began = performance.now(), minutes = () => (performance.now() - began) / 60_000, now = spec({ eats: o.plan === 'food', sees: o.plan === 'course' }), kept = readRecords<Kept>(to).filter((r) => r.spec === now), cores = Number(o.cores);
  const jobs: Job[] = groups.filter((g) => g.id.includes(o.only)).flatMap((group) => seeds.slice(0, Number(o.seeds)).map((seed) => ({ group, seed, bars: home === PLANS['bars']!.home || home === PLANS['life']!.home })));
  if (o.settle && (o.plan === 'food' || o.plan === 'course')) {
    const food = o.plan === 'food', lines = house.map(({ id }) => { const has = kept.filter((r) => r.group === (food ? foodGroup : courseGroup)(id)).length, one = food ? settleEater(kept as FoodRecord[], id) : settleClimber(kept as CourseRecord[], id); if (has !== seeds.length) throw new Error(`${id} has ${has} of ${seeds.length} runs.`); console.log(`${id.padEnd(9)} ${'good' in one ? `${one.good} of ${one.of} swarms find their food.${one.suits ? '' : ' That is not enough.'}` : `climbs ${one.climbs} of its height and ducks to ${one.ducks}`}`); return `  ${JSON.stringify(id)}: ${JSON.stringify(one)}`; });
    writeFileSync(at(`../zoo/${food ? 'eaters' : 'climbers'}.json`), `{\n${lines.join(',\n')}\n}\n`);
  } else if (o.settle) {
    const records = kept as BarRecord[], lines = house.map(({ id }) => { const own = settle(records, id); console.log(`${id.padEnd(9)} weight ${own.weight}, where ${own.good} of ${BARS.seeds} swarms made a good walker.${own.suits ? '' : ' That is not enough.'} At each weight: ${STOPS.weight.map((weight) => `${weight}: ${good(records, barGroup(id, { ...likeAnAnimal(id), weight }))}`).join(', ')}`); return `  ${JSON.stringify(id)}: ${JSON.stringify(own)}`; });
    writeFileSync(at('../zoo/settled.json'), `{\n${lines.join(',\n')}\n}\n`);
  } else if (o.join) {
    const have = new Map(kept.map((r) => [key(r), r]));
    for (const folder of readdirSync(o.join, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(o.join!, d.name))) for (const r of readRecords<Kept>(folder)) if (r.spec === now) { const was = have.get(key(r)); if (was && was.hash !== r.hash) throw new Error(`Two records of ${key(r)} differ.`); have.set(key(r), was ?? r); }
    writeRecords(to, [...have.values()]); console.log(`${have.size} of ${groups.length * seeds.length} runs are recorded.`);
  } else if (o.check) {
    const had = new Map(kept.map((r) => [key(r), r])), known = jobs.filter((j) => had.has(key({ group: j.group.id, seed: j.seed }))), kinds = new Map<string, Job[]>();
    for (const j of known.filter((k) => !k.group.floors)) { const kind = `${j.group.method} ${j.group.brain} ${j.group.untilPassed}`; kinds.set(kind, [...(kinds.get(kind) ?? []), j]); }
    // Another day checks other runs, so that in time every record has been made twice.
    const day = Math.floor(Date.now() / 86_400_000), picked = [...kinds.values()].map((of) => { const least = Math.min(...of.map(cost)), cheap = of.filter((j) => cost(j) === least); return cheap[day % cheap.length]!; }).sort((a, b) => cost(a) - cost(b)).slice(0, Number(o.check));
    let wrong = 0;
    await onEveryCore<Job, Kept>(new URL(import.meta.url), picked, (r) => { const was = had.get(key(r))!, same = was.hash === r.hash; if (!same) wrong++; console.log(`${same ? 'pass' : 'FAIL'}  ${key(r)}: ${r.hash}, made on Node ${r.node} in ${r.seconds} seconds. The record says ${was.hash}, on Node ${was.node}, ${was.on}.`); }, cores);
    console.log(picked.length ? `${picked.length - wrong} of ${picked.length} runs came out as they were recorded.` : 'Nothing is recorded yet, so there is nothing to check.'); process.exitCode = wrong ? 1 : 0;
  } else {
    const have = new Set([...kept, ...readRecords<Kept>(home).filter((r) => r.spec === now)].map(key)), [part, parts] = o.part.split('/').map(Number) as [number, number];
    // The longest runs first, dealt out like cards, so that every part takes about as long.
    const mine = jobs.sort((a, b) => cost(b) - cost(a) || (a.group.id < b.group.id ? -1 : 1) || a.seed - b.seed).filter((_, i) => { const round = Math.floor(i / parts), seat = i % parts; return (round % 2 ? parts - 1 - seat : seat) === part - 1; }), todo = mine.filter((j) => !have.has(key({ group: j.group.id, seed: j.seed })));
    console.log(`${mine.length - todo.length} of ${mine.length} runs are already recorded.`);
    let rate = 5e6, done = 0; const fits = (j: Job) => minutes() + cost(j) / rate / 60 < Number(o.minutes);
    await onEveryCore<Job, Kept>(new URL(import.meta.url), todo, (r, j) => {
      rate = Math.min(rate * 1.2, Math.max(rate * 0.8, cost(j) / Math.max(1, r.seconds))); kept.push(r); writeRecords(to, kept.filter((k) => k.group === r.group));
      console.log(`${minutes().toFixed(1)} min  ${++done} of ${todo.length}  ${key(r)}  ${r.reached ? `passes at generation ${r.reached}` : 'never passes'}  ${r.hash}`);
    }, cores, fits);
    const left = todo.length - done; console.log(left ? `${left} runs are left. Start it again to go on.` : 'Every run is recorded.');
  }
}
