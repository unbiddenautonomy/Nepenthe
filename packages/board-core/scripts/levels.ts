/**
 * Plays each chess and checkers level against the one below it and writes the scores to results/levels.json.
 *
 *   node scripts/levels.ts [chess|checkers] [games] [Easy,Casual]
 *
 * Openings are random but level: each is played twice, once from either side. Naming levels plays only those, and keeps
 * the scores of the others as they are.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { Checkers } from '../src/checkers.ts';
import { Chess } from '../src/chess.ts';
import { rng } from '../src/rng.ts';
import { LEVELS, search } from '../src/search.ts';

type Job = { game: 'chess' | 'checkers'; level: number; opening: number; stronger: 0 | 1 };
const make = (g: Job['game']) => (g === 'chess' ? new Chess() : new Checkers());
const JUDGE = { name: 'opening check', positions: 20_000, within: 0 };

function opening(game: Job['game'], n: number) {
  for (let tries = 0; ; tries++) {
    const p = make(game), r = rng(n, 'opening', tries), length = game === 'chess' ? 6 : 7;
    while (p.ply < length && !p.result()) { const l = p.legal(); p.play(l[r.below(l.length)]!); }
    if (!p.result() && Math.abs(search(p, JUDGE, 0).score) <= (game === 'chess' ? 70 : 35)) return p;
  }
}
function play({ game, level, opening: n, stronger }: Job) {
  const p = opening(game, n);
  let end = p.result();
  while (!end && p.ply < 400) { p.play(search(p, LEVELS[game][p.side === stronger ? level : level - 1]!, n * 2 + stronger).move); end = p.result(); }
  return !end || end.winner === null ? 0.5 : end.winner === stronger ? 1 : 0;
}

if (isMainThread) {
  const games = process.argv[2] ? [process.argv[2] as Job['game']] : (['chess', 'checkers'] as const), total = +(process.argv[3] ?? 200), named = process.argv[4]?.split(',');
  const pairs = (game: Job['game']) => LEVELS[game].map((_, level) => level).filter((level) => level && (!named || named.includes(LEVELS[game][level]!.name))).reverse();
  const file = new URL('../results/levels.json', import.meta.url);
  const jobs: Job[] = games.flatMap((game) => Array.from({ length: total }, (_, i) => pairs(game).map((level): Job => ({ game, level, opening: i >> 1, stronger: (i & 1) as 0 | 1 }))).flat());
  const tally: Record<string, { wins: number; draws: number; losses: number }> = {};
  let next = 0;
  await Promise.all(Array.from({ length: +(process.env.CORES ?? availableParallelism()) }, () => new Promise<void>((ok, bad) => {
    const w = new Worker(new URL(import.meta.url)), give = () => { const j = jobs[next++]; if (j) w.postMessage(j); else { void w.terminate(); ok(); } };
    w.on('error', bad);
    w.on('message', ({ job, points }: { job: Job; points: number }) => {
      const t = (tally[`${job.game} ${job.level}`] ??= { wins: 0, draws: 0, losses: 0 });
      if (points === 1) t.wins++; else if (points) t.draws++; else t.losses++;
      if (next % 60 === 0) console.error(`${next} of ${jobs.length}`, JSON.stringify(tally));
      give();
    });
    give();
  })));
  const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  for (const game of games) all[game] = LEVELS[game].slice(1).map((l, i) => { const t = tally[`${game} ${i + 1}`]; return !t ? all[game].find((r: { level: string }) => r.level === l.name) : { level: l.name, against: LEVELS[game][i]!.name, games: total, ...t, score: Math.round(((t.wins + t.draws / 2) / total) * 1000) / 10 }; });
  mkdirSync(new URL('.', file), { recursive: true });
  writeFileSync(file, JSON.stringify(all, null, 2) + '\n');
  console.log(JSON.stringify(all, null, 1));
} else parentPort!.on('message', (job: Job) => parentPort!.postMessage({ job, points: play(job) }));
