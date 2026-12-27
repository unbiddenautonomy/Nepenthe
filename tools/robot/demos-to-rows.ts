/**
 * Demonstrations to training rows. It plays each demonstration again, and writes one row for every move: the numbers the
 * policy sees, then the next 16 moves as the network writes them, then the row's kind. Moves past the end repeat the last one. Python
 * reads this one file, and never runs the table.
 *
 *   node tools/robot/demos-to-rows.ts --out /tmp/rows.bin [--many 300] [demos/planner.jsonl demos/human.json ...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { replay, wrongWith, type Demo } from '../../packages/robot-school/core/demo.ts';
import { observe, SEEN, toNet } from '../../packages/robot-school/core/observe.ts';
import { fingerprint } from '../../packages/robot-school/core/rng.ts';
import { mayTune, SPEC, SPEC_HASH } from '../../packages/robot-school/core/spec.ts';
import { AT, present, snapshot, type World } from '../../packages/robot-school/core/world.ts';
import { gap, RADIUS, shapeOf } from '../../packages/robot-school/core/shapes.ts';
import { flag } from './pool.ts';

/** Reads the planner's lines or a person's list. */
export function readDemos(file: string): Demo[] {
  const text = readFileSync(file, 'utf8').trim();
  return (text.startsWith('[') ? JSON.parse(text) : text.split('\n').map((line) => JSON.parse(line) as unknown)) as Demo[];
}
/** Each row ends with its kind, and training draws every kind equally often. Pushing fills most of a demonstration, and the choices are made in the few moves when the tumbler is in the way. */
export const KINDS = ['pushing the thali', 'pushing the spoon', 'walking', 'the tumbler in the way', 'the last stretch of the spoon'] as const, NEAR = { tumbler: 0.06, outline: 0.07, spoon: 0.08 };
export const WIDE = SEEN + SPEC.policy.outputs + 1;
/** The kind of a row, from the table and where the fingertip is told to go by the end of the plan. */
function kindOf(w: World, [toX, toY]: readonly [number, number]): number {
  const finger = shapeOf(w, 'finger'), off = (b: 'thali' | 'spoon') => (present(w, b) ? gap(finger, shapeOf(w, b)) : Infinity);
  if (present(w, 'tumbler')) {
    // How near the straight way there passes the tumbler.
    const x = w[AT.tumbler + 1]! - finger.x, y = w[AT.tumbler + 2]! - finger.y, dx = toX - finger.x, dy = toY - finger.y, t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x - t * dx, y - t * dy) < RADIUS.finger + RADIUS.tumbler + NEAR.tumbler) return 3;
  }
  if (off('spoon') < NEAR.spoon && Math.hypot(w[AT.spoonGoal]! - w[AT.spoon + 1]!, w[AT.spoonGoal + 1]! - w[AT.spoon + 2]!) < NEAR.outline) return 4;
  return off('spoon') <= 0.015 ? 1 : off('thali') <= 0.015 ? 0 : 2;
}
export function rowsOf(demo: Demo): Float32Array {
  const wrong = wrongWith(demo); if (wrong) throw new Error(`${demo.lesson} ${demo.layout}: ${wrong}`);
  mayTune(demo.layout);
  const { plans } = SPEC.policy, rows = new Float32Array(demo.moves.length * WIDE), last = demo.moves.length - SPEC.success.hold;
  /** A plan with a jog in it is not what the teacher meant to do, and nor is one in which a tumbler came down. */
  const meant = (m: number) => !demo.jogs?.some(([from, many]) => from < m + plans && from + many > m) && !(demo.drop && demo.drop.move > m && demo.drop.move < m + plans);
  let many = 0;
  let before: World | null = null;
  replay(demo, (world, m) => {
    // The policy sees a tumbler that has just been put down as one at rest, as it does in an episode.
    if (demo.drop?.move === m) before?.set(world.subarray(AT.tumbler, AT.tumbler + 8), AT.tumbler);
    // Rows stop where everything first lay in place. A row that says "wait here" teaches the policy to wait.
    if (m <= last && meant(m)) {
      const at = many++ * WIDE;
      observe(before ?? world, world, rows, at);
      rows[at + WIDE - 1] = kindOf(world, demo.moves[Math.min(m + plans - 1, demo.moves.length - 1)]!);
      toNet(world, Array.from({ length: plans }, (_, k) => demo.moves[Math.min(m + k, demo.moves.length - 1)]!).flat(), rows, at + SEEN);
    }
    before = snapshot(world);
  });
  return rows.slice(0, many * WIDE);
}
/** The file: how long its heading is, the heading as JSON, padding to a multiple of 4, then the rows as 32-bit floats. */
export function writeRows(file: string, demos: readonly Demo[]): { rows: number; name: string } {
  const all = demos.map(rowsOf), body = Buffer.concat(all.map((r) => Buffer.from(r.buffer, r.byteOffset, r.byteLength))), name = fingerprint(body.toString('latin1'));
  const by = (who: Demo['by']) => demos.filter((d) => d.by === who).length;
  const head = Buffer.from(JSON.stringify({ v: 1, spec: SPEC_HASH, name, seen: SEEN, writes: SPEC.policy.outputs, demos: { planner: by('planner'), human: by('human') } })), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  writeFileSync(file, Buffer.concat([size, head, Buffer.alloc((4 - (head.length % 4)) % 4), body]));
  return { rows: body.length / 4 / WIDE, name };
}

if (import.meta.main) {
  const out = flag('out'), many = Number(flag('many') ?? Infinity), files = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
  if (!out) throw new Error('Say where the rows go: --out file.');
  const demos = (files.length ? files : [fileURLToPath(new URL('../../packages/robot-school/demos/planner.jsonl', import.meta.url))]).flatMap((f) => readDemos(f).slice(0, many));
  const { rows, name } = writeRows(out, demos);
  console.log(`${rows} rows from ${demos.length} demonstrations: ${name}.`);
}
