/**
 * Works out everything that the Board, the Card and the Ledger show from the records, the weights and the shipped
 * code, and writes the one file that the page loads. No number on those panels comes from anywhere else.
 *
 *   npm run board-page -w @nepenthe/robot-school
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bytesFrom } from '../../packages/robot-school/core/bytes.ts';
import { COMMITS, OPENING, play, type Actor } from '../../packages/robot-school/core/episode.ts';
import { writeLink } from '../../packages/robot-school/core/link.ts';
import { readWeights } from '../../packages/robot-school/core/policy.ts';
import { sideOf } from '../../packages/robot-school/core/sides.ts';
import { LESSONS, METHODS, SPEC, SPEC_HASH, STEPS, type Lesson, type Method } from '../../packages/robot-school/core/spec.ts';
import { interval } from '../../packages/robot-school/core/stats.ts';
import { bigWeights, BIG, readBig } from './board-big.ts';
import { FEAST_HASH, readFeast } from '../../packages/robot-school/core/feast/policy.ts';
import { SEEN } from '../../packages/robot-school/core/feast/observe.ts';
import { NAMES } from '../../packages/robot-school/room/names.ts';
import type { Bar, BoardFile, CardFile, Kept, LedgerFile, Row } from '../../packages/robot-school/room/panels/types.ts';
import { headOn, headOnEpisode } from '../../packages/robot-school/scripts/head-on.ts';
import { shipped } from '../../packages/robot-school/scripts/golden.ts';
import { episodeFor, readRecord, scoreOf, weightsFile, type Score } from './board.ts';
import { COUNTS, DROP, RUNS, SEEDS, SHIPPED, TRAINING, type Question, type Run } from './board-plan.ts';

const room = (path: string) => fileURLToPath(new URL(`../../packages/robot-school/${path}`, import.meta.url));
const ask = (some: Partial<Question> = {}): Question => ({ set: 'test', lesson: 'D', ...OPENING, shove: 0, ...some });
const records = new Map(RUNS.map((r) => [r.name, readRecord(r.name)]));
/** The answers of every seed of one kind of network, to one question. */
function answers(names: readonly string[], q: Question): Score[] {
  return names.map((name) => { const record = records.get(name), s = scoreOf(record ?? null, q); if (!s || record!.spec !== SPEC_HASH) throw new Error(`${name} has not answered lesson ${q.lesson} at ${q.steps} steps, ${q.carries} moves and a shove of ${q.shove}. Run npm run board.`); return s; });
}
const ends = (s: Score, is: number) => Uint8Array.from(bytesFrom(s.ends)!, (e) => +(e === is)), short = (v: number) => Number(v.toFixed(4));
const bar = (scores: readonly Score[], of: (s: Score) => ArrayLike<number>): Bar => { const rows = scores.map(of), i = interval(rows); return { mean: short(i.mean), low: short(i.low), high: short(i.high), dots: rows.map((r) => short(Array.from(r).reduce((a, b) => a + b, 0) / r.length)) }; };
const success = (scores: readonly Score[]) => bar(scores, (s) => ends(s, 1));
const seedsOf = (kind: string, many = SEEDS) => Array.from({ length: many }, (_, i) => `${kind}-${i}`);
const row = (method: Method, q: Question): Row => { const s = answers(seedsOf(method), q); return { method, ...success(s), tipped: bar(s, (x) => ends(x, 2)).mean, placement: bar(s, (x) => Array.from(bytesFrom(x.placed)!, (b) => b / 255)) }; };
const each = <T,>(make: (l: Lesson) => T) => Object.fromEntries(LESSONS.map((l) => [l, make(l)])) as Record<Lesson, T>;

const wins = each((lesson) => METHODS.map((m) => row(m, ask({ lesson }))));
/** The same layouts for both, so the luck of the layouts falls on both alike. */
const ahead = LESSONS.flatMap((lesson) => (['diffusion', 'regression', 'planner'] as const).map((than) => { const q = ask({ lesson }), a = answers(seedsOf('flow'), q).map((s) => ends(s, 1)), b = answers(seedsOf(than), q).map((s) => ends(s, 1)), by = interval(a.map((r, i) => Array.from(r, (v, k) => v - b[i]![k]!))); return { lesson, than, by: { mean: short(by.mean), low: short(by.low), high: short(by.high) } }; }));

const MISSES = 12, LEARNED = ['flow', 'diffusion', 'regression'] as const, actors: Record<(typeof LEARNED)[number], Actor> = { flow: shipped('flow'), diffusion: shipped('diffusion'), regression: shipped('regression') };
/** The full trays that a method misses on the most seeds, of those that the shipped network misses too, so that the link shows it. */
function misses(method: Method): Kept[] {
  const s = answers(seedsOf(method), ask()), missed = s.map((x) => ends(x, 1)), first = bytesFrom(s[0]!.ends)!, moves = bytesFrom(s[0]!.moves)!, run: Pick<Run, 'method' | 'seed'> = { method, seed: 0 };
  return Array.from({ length: SPEC.sets.test[1] - SPEC.sets.test[0] }, (_, i) => ({ i, many: missed.filter((m) => !m[i]).length })).filter(({ i }) => first[i] !== 1).sort((a, b) => b.many - a.many || a.i - b.i).slice(0, MISSES).map(({ i, many }) => ({
    link: writeLink(episodeFor(run, ask(), i)), layout: i + 1, says: `${first[i] === 2 ? `Tips the tumbler at move ${(moves[2 * i]! << 8) | moves[2 * i + 1]!}` : 'Runs out of time'}. ${many} of ${SEEDS} ${method === 'planner' ? 'tries miss' : 'networks miss'} it.` }));
}
/** The head-on layouts, played by each of the three that ship, planning before every move and committing as Diffusion Policy does. */
function forks(): BoardFile['forks'] {
  const layouts = 200, { plans, outputs, candidates, carries } = SPEC.policy, tipped = LEARNED.map((method) => ({ method, often: 0, long: 0 })), kept: Kept[] = []; let split = 0;
  for (let i = 0; i < layouts; i++) {
    const { world: w, from, to, block, layout } = headOn(i), long = LEARNED.map((method) => { const e = headOnEpisode(i, { method, carries }); return { e, o: play(e, actors[method]) }; });
    tipped.forEach((t, k) => { if (long[k]!.o.tipped) t.long++; if (play(headOnEpisode(i, { method: t.method }), actors[t.method]).tipped) t.often++; });
    const first = long.find(({ o }) => o.tipped);
    if (first && long.some(({ o }) => o.success)) kept.push({ link: writeLink(first.e), layout, says: long.map(({ e, o }) => `${NAMES[e.method]} ${o.tipped ? `tips the tumbler at move ${o.moves}` : o.success ? `finishes at move ${o.moves}` : 'runs out of time'}.`).join(' ') });
    const { fan: all } = actors.flow.plan(w, w, { seed: layout, move: 0, steps: OPENING.steps, candidates }), sides = { left: 0, right: 0 };
    for (let c = 0; c < candidates; c++) { const side = sideOf([from, ...Array.from({ length: plans }, (_, k): [number, number] => { const o = (OPENING.steps * candidates + c) * outputs + 2 * k; return [all![o]!, all![o + 1]!]; })], from, to, block); if (side) sides[side]++; }
    if (Math.min(sides.left, sides.right) >= 3) split++;
  }
  return { layouts, split, tipped, carries, kept: kept.slice(0, MISSES) };
}

/** The big tables and the puzzles, from their one record. */
function bigBoard(): BoardFile['big'] {
  const record = readBig(); if (!record) return null; if (record.spec !== FEAST_HASH) throw new Error('board/big.json was made for other rules.');
  const problems = BIG.flatMap((problem) => {
    const a = record.answers[problem]; if (!a) return []; const of = record.of[problem]!, bytes = (text: string) => bytesFrom(text)!, one = (v: ArrayLike<number>): Bar => { const i = interval([v]); return { mean: short(i.mean), low: short(i.low), high: short(i.high), dots: [short(i.mean)] }; };
    return [{ problem, of, layouts: bytes(a.flow.ends).length, rows: METHODS.map((method) => ({ method, whole: one(bytes(a[method].ends)), things: one(Array.from(bytes(a[method].done), (d) => d / of)), tipped: one(bytes(a[method].tipped)).mean })) }];
  });
  return { recorded: record.recorded, problems, replay: Object.fromEntries(problems.map(({ problem }) => [problem, Object.fromEntries(METHODS.map((m) => { const { ends, moves, prints, done } = record.answers[problem]![m]; return [m, { ends, moves, prints, done }]; }))])) as NonNullable<BoardFile['big']>['replay'] };
}

/** Push-T's lines, one for each network at each number of steps, written by train/pusht.py. */
function pusht(): BoardFile['pusht'] {
  const file = room('board/pusht.jsonl'); if (!existsSync(file)) return null;
  interface Line { method: string; train_seed: number; train_steps: number; episodes: number; minutes: number; at: Record<string, { success: number; coverage: number }> }
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Line).sort((a, b) => a.train_seed - b.train_seed), rows = LEARNED.flatMap((method) => {
    const mine = lines.filter((l) => l.method === (method === 'diffusion' ? 'diffusion-plan' : method)), of = (get: (l: Line) => number): Bar => { const dots = mine.map(get), i = interval(dots.map((d) => [d])); return { mean: short(i.mean), low: short(i.low), high: short(i.high), dots: dots.map(short) }; };
    return Object.keys(mine[0]?.at ?? {}).map(Number).sort((a, b) => a - b).map((k) => ({ method, steps: k, success: of((l) => l.at[k]!.success), coverage: of((l) => l.at[k]!.coverage) }));
  });
  return { rows, episodes: lines[0]!.episodes, training: lines[0]!.train_steps, minutes: Number(lines.reduce((s, l) => s + l.minutes, 0).toFixed(1)), networks: lines.length };
}

const steps = (['flow', 'diffusion'] as const).flatMap((method) => STEPS[method].map((k) => ({ method, steps: k, bar: success(answers(seedsOf(method), ask({ steps: k }))) })));
const checking = (name: string) => { const all = LESSONS.map((lesson) => answers([name], ask({ set: 'checking', lesson }))[0]!); return { share: short(all.reduce((s, x) => s + x.success, 0) / all.length), layouts: all.reduce((s, x) => s + bytesFrom(x.ends)!.length, 0) }; };
const dates = [...records.values()].flatMap((r) => (r ? [r.recorded] : [])).sort();
const board: BoardFile = {
  v: 1, spec: SPEC_HASH, recorded: dates.at(-1)!, layouts: SPEC.sets.test[1] - SPEC.sets.test[0], seeds: SEEDS,
  success: wins, bar: each((l) => short(wins[l].find((r) => r.method === 'planner')!.mean + 0.1)), ahead,
  shoved: SPEC.shove.far.map((far) => ({ far, rows: METHODS.map((m) => row(m, ask({ shove: far }))) })), dropped: { move: DROP, rows: METHODS.map((m) => row(m, ask({ lesson: 'C', drop: DROP }))) }, steps,
  teaching: COUNTS.map((demos) => ({ demos, bar: success(answers(seedsOf(`taught-${demos}`, 3), ask())) })),
  commits: COMMITS.flatMap((carries) => LEARNED.map((method) => ({ carries, method, bar: success(answers(seedsOf(method), ask({ carries }))) }))),
  naming: [
    { method: 'flow', names: 'the plan', steps: 4, bar: success(answers(seedsOf('flow', 1), ask())) }, { method: 'flow', names: 'the direction', steps: 4, bar: success(answers(seedsOf('direction', 1), ask())) },
    { method: 'diffusion', names: 'the plan', steps: 4, bar: success(answers(seedsOf('diffusion', 1), ask())) }, { method: 'diffusion', names: 'the noise', steps: 4, bar: success(answers(seedsOf('noise', 1), ask())) }, { method: 'diffusion', names: 'the noise', steps: 100, bar: success(answers(seedsOf('noise', 1), ask({ steps: 100 }))) },
  ],
  shrink: LEARNED.map((method) => { const small = checking(`${method}-0`), full = checking(`${method}-0-full`); return { method, small: small.share, full: full.share, layouts: small.layouts }; }),
  pusht: pusht(), big: bigBoard(),
  replay: Object.fromEntries(METHODS.map((m) => [m, Object.fromEntries(LESSONS.map((lesson) => { const s = answers([`${m}-0`], ask({ lesson }))[0]!; return [lesson, { ends: s.ends, moves: s.moves, prints: s.prints! }]; }))])),
  misses: METHODS.map((method) => ({ method, kept: misses(method) })), forks: forks(),
};
const heads = SHIPPED.map((name) => ({ name, file: weightsFile(name) })).map(({ name, file }) => ({ name, bytes: statSync(file).size, head: readWeights(readFileSync(file)).head })), first = heads[0]!.head;
const bigHeads = readBig() ? LEARNED.map((m) => ({ bytes: statSync(bigWeights(m)).size, head: readFeast(readFileSync(bigWeights(m))).head })) : [], large = bigHeads[0] ?? null;
const card: CardFile = { v: 1, hidden: first.hidden, blocks: first.blocks, weights: first.layers.reduce((sum, l) => sum + l.in * l.out + l.out, 0), bytes: Object.fromEntries(heads.map((h) => [h.name.split('-')[0]!, h.bytes])), demos: first.trained.demos, steps: first.trained.steps, batch: TRAINING.batch,
  big: large && { inputs: large.head.inputs, seen: SEEN, weights: large.head.layers.reduce((sum, l) => sum + l.in * l.out + l.out, 0), bytes: large.bytes, tables: large.head.trained.demos.planner, steps: large.head.trained.steps } };
const trained = [...records.values()].flatMap((r) => (r?.trained && !r.name.endsWith('-full') ? [r.trained] : [])), human = room('demos/human.json');
const ledger: LedgerFile = { v: 1, gpu: 0, training: Math.round(trained.reduce((s, t) => s + t.minutes, 0) + (board.pusht?.minutes ?? 0) + bigHeads.reduce((s, h) => s + h.head.trained.minutes, 0)), recording: Math.round((readBig()?.minutes ?? 0) + Object.values(JSON.parse(readFileSync(room('board/minutes.json'), 'utf8')) as Record<string, number>).reduce((a, b) => a + b, 0)),
  person: existsSync(human) ? Math.round((JSON.parse(readFileSync(human, 'utf8')) as { moves: unknown[] }[]).reduce((s, d) => s + d.moves.length / 600, 0)) : 0, dollars: 0, machines: [...new Set(trained.map((t) => t.machine))] };
writeFileSync(room('public/board.json'), JSON.stringify({ board, card, ledger }));
console.log(`public/board.json: ${(statSync(room('public/board.json')).size / 1024).toFixed(0)} KB, recorded ${board.recorded}.`);
