/**
 * Training rows for the big tables. The planner lays many tables, with its hand jogged now and then, and every move
 * becomes a row: what the policy sees, the next 16 moves as the network writes them, and the row's kind. A quarter of
 * an hour of its play fits in memory only as rows, so no demonstrations are kept: the same command writes the same file.
 *
 *   node tools/robot/make-feast.ts --tables 2000 --out /tmp/rows.bin
 *   node tools/robot/make-feast.ts --tables 2000 --from 20000 --learner /tmp/flow.rsw --out /tmp/corrected.bin
 *
 * With a learner, the policy that was taught so far has a go first, and the planner takes its hand again and again.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { drawAnywhere, drawFeast } from '../../packages/robot-school/core/feast/layout.ts';
import { look, observe, SEEN, toNet, type Look } from '../../packages/robot-school/core/feast/observe.ts';
import { nextMove } from '../../packages/robot-school/core/feast/planner.ts';
import { FEAST_HASH, FeastPolicy, readFeast } from '../../packages/robot-school/core/feast/policy.ts';
import { fingertip, gap, thing } from '../../packages/robot-school/core/feast/shapes.ts';
import { drawPuzzle, PUZZLE_NAMES } from '../../packages/robot-school/core/feast/puzzles.ts';
import { KINDS, type Kind } from '../../packages/robot-school/core/feast/spec.ts';
import { move } from '../../packages/robot-school/core/feast/step.ts';
import { count, inPlace, succeeded, tipped } from '../../packages/robot-school/core/feast/task.ts';
import { HEAD, here, kindOf, outlineAt, PART, snapshot, thingAt, type Table } from '../../packages/robot-school/core/feast/world.ts';
import { pcg, stream } from '../../packages/robot-school/core/rng.ts';
import { mayTune, SPEC } from '../../packages/robot-school/core/spec.ts';
import { flag, shared } from './pool.ts';

const { plans, outputs } = SPEC.policy, WALLED = Number(flag('walled') ?? 0.4);
export const WIDE = SEEN + outputs + 1;
/** A table to learn on: some laid for one to four people, some with outlines anywhere, and the rest with walls, which is where the six puzzles come from too. */
export function lesson(seed: number): Table {
  const next = stream(pcg((mayTune(seed) ^ 0x1e55) >>> 0)), some = () => { const k = KINDS.filter(() => next() < 0.5); return k.length ? k : [KINDS[Math.floor(next() * KINDS.length)]!]; };
  const what = next();
  if (what < WALLED / 2) return drawPuzzle(PUZZLE_NAMES[Math.floor(next() * PUZZLE_NAMES.length)]!, seed);
  if (what < WALLED + (1 - WALLED) * 0.55 && what >= WALLED) { const people = [1, 1, 2, 2, 3, 4, 4][Math.floor(next() * 7)]!; return drawFeast({ side: ([0, 1.2, 1.6, 1.8, 2][people]!) * (0.95 + 0.2 * next()), people, kinds: next() < 0.6 ? KINDS : some() }, seed); }
  for (let tries = 0; ; tries++) {
    const walled = what < WALLED, side = 1 + next(), many = 1 + Math.floor(next() * (walled ? 1.6 : 3.6) * side * side), table = drawAnywhere(side, Array.from({ length: many }, (): Kind => KINDS[Math.floor(next() * KINDS.length)]!), seed + tries * 1000003, walled);
    if (table) return table;
  }
}
/** Each row ends with its kind, and training draws every kind equally often: pushing each thing, the last stretch of a spoon, walking by a tumbler, walking, pushing something else with a tumbler beside the fingertip, and walking off from something that it stands beside. That last one is where a policy hangs on to what is done, or pushes from the wrong side. */
const LEAVING = 8, OFF = 0.09;
function kindFor(w: Table, { belongs, done }: Look, to: readonly [number, number]): number {
  const finger = fingertip(w); let nearest = -1, least = Infinity, glass = Infinity;
  for (let i = 0; i < w[HEAD.things]!; i++) if (here(w, i)) { const g = gap(finger, thing(w, i)); if (g < least) { least = g; nearest = i; } if (kindOf(w, i) === 'tumbler') glass = Math.min(glass, g); }
  if (nearest >= 0) {
    const kind = kindOf(w, nearest), j = belongs[nearest]!;
    if (least <= 0.015 && (j < 0 || done[nearest] || Math.hypot(to[0] - finger.x, to[1] - finger.y) > OFF)) return LEAVING;
    if (least <= 0.015 && kind !== 'tumbler' && glass < 0.08) return 7;
    if (kind === 'spoon' && j >= 0 && least < 0.08) { const t = thingAt(nearest), o = outlineAt(w, j); if (Math.hypot(w[t + PART.x]! - w[o + 1]!, w[t + PART.y]! - w[o + 2]!) < 0.07) return 4; }
    if (least <= 0.015) return KINDS.indexOf(kind);
  }
  return glass < 0.08 ? 5 : 6;
}

const JOG = { apart: Number(flag('jog') ?? 30), least: 2, most: 4, far: 0.1 }, GO = { least: 4, most: 60 }, SHOWS = { least: 24, most: 60 }, KEEP = Number(flag('keep') ?? 0.5);
const learnerFile = flag('learner'), learner = learnerFile ? new FeastPolicy(readFeast(readFileSync(learnerFile)), 1) : null;
interface Shown { rows: Float32Array; done: number; all: number; moves: number }
function show(seed: number): Shown {
  let world = lesson(seed); const outlines = world[HEAD.outlines]!, limit = (world[HEAD.walls] ? 260 : 170) * outlines + 60, next = stream(pcg((seed ^ 0x10c5) >>> 0)), between = (r: { least: number; most: number }) => r.least + Math.floor(next() * (r.most - r.least + 1));
  /** The table before every move, the moves, and whether the teacher meant each one. */
  let was: Table[] = [snapshot(world)], moves: [number, number][] = [], meant: boolean[] = [];
  let jog = 0, dx = 0, dy = 0, turn = learner && next() < 0.5 ? between(GO) : 0, mine = turn > 0;
  while (!succeeded(world) && moves.length < limit) {
    const m = moves.length;
    if (learner && turn === 0) { mine = !mine && m < limit * 0.75; turn = mine ? between(GO) : between(SHOWS); }
    if (learner) turn--;
    let to: [number, number];
    if (mine) { const { moves: plan } = learner!.plan(was[Math.max(0, m - 1)]!, world, { seed, move: m, steps: 4, candidates: 1 }), tidy = (v: number) => Math.round(Math.min(world[HEAD.side]!, Math.max(0, v)) * 10000) / 10000; to = [tidy(plan[0]!), tidy(plan[1]!)]; }
    else {
      if (jog > 0) jog--; else if (!learner && JOG.apart && next() < 1 / JOG.apart) { do { dx = 2 * next() - 1; dy = 2 * next() - 1; } while (dx * dx + dy * dy > 1); jog = JOG.least + Math.floor(next() * (JOG.most - JOG.least + 1)); dx *= JOG.far; dy *= JOG.far; } else dx = dy = 0;
      to = nextMove(world, seed); to = [to[0] + dx, to[1] + dy];
    }
    const before = tipped(world);
    moves.push(to); meant.push(!mine && dx === 0 && dy === 0); move(world, ...to); count(world); was.push(snapshot(world));
    if (tipped(world) > before) {
      // Whoever tipped a tumbler, it is taken back a little, and the planner goes on from there.
      const back = Math.max(0, moves.length - between({ least: 3, most: 12 })); moves.length = back; meant.length = back; was.length = back + 1; world = snapshot(was[back]!); mine = false; turn = learner ? between(SHOWS) : 0; dx = dy = 0; jog = 0;
      if (next() < 0.05) break;
    }
  }
  const last = moves.length - 5, rows = new Float32Array(moves.length * WIDE); let many = 0;
  for (let m = 0; m < last - (succeeded(world) ? 0 : plans); m++) {
    const now = was[m]!, seen = look(now), sort = kindFor(now, seen, moves[m]!);
    if (next() > KEEP && sort !== LEAVING) continue;
    let ok = true; for (let k = m; k < Math.min(m + plans, moves.length) && ok; k++) ok = meant[k]!;
    if (!ok) continue;
    const at = many++ * WIDE;
    observe(was[Math.max(0, m - 1)]!, now, rows, at, seen);
    toNet(now, Array.from({ length: plans }, (_, k) => moves[Math.min(m + k, moves.length - 1)]!).flat(), rows, at + SEEN, seen.way);
    rows[at + WIDE - 1] = sort;
  }
  return { rows: rows.slice(0, many * WIDE), done: inPlace(world), all: outlines, moves: moves.length };
}

if (import.meta.main || !isMainThread) {
  const out = flag('out')!, from = Number(flag('from') ?? 0), tables = Number(flag('tables') ?? 1000);
  if (from + tables > SPEC.sets.teaching[1]) throw new Error('Those tables are not for teaching.');
  if (isMainThread) {
    const head = Buffer.from(JSON.stringify({ v: 1, spec: FEAST_HASH, name: `${tables} from ${from}`, seen: SEEN, writes: outputs, demos: { planner: tables, human: 0 } })), size = Buffer.alloc(4); size.writeUInt32LE(head.length);
    writeFileSync(out, Buffer.concat([size, head, Buffer.alloc((4 - (head.length % 4)) % 4)]));
  }
  let rows = 0, done = 0, all = 0, whole = 0, moves = 0; const kinds = new Array<number>(9).fill(0);
  await shared(fileURLToPath(import.meta.url), Array.from({ length: tables }, (_, i) => from + i), show, 4, (a) => {
    appendFileSync(out, Buffer.from(a.rows.buffer, a.rows.byteOffset, a.rows.byteLength)); rows += a.rows.length / WIDE; done += a.done; all += a.all; whole += a.done === a.all ? 1 : 0; moves += a.moves;
    for (let i = WIDE - 1; i < a.rows.length; i += WIDE) kinds[a.rows[i]!]!++;
    a.rows = new Float32Array(0);
  });
  console.log(`${rows} rows from ${tables} tables and ${moves} moves. In place at the end: ${(100 * done / all).toFixed(1)}% of things, ${(100 * whole / tables).toFixed(0)}% of tables. Kinds ${kinds.join(' ')}.`);
}
