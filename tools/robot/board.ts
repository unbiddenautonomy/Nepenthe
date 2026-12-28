/**
 * Records the Board. It goes down the list in board-plan.ts, trains each network that has no answers yet, plays the
 * layouts with it through the room's own code, and writes one record for each network. It picks up where it stopped.
 *
 *   npm run board -w @nepenthe/robot-school                         # everything that is missing
 *   npm run board -w @nepenthe/robot-school -- --only flow-0,flow-1  # some of it
 *   npm run board -w @nepenthe/robot-school -- --part 3/14          # a fair share, as one machine of many
 *   npm run board -w @nepenthe/robot-school -- --check               # play three recorded answers again, and compare
 *
 * PYTHON names the Python that has torch. Networks other than the three that ship are kept in `.board/`, outside git.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { textFrom } from '../../packages/robot-school/core/bytes.ts';
import { episodeOf, OPENING, Run as Playing, type Actor, type Outcome } from '../../packages/robot-school/core/episode.ts';
import type { Episode } from '../../packages/robot-school/core/link.ts';
import { planner } from '../../packages/robot-school/core/planner.ts';
import { Policy, readWeights, type WeightsHead } from '../../packages/robot-school/core/policy.ts';
import { fingerprint } from '../../packages/robot-school/core/rng.ts';
import { checkingLayouts, SPEC, SPEC_HASH, type Method } from '../../packages/robot-school/core/spec.ts';
import { shove } from '../../packages/robot-school/core/task.ts';
import { inTheWay, putDown } from '../../packages/robot-school/room/hand.ts';
import { LESSON, RUNS, SHIPPED, TRAINING, type Question, type Run } from './board-plan.ts';
import { flag, shared } from './pool.ts';

/** One question and how every layout ended. The lists hold a number for each layout, as base64: how it ended (0 out of time, 1 success, 2 tipped), the move it ended at in two bytes, and the placement in 255 parts. */
export interface Score extends Question { success: number; tipped: number; placement: number; ends: string; moves: string; placed: string; prints?: string; fingerprint: string }
export interface Record_ { v: 1; spec: string; name: string; method: Method; seed: number; taught: Run['taught']; rule: string; weights: string | null; trained: WeightsHead['trained'] | null; commit: string; recorded: string; scores: Score[] }

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url)), ROOM = at('../../packages/robot-school/'), KEPT = join(ROOM, '.board');
export const recordFile = (name: string) => join(ROOM, 'board', 'records', `${name}.json`);
export const readRecord = (name: string): Record_ | null => (existsSync(recordFile(name)) ? (JSON.parse(readFileSync(recordFile(name), 'utf8')) as Record_) : null);
export const weightsFile = (name: string) => ((SHIPPED as readonly string[]).includes(name) ? join(ROOM, 'public', 'weights', `${name.split('-')[0]!}.rsw`) : join(KEPT, 'weights', `${name}.rsw`));
const same = (a: Question, b: Question) => a.set === b.set && a.lesson === b.lesson && a.steps === b.steps && a.carries === b.carries && a.shove === b.shove && (a.drop ?? 0) === (b.drop ?? 0);
export const scoreOf = (record: Record_ | null, q: Question): Score | undefined => record?.scores.find((s) => same(s, q));

/** The layouts of a question. The five planners differ in the stream their habits come from. */
export function episodeFor(run: Pick<Run, 'method' | 'seed'>, q: Question, i: number): Episode {
  const layout = q.set === 'test' ? SPEC.sets.test[0] + i : checkingLayouts(q.lesson)[i]!;
  return episodeOf({ lesson: q.lesson, layout, method: run.method, steps: q.steps, carries: q.carries, seed: run.method === 'planner' ? (layout + 1000003 * run.seed) >>> 0 : layout });
}
export const manyOf = (q: Question): number => (q.set === 'test' ? SPEC.sets.test[1] - SPEC.sets.test[0] : checkingLayouts(q.lesson).length);
/** Plays an episode. With a shove, the thing being pushed is knocked aside before a set move, and with a drop a tumbler is put in the way as the room's button does it. The episode keeps either as something a hand did. */
export function playAsked(episode: Episode, actor: Actor, { shove: far, drop }: Pick<Question, 'shove' | 'drop'>): Outcome {
  const run = new Playing(episode, () => actor);
  while (!run.over) {
    if (far && run.move === SPEC.shove.move && !episode.changes.length) { const change = shove(run.world, episode.layout, far); if (change) episode.changes.push(change); }
    if (drop && run.move === drop && !episode.changes.length) { const [x, y] = inTheWay(run.world), change = putDown(run.world, drop, { body: 'tumbler', x, y, cos: 1, sin: 0, dx: 0, dy: 0 }); if (change) episode.changes.push(change); }
    run.next();
  }
  return run.outcome();
}

interface Job { file: string | null; run: Pick<Run, 'method' | 'seed'>; question: Question; part: number }
const PARTS = availableParallelism(), actors = new Map<string, Actor>();
const actorOf = (file: string | null): Actor => { if (!file) return planner; let a = actors.get(file); if (!a) actors.set(file, a = new Policy(readWeights(readFileSync(file)), 1)); return a; };
const playPart = ({ file, run, question, part }: Job): Outcome[] => { const actor = actorOf(file), out: Outcome[] = []; for (let i = part; i < manyOf(question); i += PARTS) out.push(playAsked(episodeFor(run, question, i), actor, question)); return out; };

function scored(question: Question, ends: readonly Outcome[], prints: boolean): Score {
  const n = ends.length, moves = new Uint8Array(2 * n), view = new DataView(moves.buffer), each = new Uint8Array(4 * n), bits = new DataView(each.buffer), share = (is: (o: Outcome) => number) => Number((ends.reduce((sum, o) => sum + is(o), 0) / n).toFixed(5));
  ends.forEach((o, i) => { view.setUint16(2 * i, o.moves); bits.setUint32(4 * i, parseInt(o.fingerprint, 16)); });
  return { ...question, success: share((o) => +o.success), tipped: share((o) => +o.tipped), placement: share((o) => o.placement), ends: textFrom(Uint8Array.from(ends, (o) => (o.success ? 1 : o.tipped ? 2 : 0))), moves: textFrom(moves),
    placed: textFrom(Uint8Array.from(ends, (o) => Math.round(255 * o.placement))), ...(prints ? { prints: textFrom(each) } : {}), fingerprint: fingerprint(ends.map((o) => o.fingerprint).join()) };
}
/** Answers questions about one network, and tells each answer as soon as it is whole. */
async function answer(run: Run, questions: readonly Question[], done: (s: Score) => void): Promise<void> {
  const file = run.method === 'planner' ? null : weightsFile(run.name), parts = new Map<Question, (Outcome[] | undefined)[]>(questions.map((q) => [q, []]));
  const jobs = questions.flatMap((question) => Array.from({ length: PARTS }, (_, part): Job => ({ file, run: { method: run.method, seed: run.seed }, question, part })));
  await shared(fileURLToPath(import.meta.url), jobs, playPart, PARTS, (ends, { question, part }) => {
    const mine = parts.get(question)!; mine[part] = ends;
    if (mine.filter(Boolean).length === PARTS) done(scored(question, Array.from({ length: manyOf(question) }, (_, i) => mine[i % PARTS]![Math.floor(i / PARTS)]!), question.set === 'test' && run.seed === 0 && !question.shove && !question.drop));
  });
}

if (!isMainThread) await shared<Job, Outcome[]>('', [], playPart);

const PYTHON = process.env['PYTHON'] ?? 'python';
const command = (what: string, args: string[]) => new Promise<void>((resolve, reject) => { const child = spawn(what, args, { stdio: ['ignore', 'inherit', 'inherit'] }); child.on('error', reject); child.on('exit', (code) => (code ? reject(new Error(`${what} ${args.join(' ')} ended with ${code}.`)) : resolve())); });
const node = (tool: string, ...args: string[]) => command('node', [at(tool), ...args]);

/** The rows file for what a network learns from, made once. */
async function rowsFor(taught: NonNullable<Run['taught']>): Promise<string> {
  const folder = join(KEPT, 'rows'), out = join(folder, `${taught === 'the lesson' ? 'lesson' : taught}-${SPEC_HASH}.bin`); mkdirSync(folder, { recursive: true });
  if (existsSync(out)) return out;
  const files: string[] = [], made = async (name: string, ...args: string[]) => { const file = join(folder, name); if (!existsSync(file)) { await node('make-demos.ts', '--out', `${file}.part`, ...args); renameSync(`${file}.part`, file); } files.push(file); };
  await made(`shown-${taught === 'the lesson' ? LESSON.shown : taught}.jsonl`, '--many', String(taught === 'the lesson' ? LESSON.shown : taught));
  if (taught === 'the lesson') for (const [i, c] of LESSON.corrected.entries()) await made(`corrected-${i + 1}.jsonl`, '--many', String(c.many), '--from', String(c.from), '--lessons', c.lessons, '--carries', String(c.carries), ...(c.drops ? ['--drops'] : []), ...(c.walls ? ['--walls'] : []), '--learner', join(ROOM, 'train', 'learners', `${c.learner}.rsw`));
  await node('demos-to-rows.ts', '--out', `${out}.part`, ...files); renameSync(`${out}.part`, out);
  return out;
}
async function train(run: Run): Promise<void> {
  const file = weightsFile(run.name), rows = await rowsFor(run.taught!), full = RUNS.find((r) => r.full && r.name === `${run.name}-full`) && weightsFile(`${run.name}-full`), budget = run.taught === 'the lesson' ? TRAINING.lesson : TRAINING.count; mkdirSync(join(KEPT, 'weights'), { recursive: true });
  await command(PYTHON, [join(ROOM, 'train', 'train.py'), '--rows', rows, '--method', run.rule ?? run.method, '--seed', String(run.seed), '--steps', String(budget), '--batch', String(TRAINING.batch), '--near', String(TRAINING.near), '--out', `${file}.part`, ...(full ? ['--full', `${full}.part`] : [])]);
  renameSync(`${file}.part`, file); if (full) renameSync(`${full}.part`, full);
}

if (import.meta.main && isMainThread) {
  const only = flag('only')?.split(','), [part, parts] = (flag('part') ?? '1/1').split('/').map(Number) as [number, number];
  // A network at full precision comes out of the same training as its small twin, so the two stay together.
  const twin = (name: string) => name.replace(/-full$/, ''), names = [...new Set(RUNS.map((r) => twin(r.name)))], runs = RUNS.filter((r) => (!only || only.includes(r.name)) && names.indexOf(twin(r.name)) % parts === part - 1), lanes = Number(flag('lanes') ?? availableParallelism());
  if (process.argv.includes('--check')) {
    // The networks that ship are in git, so anybody can play their answers again.
    for (const name of SHIPPED) {
      const run = RUNS.find((r) => r.name === name)!, record = readRecord(name), question = record?.scores[0]; if (!question) throw new Error(`${name} has no record yet.`);
      await answer(run, [question], (s) => { if (s.fingerprint !== question.fingerprint) throw new Error(`${name} on lesson ${s.lesson} ended with ${s.fingerprint}, and its record says ${question.fingerprint}.`); console.log(`${name}: the same ${manyOf(s)} episodes as its record, to the bit.`); });
    }
    process.exit(0);
  }
  const missing = (run: Run) => run.questions.filter((q) => !scoreOf(readRecord(run.name), q)), waiting = runs.filter((r) => r.method !== 'planner' && !r.full && missing(r).length && !existsSync(weightsFile(r.name)));
  for (const taught of new Set(waiting.map((r) => r.taught!))) await rowsFor(taught);
  console.log(`${runs.length} networks and planners, ${runs.filter((r) => missing(r).length).length} with answers missing, ${waiting.length} to train.`);
  const queue = [...waiting]; await Promise.all(Array.from({ length: lanes }, async () => { for (let run = queue.shift(); run; run = queue.shift()) await train(run); }));
  if (process.argv.includes('--train-only')) process.exit(0);
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOM, encoding: 'utf8' }).trim(); mkdirSync(join(ROOM, 'board', 'records'), { recursive: true });
  for (const run of runs) {
    const questions = missing(run); if (!questions.length) continue;
    const bytes = run.method === 'planner' ? null : readFileSync(weightsFile(run.name)), weights = bytes && fingerprint(new Uint8Array(bytes)), before = readRecord(run.name), head = bytes && readWeights(bytes).head;
    if (before && (before.weights !== weights || before.spec !== SPEC_HASH)) throw new Error(`${run.name} has a record made with other weights or other rules. Delete board/records/${run.name}.json to record it again.`);
    const record: Record_ = before ?? { v: 1, spec: SPEC_HASH, name: run.name, method: run.method, seed: run.seed, taught: run.taught, rule: head?.method ?? 'planner', weights, trained: head?.trained ?? null, commit, recorded: flag('date') ?? new Date().toISOString().slice(0, 10), scores: [] };
    const began = process.cpuUsage();
    await answer(run, questions, (s) => {
      record.scores.push(s); record.scores.sort((a, b) => run.questions.findIndex((q) => same(q, a)) - run.questions.findIndex((q) => same(q, b)));
      const file = recordFile(run.name); writeFileSync(`${file}.part`, `${JSON.stringify(record, null, 1)}\n`); renameSync(`${file}.part`, file);
    });
    // How long the answers took, kept apart so that two recordings of one thing are the same file.
    const times = join(ROOM, 'board', 'minutes.json'), spent = existsSync(times) ? (JSON.parse(readFileSync(times, 'utf8')) as Record<string, number>) : {}; const { user, system } = process.cpuUsage(began); spent[run.name] = Number(((spent[run.name] ?? 0) + (user + system) / 6e7).toFixed(2)); writeFileSync(times, `${JSON.stringify(spent, null, 1)}\n`);
    console.log(`${run.name}: ${record.scores.filter((s) => s.set === 'test' && s.steps === 4).map((s) => `${s.lesson}${s.shove ? ` shoved ${s.shove}` : ''}${s.carries === OPENING.carries ? '' : ` carries ${s.carries}`} ${(100 * s.success).toFixed(1)}%`).slice(0, 7).join(', ')}`);
  }
}
