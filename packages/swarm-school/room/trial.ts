/** One of the Board's runs, made on the visitor's device by the same learner as the room's own, and marked by the same exam. */
import { examinesOf, type Past } from '../board/course.ts';
import { livesAs } from '../board/life.ts';
import type { Choice, Ran } from '../board/rows.ts';
import { BOARD } from '../board/plan.ts';
import { frameOf, type Body } from '../core/body.ts';
import { packBrain, unpackBrain } from '../core/brain.ts';
import type { Setup } from '../core/engine.ts';
import { passes, type Exam } from '../core/exam.ts';
import { gaitOf } from '../core/gait.ts';
import { groundOf } from '../core/ground.ts';
import type { Generation } from '../core/run.ts';
import { priceOf, type Price } from '../core/way.ts';
import { worldOf } from '../core/world.ts';
import { Lesson, type LessonOptions, type Pair } from '../gpu/scheduler.ts';
import type { remoteExaminer } from '../twin/remote.ts';

/** As many places as a record keeps. */
const short = (n: number) => Number(n.toFixed(3)), flat = groundOf({ kind: 'flat' }), round = ({ upright, lengths, ate, past }: Exam): Exam => ({ upright, lengths: short(lengths), ...(ate ? { ate } : {}), ...(past ? { past } : {}) });

export interface Trial { open: (losses: number) => Promise<Pair>; judge: ReturnType<ReturnType<typeof remoteExaminer>>; body: Body; choice: Choice; seed: number; stop: AbortSignal; each: (so: { done: number; of: number; curve: readonly Generation[] }) => void }
export async function tryRun({ open, judge: { examine, tries }, body, choice, seed, stop, each }: Trial): Promise<Ran> {
  const { method, brain, n, floor, untilPassed: until } = choice, eats = choice.eats ?? false, sees = choice.sees ?? false, limits = livesAs(choice.life ?? 'animal', body.id), setup: Setup = { body, ground: flat, limits, brain, method, n, seed, eats, sees }, whole = choice.generations + (floor ? BOARD.relearn : 0);
  let engine: Ran['engine'] = 'cpu', spent = 0, last = 0, untilPassed = 0;
  const good = (g: Generation) => g.exam !== undefined && passes(g.exam);
  /** Learns until the generation `to` has had its exam, or until one before it has passed. */
  const learn = async (on: Setup, to: number, from?: NonNullable<LessonOptions['from']>): Promise<{ curve: Generation[]; middle: Float32Array }> => {
    let middle: Float32Array | null = null; const picks = sees ? examinesOf(to) : () => true, marks = Array.from({ length: to }, (_, i) => picks(i + 1)).filter(Boolean).length;
    // The brain that the last exam is about is the one that the run ends with. The learner may be further on by then.
    const held: LessonOptions['examine'] = async (champion, world, g) => { const exam = await examine(champion, world); if (g === to) middle = champion; return exam; };
    const lesson = new Lesson(async (losses) => { const pair = await open(losses); engine = pair.learner.kind; return pair; }, on, { unwatched: true, thorough: picks, examine: held, tries, ...(from ? { from } : {}) });
    try {
      await lesson.start(); let seen = -1;
      for (;;) {
        const now = await new Promise<number>(requestAnimationFrame);
        stop.throwIfAborted(); if (lesson.curve.length < to) lesson.frame(now); if (lesson.trouble) throw lesson.trouble;
        // A page that was hidden got no frames, and that time is nobody's.
        spent += Math.min(1000, last ? now - last : 0); last = now;
        const { curve } = lesson, passed = curve.findIndex(good), marked = curve.slice(0, to).filter((g) => g.exam).length;
        if (!untilPassed && passed >= 0) untilPassed = spent / 1000;
        if (marked !== seen) { seen = marked; each({ done: curve.length, of: whole, curve }); }
        // Exams come back in order, so when one has passed, every one before it has come.
        if (until && passed >= 0) { lesson.pause(); return { curve: curve.slice(0, passed + 1), middle: (await lesson.champion())!.brain }; }
        if (marked === marks) { lesson.pause(); return { curve: curve.slice(0, to), middle: middle! }; }
      }
    } finally { lesson.dispose(); }
  };
  const first = await learn(setup, choice.generations), after: number[] = [];
  if (floor) {
    const ground = groundOf(floor), at = await examine(first.middle, worldOf(ground, limits)), on = await learn({ ...setup, ground }, whole, first);
    after.push(short(at.lengths), ...on.curve.slice(choice.generations).map((g) => short(g.exam!.lengths)));
  }
  const exams = first.curve.flatMap((g) => g.exam ?? []), shares = ({ ate }: Exam): [number, number] => [short(ate!.ahead), short(ate!.behind)], food = eats ? { ahead: exams.map((e) => shares(e)[0]), behind: exams.map((e) => shares(e)[1]), blind: shares(await examine(first.middle, worldOf(flat, limits), true)), price: priceOf(frameOf(body, [], true), worldOf(flat, limits), brain, first.middle).map((n) => (n === null ? null : short(n))) as Price } : null;
  const level = first.curve.at(-1)!.level ?? null, end = worldOf(flat, limits, null, level), heights = ({ past }: Exam): Past => [short(past!.climbs), short(past!.ducks)], course = sees ? { climbs: exams.map((e) => heights(e)[0]), ducks: exams.map((e) => heights(e)[1]), shut: heights(await examine(first.middle, end, true)) } : null;
  const { air, cost, jolt } = choice.life ? gaitOf(frameOf(body), worldOf(flat, limits), brain, first.middle) : { air: 0, cost: null, jolt: 0 };
  return {
    engine, seed, seconds: spent / 1000, untilPassed, champion: first.curve.map((g) => short(g.champion)), median: first.curve.map((g) => short(g.median)), lengths: exams.map((e) => short(e.lengths)), reached: first.curve.find(good)?.generation ?? null,
    last: round(first.curve.at(-1)!.exam!), eight: round(await examine(unpackBrain(packBrain(first.middle, frameOf(body, [], eats, sees))), end)), after, ...(food ? { food } : {}), ...(course ? { course } : {}), ...(choice.life ? { gait: { air: short(air), cost: cost === null ? null : short(cost), jolt: short(jolt) } } : {}),
  };
}
