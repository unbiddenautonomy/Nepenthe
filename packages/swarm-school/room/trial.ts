/** One of the Board's runs, made on the visitor's device by the same learner as the room's own. */
import type { Choice, Ran } from '../board/rows.ts';
import { BOARD } from '../board/plan.ts';
import { frameOf, type Body } from '../core/body.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import type { Setup } from '../core/engine.ts';
import { groundOf, type Ground } from '../core/ground.ts';
import type { Generation } from '../core/run.ts';
import { rest, runnerFor, score, stateSize } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { Lesson, type LessonOptions, type Pair } from '../gpu/scheduler.ts';

/** As many places as a record keeps. */
const short = (n: number) => Number(n.toFixed(3)), flat = groundOf({ kind: 'flat' });
/** One creature with this brain, for one episode on the twin. */
function alone({ body, brain: kind }: Setup, brain: Float32Array, ground: Ground = flat): number {
  const frame = frameOf(body), state = new Float32Array(stateSize(frame, 1));
  rest(frame, state, 0); runnerFor(frame, ground, kind)(brain, state, 0, 0, SPEC.world.episode);
  return short(score(frame, state, 0));
}

export interface Trial { open: (losses: number) => Promise<Pair>; body: Body; choice: Choice; seed: number; stop: AbortSignal; each: (so: { done: number; of: number; curve: readonly Generation[] }) => void }
export async function tryRun({ open, body, choice, seed, stop, each }: Trial): Promise<Ran> {
  const { method, brain, n, floor } = choice, setup: Setup = { body, ground: flat, brain, method, n, seed }, whole = choice.generations + (floor ? BOARD.relearn : 0);
  let engine: Ran['engine'] = 'cpu', spent = 0, last = 0, untilWalked = 0;
  const walks = (g: Generation) => g.walking >= 0.5, learn = async (on: Setup, until: (curve: readonly Generation[]) => boolean, from?: NonNullable<LessonOptions['from']>): Promise<{ curve: Generation[]; middle: Float32Array }> => {
    const lesson = new Lesson(async (losses) => { const pair = await open(losses); engine = pair.learner.kind; return pair; }, on, { unwatched: true, ...(from ? { from } : {}) });
    try {
      await lesson.start(); let seen = -1;
      for (;;) {
        const now = await new Promise<number>(requestAnimationFrame);
        stop.throwIfAborted(); lesson.frame(now); if (lesson.trouble) throw lesson.trouble;
        // A page that was hidden got no frames, and that time is nobody's.
        spent += Math.min(1000, last ? now - last : 0); last = now;
        const { curve } = lesson; if (curve.length !== seen) { seen = curve.length; if (!untilWalked && curve.some(walks)) untilWalked = spent / 1000; each({ done: seen, of: whole, curve }); }
        if (until(curve)) { lesson.pause(); return { curve, middle: (await lesson.champion())!.brain }; }
      }
    } finally { lesson.dispose(); }
  };
  const first = await learn(setup, (curve) => curve.length >= choice.generations || (choice.untilHalfWalks && curve.some(walks))), list = (k: 'champion' | 'median') => first.curve.map((g) => short(g[k]));
  const after: number[] = [];
  if (floor) {
    const ground = groundOf(floor), on = await learn({ ...setup, ground }, (curve) => curve.length >= whole, first);
    after.push(...on.curve.slice(choice.generations).map((g) => short(g.champion)), alone(setup, on.middle, ground));
  }
  return { engine, seed, seconds: spent / 1000, untilWalked, champion: list('champion'), median: list('median'), reached: first.curve.find(walks)?.generation ?? null, last: alone(setup, first.middle), eight: alone(setup, unpackBrain(packBrain(first.middle, frameOf(body)))), after };
}
