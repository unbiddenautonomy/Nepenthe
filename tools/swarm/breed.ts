/**
 * Evolves bodies on every core, and records the runs behind the wall. A run is kept as its seed and what each lesson
 * came to, because the bodies follow from that. Stop it and start it as you like.
 *   npm run breed -w @nepenthe/swarm-school                    # three runs of 2,000 bodies. The best of each kind is taught again
 *   npm run breed -w @nepenthe/swarm-school -- --random        # three more with as many bodies that are all random tangles, to see what evolution adds
 *   npm run breed -w @nepenthe/swarm-school -- --wall          # writes the middle one of the three into `zoo/wall.json`, which the room opens with
 *   npm run breed -w @nepenthe/swarm-school -- --check 6       # teaches six recorded bodies again and compares
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { packBrain } from '../../packages/swarm-school/core/brain.ts';
import type { Setup } from '../../packages/swarm-school/core/engine.ts';
import { passes } from '../../packages/swarm-school/core/exam.ts';
import { writeLink } from '../../packages/swarm-school/core/link.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { raise, type Raised } from '../../packages/swarm-school/twin/raise.ts';
import { BREED, Breeding, breedText, goodAgain, KINDS, lessonFor, seedAgain, seedOf, walks, worthOf, type Again, type Against, type BreedRecord, type Grade, type StoredWall } from '../../packages/swarm-school/zoo/breed.ts';

/** What stands behind the wall. */
export const RUNS = { seeds: [1, 2, 3], bodies: 2000 } as const;
const home = new URL('../../packages/swarm-school/board/breeds/', import.meta.url), fileOf = (seed: number, random = false) => fileURLToPath(new URL(`${random ? 'random' : 'run'}-${seed}.json`, home)), spec = fingerprint(breedText()), wall = fileURLToPath(new URL('../../packages/swarm-school/zoo/wall.json', import.meta.url));
export const readRun = (seed: number, random = false): BreedRecord | null => (existsSync(fileOf(seed, random)) ? (JSON.parse(readFileSync(fileOf(seed, random), 'utf8')) as BreedRecord) : null);

/** How far the best of a kind goes for its size, in the middle of the lessons it had again. A kind that no body came to has nothing. */
function sizesOf(record: BreedRecord): Map<string, number> {
  const run = Breeding.from(record); return new Map([...run.places].map(([kind, at]) => { const { lengths } = record.again.find((a) => a.at === at)!; return [kind, worthOf(run.made[at]!, { upright: 0, lengths: middleOf(lengths) })]; }));
}
const middleOf = (all: readonly number[]) => { const some = [...all].sort((a, b) => a - b), half = some.length >> 1; return some.length % 2 ? some[half]! : (some[half - 1]! + some[half]!) / 2; };
/** The recorded run whose wall is neither the best nor the worst of the three, by how far its bodies go for their size. */
export function middleRun(): number {
  const all = RUNS.seeds.map((seed) => { const run = Breeding.from(readRun(seed)!); return { seed, sum: [...run.places.values()].reduce((sum, at) => sum + worthOf(run.made[at]!, run.grades[at]!), 0) }; }); return all.sort((a, b) => a.sum - b.sum)[all.length >> 1]!.seed;
}
/** What evolution adds: each recorded run against as many random bodies with the same seed, place by place. */
export function added(): Against {
  const each = RUNS.seeds.flatMap((seed) => { const grown = sizesOf(readRun(seed)!), found = sizesOf(readRun(seed, true)!); return KINDS.map((kind) => ({ grown: grown.get(kind) ?? 0, found: found.get(kind) ?? 0 })); });
  const good = (random: boolean) => RUNS.seeds.map((seed) => Breeding.from(readRun(seed, random)!)).map((run) => run.grades.filter((g, i) => walks(run.made[i]!, g!)).length / run.made.length);
  return { places: each.length, further: each.filter((e) => e.grown > e.found).length, times: Math.round(100 * middleOf(each.map((e) => (e.found ? e.grown / e.found : Infinity)))) / 100, good: Math.round(100 * middleOf(good(false))) / 100, goodRandom: Math.round(100 * middleOf(good(true))) / 100 };
}

/** Threads that each teach one body at a time. */
class Threads {
  #free: Worker[]; #all: Worker[]; #waiting: ((one: Worker) => void)[] = [];
  constructor(cores: number) { this.#all = Array.from({ length: cores }, () => new Worker(new URL(import.meta.url))); this.#free = [...this.#all]; }
  async teach(setup: Setup): Promise<Raised> {
    const one = this.#free.pop() ?? (await new Promise<Worker>((go) => this.#waiting.push(go)));
    const raised = await new Promise<Raised>((done, fail) => { one.once('message', (told: Raised) => { one.off('error', fail); done(told); }); one.once('error', fail); one.postMessage(setup); });
    const next = this.#waiting.shift(); if (next) next(one); else this.#free.push(one); return raised;
  }
  end(): void { for (const one of this.#all) void one.terminate(); }
}
const say = ({ made, told, places, walking }: Breeding, from: number) => console.log(`${((performance.now() - from) / 60_000).toFixed(1)} min  ${told} of ${made.length} bodies taught, ${places.size} places taken, ${walking} by a good walker`);

/** One whole run, then a second look at the best of each kind. */
async function record(seed: number, bodies: number, threads: Threads, cores: number, random: boolean, save: (r: BreedRecord) => void): Promise<void> {
  const was = readRun(seed, random), known = was?.spec === spec ? was : null, all = random ? { tangles: bodies } : {}, run = new Breeding(seed, all.tangles), from = performance.now(), spent = known?.seconds ?? 0, again: Again[] = known?.upright.length === bodies ? [...known.again] : [], struck: number[] = [];
  const now = (): BreedRecord => {
    // Lessons end in any order, and a file holds them up to the first that has not.
    const open = run.grades.indexOf(null), grades = run.grades.slice(0, open < 0 ? undefined : open) as Grade[], kept = { seed, ...all, upright: grades.map((g) => g.upright), lengths: grades.map((g) => g.lengths), struck };
    return { v: 1, spec, ...kept, again, hash: fingerprint(JSON.stringify([kept, again])), node: process.versions.node, on: process.env['GITHUB_ACTIONS'] ? 'github' : 'by hand', seconds: spent + Math.round((performance.now() - from) / 1000) };
  };
  known?.upright.slice(0, bodies).forEach((upright, i) => { run.next(); run.tell(i, { upright, lengths: known.lengths[i]! }); });
  const going = new Set<Promise<void>>();
  while (run.told < bodies) {
    while (going.size < cores && run.made.length < bodies) {
      const child = run.next(); if (!child) break;
      const one: Promise<void> = threads.teach(lessonFor(child, seedOf(seed, child.at))).then(({ exam }) => { run.tell(child.at, exam); going.delete(one); if (run.told % 100 === 0) { say(run, from); save(now()); } }); going.add(one);
    }
    await Promise.race(going);
  }
  save(now());
  for (let left = [...run.places.values()]; left.length; ) {
    // Of each kind the best is taught again, and where it only had luck the next best has its turn. A kind that has no good walker at all keeps its best, and the wall says that it falls over.
    await Promise.all(left.filter((at) => !again.some((a) => a.at === at)).map(async (at) => { const all = await Promise.all(Array.from({ length: BREED.again.lessons }, (_, k) => threads.teach(lessonFor(run.made[at]!, seedAgain(seed, at, k))))); again.push({ at, upright: all.map(({ exam }) => exam.upright), lengths: all.map(({ exam }) => Math.round(1000 * exam.lengths) / 1000) }); }));
    const poor = left.filter((at) => goodAgain(run.made[at]!, again.find((a) => a.at === at)!) < BREED.again.good && walks(run.made[at]!, run.grades[at]!)); for (const at of poor) { struck.push(at); run.strike(at); }
    left = poor.map((at) => run.places.get(run.made[at]!.kind)).filter((at) => at !== undefined); again.sort((a, b) => a.at - b.at); save(now());
  }
  say(run, from); console.log(`${random ? 'Random run' : 'Run'} ${seed}: ${again.length} bodies were taught again. ${struck.length} of them only had luck.`);
}

if (!isMainThread) { const lanes = compiled().module; parentPort!.on('message', async (setup: Setup) => parentPort!.postMessage(await raise(setup, BREED.lesson.generations, lanes))); }
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({ options: { seeds: { type: 'string', default: RUNS.seeds.join(',') }, bodies: { type: 'string', default: String(RUNS.bodies) }, cores: { type: 'string', default: String(availableParallelism()) }, random: { type: 'boolean', default: false }, wall: { type: 'boolean', default: false }, check: { type: 'string' } } });
  const threads = new Threads(Number(o.cores)); mkdirSync(home, { recursive: true });
  try {
    if (o.wall) {
      const { seed, upright, lengths, struck } = readRun(middleRun())!, run = Breeding.from({ seed, upright, lengths, struck });
      const places = await Promise.all([...run.places.values()].sort((a, b) => a - b).map(async (at) => {
        const setup = lessonFor(run.made[at]!, seedOf(seed, at)), { exam, brain } = await threads.teach(setup), frame = frameOf(setup.body), { limits } = setup; if (exam.upright !== upright[at] || Math.round(1000 * exam.lengths) / 1000 !== lengths[at] || !passes(exam)) throw new Error(`Body ${at} came to something else than its record says.`);
        return { at, link: writeLink({ floor: { kind: 'flat' }, points: setup.body.points, springs: setup.body.springs, brain: { kind: 'network', ...packBrain(brain!, frame) }, ...(limits ? { limits } : {}) }) };
      }));
      const stored: StoredWall = { v: 1, spec, recorded: new Date().toISOString().slice(0, 10), seed, upright, lengths, struck, against: added(), places };
      writeFileSync(wall, `${JSON.stringify(stored)}\n`); console.log(`The wall shows run ${seed}, with ${places.length} places.`);
    } else if (o.check) {
      let wrong = 0;
      for (const seed of RUNS.seeds) {
        const { upright, lengths, struck } = readRun(seed)!, run = Breeding.from({ seed, upright, lengths, struck }), day = Math.floor(Date.now() / 86_400_000), some = Array.from({ length: Number(o.check) }, (_, k) => (day * 7919 + k * 331) % upright.length);
        await Promise.all(some.map(async (at) => { const { exam } = await threads.teach(lessonFor(run.made[at]!, seedOf(seed, at))), same = exam.upright === upright[at] && Math.round(1000 * exam.lengths) / 1000 === lengths[at]; if (!same) wrong++; console.log(`${same ? 'pass' : 'FAIL'}  run ${seed}, body ${at}: ${exam.upright} and ${exam.lengths.toFixed(3)}`); }));
      }
      process.exitCode = wrong ? 1 : 0;
    } else for (const seed of o.seeds.split(',').map(Number)) await record(seed, Number(o.bodies), threads, Number(o.cores), o.random, (r) => { const file = fileOf(seed, o.random); writeFileSync(`${file}.part`, `${JSON.stringify(r)}\n`); renameSync(`${file}.part`, file); });
  } finally { threads.end(); }
}
