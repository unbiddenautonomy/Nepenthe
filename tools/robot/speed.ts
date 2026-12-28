/**
 * How many steps of the table one core works out in a second, against a target of 200,000.
 * With `--soak 10000` it also plays that many wild episodes on every core, and fails if two shapes ever overlap by more
 * than 0.005, anything leaves the table, or a number stops being finite.
 */
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { start } from '../../packages/robot-school/core/layout.ts';
import { gap, shapesOn, wallGap } from '../../packages/robot-school/core/shapes.ts';
import { SPEC } from '../../packages/robot-school/core/spec.ts';
import { move } from '../../packages/robot-school/core/step.ts';
import { wildMoves } from '../../packages/robot-school/scripts/random-moves.ts';
import { flag, shared } from './pool.ts';

const TARGET = 200_000, MOVES = SPEC.time.moves;
if (isMainThread) {
  const tables = Array.from({ length: 300 }, (_, e) => ({ w: start('D', e), next: wildMoves(e) })), from = performance.now();
  for (const { w, next } of tables) for (let m = 0; m < MOVES; m++) move(w, ...next(w, m));
  const speed = (tables.length * MOVES * SPEC.time.stepsPerMove) / ((performance.now() - from) / 1000);
  console.log(`${Math.round(speed).toLocaleString('en')} steps a second on one core. The target is ${TARGET.toLocaleString('en')}.`);
}

const episodes = Number(flag('soak') ?? 0), LOT = 100;
if (episodes) {
  // Looked at after every move. The tests look after every step, on fewer episodes.
  const worst = await shared(fileURLToPath(import.meta.url), Array.from({ length: Math.ceil(episodes / LOT) }, (_, i) => i * LOT), (first) => {
    let deepest = 0;
    for (let e = first; e < first + LOT; e++) {
      const w = start('D', e), next = wildMoves(e);
      for (let m = 0; m < MOVES; m++) {
        move(w, ...next(w, m));
        const shapes = shapesOn(w);
        shapes.forEach(([, a], i) => { deepest = Math.max(deepest, -wallGap(a)); for (const [, b] of shapes.slice(i + 1)) deepest = Math.max(deepest, -gap(a, b)); });
      }
      if (!w.every(Number.isFinite)) return Infinity;
    }
    return deepest;
  });
  const deepest = Math.max(...worst);
  console.log(`${episodes.toLocaleString('en')} wild episodes. The deepest overlap was ${deepest.toFixed(4)}, of 0.005 allowed.`);
  if (deepest > 0.005) process.exit(1);
}
