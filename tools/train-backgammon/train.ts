/**
 * Teaches the backgammon player by letting it play itself. It starts from random numbers and the rules.
 * After each turn it nudges its guess for the position before towards its guess for the position after.
 *
 *   node tools/train-backgammon/train.ts [seeds]     about ten minutes; each seed takes one processor core
 *
 * Writes results.json here, and the three networks of the seed it picks to packages/board-core/nets. The two
 * strongest players come from master.cpp and seer.cpp, and their lines in results.json are left as they are.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { left, Plays, startBoard, type Board } from '../../packages/board-core/src/backgammon.ts';
import { choose, curve, HIDDEN, INPUTS, inputs, pack, SIZE, unpack, type Net } from '../../packages/board-core/src/net.ts';
import { rng, type Rng } from '../../packages/board-core/src/rng.ts';

const STOPS = [100, 1_000, 10_000, 100_000, 300_000], SHIPPED = [100, 10_000, 300_000], MATCH = 10_000, RATE = 0.1, UNIT = 30;
export type SeedResult = { seed: number; turnsPerGame: number; wins: Record<string, number> };

/** The network while it learns, in ordinary fractions. The page runs the packed whole-number copy. */
function learner(dice: Rng) {
  const w = new Float64Array(SIZE), at = new Int32Array(80), x = new Int32Array(80), base = new Float64Array(HIDDEN), h = new Float64Array(HIDDEN), g = new Float64Array(HIDDEN), V = INPUTS * HIDDEN;
  for (let i = 0; i < SIZE; i++) w[i] = (dice.below(1 << 20) / (1 << 20) - 0.5) * 0.2;
  let n = 0;
  const add = (input: number, amount: number) => { if (amount) for (let j = 0, row = input * HIDDEN; j < HIDDEN; j++) h[j]! += amount * w[row + j]!; };
  const finish = () => {
    let o = w[V + HIDDEN]!;
    for (let j = 0; j < HIDDEN; j++) { const y = curve(h[j]!); h[j] = y; o += y * w[V + j]!; }
    return 1 / (1 + Math.exp(-o));
  };
  const value = (b: Board, from: number, side: number) => {
    n = inputs(b, from, side, at, x);
    h.fill(0);
    for (let k = 0; k < n; k++) add(at[k]!, x[k]! / UNIT);
    return finish();
  };
  /** Plays of one roll differ in a few places, so each is judged by its difference from the board before. */
  const from = (b: Board, side: number) => { n = inputs(b, 0, side, at, x); h.fill(0); for (let k = 0; k < n; k++) add(at[k]!, x[k]! / UNIT); base.set(h); };
  const valueNear = (b: Board, all: Board, start: number, side: number) => {
    h.set(base);
    for (let s = 0, seen = 0; s < 2; s++, seen = 0) {
      const o = s * 98, places = (s ? 1 - side : side) * 25;
      for (let i = 0; i < 25; i++) {
        const c = b[places + i]!, d = all[start + places + i]!;
        if (c === d) continue;
        seen += c - d;
        if (i === 24) { add(o + 96, (d - c) / 2); continue; }
        for (let k = 0; k < 3; k++) add(o + i * 4 + k, +(d > k) - +(c > k));
        add(o + i * 4 + 3, (Math.max(0, d - 3) - Math.max(0, c - 3)) / 2);
      }
      add(o + 97, seen / 15);
    }
    return finish();
  };
  const teach = (b: Board, side: number, target: number) => {
    const y = value(b, 0, side), d = RATE * (target - y) * y * (1 - y);
    for (let j = 0; j < HIDDEN; j++) { g[j] = d * w[V + j]! * h[j]! * (1 - h[j]!); w[V + j]! += d * h[j]!; }
    w[V + HIDDEN]! += d;
    for (let k = 0; k < n; k++) { const row = at[k]! * HIDDEN, v = x[k]! / UNIT; for (let j = 0; j < HIDDEN; j++) w[row + j]! += g[j]! * v; }
  };
  return { w, value, from, valueNear, teach };
}

const plays = new Plays();
const roll = (d: Rng) => d.below(6) + 1;
function train(seed: number) {
  const me = learner(rng(seed, 'first-weights')), dice = rng(seed, 'practice'), saved = new Map<number, Uint8Array>();
  let turns = 0;
  for (let game = 1; game <= STOPS.at(-1)!; game++) {
    let b = startBoard(), side = game & 1;
    for (;;) {
      turns++;
      const n = plays.list(b, side, roll(dice), roll(dice));
      let best = 0, low = 2, won = false;
      me.from(b, side ^ 1);
      for (let i = 0; i < n && !won; i++) {
        if (left(b, side) <= 4 && left(plays.boards.subarray(i * 50, i * 50 + 50), side) === 0) { best = i; won = true; continue; }
        const v = me.valueNear(b, plays.boards, i * 50, side ^ 1);
        if (v < low) { low = v; best = i; }
      }
      const next = plays.boards.slice(best * 50, best * 50 + 50);
      me.teach(b, side, won ? 1 : 1 - me.value(next, 0, side ^ 1));
      if (won) { me.teach(next, side ^ 1, 0); break; }
      b = next; side ^= 1;
    }
    if (STOPS.includes(game)) { saved.set(game, pack(me.w)); parentPort?.postMessage({ note: `seed ${seed}: ${game} games` }); }
  }
  return { saved, turnsPerGame: turns / STOPS.at(-1)! };
}
/** How often the first player wins. Each starts half the games. `null` plays any legal move. */
export function match(a: Net | null, b: Net | null, games: number, seed: number) {
  const dice = rng(seed, 'match');
  let wins = 0;
  for (let game = 0; game < games; game++) {
    let board = startBoard(), side = game & 1;
    for (;;) {
      const net = side ? b : a, x = roll(dice), y = roll(dice), i = net ? choose(net, board, side, x, y, plays) : dice.below(plays.list(board, side, x, y));
      board = plays.boards.slice(i * 50, i * 50 + 50);
      if (!left(board, side)) { wins += side ? 0 : 1; break; }
      side ^= 1;
    }
  }
  return wins / games;
}

if (isMainThread) {
  if (process.argv[1]?.endsWith('train.ts')) {
    const seeds = Array.from({ length: +(process.argv[2] ?? 4) }, (_, i) => i + 1);
    const done = await Promise.all(seeds.map((seed) => new Promise<{ result: SeedResult; nets: [number, Uint8Array][] }>((ok, bad) => {
      const w = new Worker(new URL(import.meta.url), { workerData: seed });
      w.on('message', (m) => (m.note ? console.log(m.note) : ok(m))); w.on('error', bad);
    })));
    // The dial needs three stops that rank in order, and a caption that is true: practice first makes it worse.
    const passes = (r: SeedResult) => r.wins['10000 v 100']! >= 0.6 && r.wins['300000 v 10000']! >= 0.6 && r.wins['1000 v 100']! < 0.5;
    const pick = done.filter((d) => passes(d.result)).sort((a, b) => b.result.wins['300000 v 10000']! - a.result.wins['300000 v 10000']!)[0];
    const file = new URL('results.json', import.meta.url), { master, seer, gnuBackgammon } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ gamesPerPairing: MATCH, shipped: pick?.result.seed ?? null, seeds: done.map((d) => d.result), master, seer, gnuBackgammon }, null, 2) + '\n');
    if (!pick) { console.error('No seed ranks its three stops in order.'); process.exit(1); }
    const dir = new URL('../../packages/board-core/nets/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    for (const [games, bytes] of pick.nets) if (SHIPPED.includes(games)) writeFileSync(new URL(`practice-${games}.bin`, dir), bytes);
    console.log(JSON.stringify(pick.result, null, 2));
  }
} else {
  const seed = workerData as number, { saved, turnsPerGame } = train(seed), net = (g: number) => unpack(saved.get(g)!), wins: Record<string, number> = {};
  wins['100 v random'] = match(net(100), null, MATCH, seed);
  for (const [a, b] of [[1_000, 100], [10_000, 100], [10_000, 1_000], [100_000, 10_000], [300_000, 10_000], [300_000, 100_000]] as const) wins[`${a} v ${b}`] = match(net(a), net(b), MATCH, seed);
  parentPort!.postMessage({ result: { seed, turnsPerGame: Math.round(turnsPerGame * 10) / 10, wins }, nets: [...saved] });
}
