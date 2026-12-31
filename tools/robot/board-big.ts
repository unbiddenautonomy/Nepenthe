/**
 * Scores the room's own networks and the planner on the big tables and the puzzles, on the same locked layouts for
 * each, through the room's own code. It writes how every layout ended to `board/big.json`. A network whose answers
 * are there already is not asked again.
 *
 *   npm run board-big -w @nepenthe/robot-school             # all of it, more than an hour on four cores
 *   npm run board-big -w @nepenthe/robot-school -- --again  # the same, with every network and the planner asked again
 *   npm run board-big -w @nepenthe/robot-school -- --check  # plays a few of them again, and compares
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { bytesFrom, textFrom } from '../../packages/robot-school/core/bytes.ts';
import { isBig, PROBLEMS, type Outcome, type Problem } from '../../packages/robot-school/core/feast/game.ts';
import { drive } from '../../packages/robot-school/core/feast/planner.ts';
import { FEAST_HASH, FeastPolicy, readFeast } from '../../packages/robot-school/core/feast/policy.ts';
import { episodeOf, play, type Driver } from '../../packages/robot-school/core/feast/run.ts';
import { fingerprint } from '../../packages/robot-school/core/rng.ts';
import { METHODS, SPEC, type Method } from '../../packages/robot-school/core/spec.ts';
import { flag, shared } from './pool.ts';

/** How many of the locked layouts each problem is played on. The bigger the table, the more there is on each. */
export const LAYOUTS: Partial<Record<Problem, number>> = { E: 200, F: 100, G: 50, H: 200, I: 200, J: 200, K: 200, L: 200, M: 100 };
export const BIG = PROBLEMS.filter(isBig);
/** How every layout ended: a 1 for success, how many outlines were filled, how many tumblers fell, the last move in two bytes and the fingerprint in four. All as base64. */
export interface Ends { ends: string; done: string; tipped: string; moves: string; prints: string }
export interface BigRecord { v: 1; spec: string; recorded: string; commit: string; weights: Partial<Record<Method, string>>; minutes: number; of: Partial<Record<Problem, number>>; answers: Partial<Record<Problem, Record<Method, Ends>>> }
const at = (path: string) => fileURLToPath(new URL(`../../packages/robot-school/${path}`, import.meta.url));
export const bigFile = at('board/big.json'), bigWeights = (m: Method): string => at(`public/weights/feast-${m}.rsw`);
export const readBig = (): BigRecord | null => (existsSync(bigFile) ? (JSON.parse(readFileSync(bigFile, 'utf8')) as BigRecord) : null);

const drivers = new Map<Method, Driver>();
function driver(m: Method): Driver { let d = drivers.get(m); if (!d) drivers.set(m, d = m === 'planner' ? drive : new FeastPolicy(readFeast(readFileSync(bigWeights(m))), 1)); return d; }
interface Job { problem: Problem; method: Method; i: number }
const one = ({ problem, method, i }: Job): Outcome => play(episodeOf({ problem, layout: SPEC.sets.test[0] + i, method }), driver(method));

const asked = isMainThread && process.argv[1] === fileURLToPath(import.meta.url), check = process.argv.includes('--check'), problems = (flag('problems')?.split(',') ?? BIG) as Problem[];
if (!isMainThread) await shared<Job, Outcome>('', [], one);
if (asked) {
  const was = readBig(), prints = Object.fromEntries(METHODS.filter((m) => m !== 'planner').map((m) => [m, fingerprint(new Uint8Array(readFileSync(bigWeights(m))))])) as Partial<Record<Method, string>>;
  const kept = !check && was?.spec === FEAST_HASH && problems.length === BIG.length && !process.argv.includes('--again') ? was : null, methods = METHODS.filter((m) => !kept || kept.weights[m] !== prints[m]);
  const jobs = methods.flatMap((method) => problems.flatMap((problem) => Array.from({ length: check ? 2 : LAYOUTS[problem]! }, (_, i): Job => ({ problem, method, i })))), began = process.cpuUsage(), all = await shared(fileURLToPath(import.meta.url), jobs, one), { user, system } = process.cpuUsage(began);
  const ofOne = (problem: Problem, method: Method) => all.filter((_, k) => jobs[k]!.problem === problem && jobs[k]!.method === method);
  if (check) {
    if (!was || was.spec !== FEAST_HASH) throw new Error('There is no record for these rules yet.');
    for (const [k, { problem, method, i }] of jobs.entries()) { const b = bytesFrom(was.answers[problem]![method].prints)!, then = Array.from(b.subarray(4 * i, 4 * i + 4), (v) => v.toString(16).padStart(2, '0')).join(''); if (then !== all[k]!.fingerprint) throw new Error(`${method} on ${problem}, layout ${i + 1}, ended with ${all[k]!.fingerprint}, and its record says ${then}.`); }
    console.log(`The same ${jobs.length} episodes on big tables and puzzles as their record, to the bit.`);
  } else {
    const ends = (o: Outcome[]): Ends => { const moves = new Uint8Array(2 * o.length), prints = new Uint8Array(4 * o.length), m = new DataView(moves.buffer), p = new DataView(prints.buffer); o.forEach((x, i) => { m.setUint16(2 * i, x.moves); p.setUint32(4 * i, parseInt(x.fingerprint, 16)); }); const list = (f: (x: Outcome) => number) => textFrom(Uint8Array.from(o, f)); return { ends: list((x) => +x.success), done: list((x) => x.done), tipped: list((x) => x.tipped), moves: textFrom(moves), prints: textFrom(prints) }; };
    const record: BigRecord = { v: 1, spec: FEAST_HASH, recorded: flag('date') ?? new Date().toISOString().slice(0, 10), commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: at(''), encoding: 'utf8' }).trim(), weights: prints, minutes: Number(((user + system) / 6e7 + (kept?.minutes ?? 0)).toFixed(1)),
      of: kept?.of ?? Object.fromEntries(problems.map((p) => [p, ofOne(p, 'planner')[0]!.of])), answers: Object.fromEntries(problems.map((p) => [p, Object.fromEntries(METHODS.map((m) => [m, methods.includes(m) ? ends(ofOne(p, m)) : kept!.answers[p]![m]]))])) as BigRecord['answers'] };
    writeFileSync(flag('out') ?? bigFile, `${JSON.stringify(record, null, 1)}\n`);
    const share = (o: Outcome[], f: (x: Outcome) => number) => `${((100 * o.reduce((s, x) => s + f(x), 0)) / o.length).toFixed(0)}%`;
    for (const p of problems) console.log(p, methods.map((m) => { const o = ofOne(p, m); return `${m} ${share(o, (x) => +x.success)} whole, ${share(o, (x) => x.placement)} of things, ${(o.reduce((s, x) => s + x.tipped, 0) / o.length).toFixed(2)} tipped`; }).join(' | '));
  }
}
