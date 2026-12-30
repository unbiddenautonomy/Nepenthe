/** Holds the exam on the twin: 64 creatures with one brain. */
import type { BrainKind } from '../core/brain.ts';
import type { Frame } from '../core/body.ts';
import { begin, COURSES, EXAM, examCourse, examWorld, Followed, heightsOf, mark, trialCourse, type Exam } from '../core/exam.ts';
import { eyesShut, HURDLES, layOut, type Kind, type Level, type Tries } from '../core/hurdles.ts';
import { MARK, marksAt, PLACE, runnerFor, stateSize, STEP, stride } from '../core/sim.ts';
import type { World } from '../core/world.ts';
import { Lanes } from './lanes.ts';

/** `lanes` are the compiled fast ones. The mark is the same without them, and takes twenty times as long. */
export function examiner(frame: Frame, kind: BrainKind, lanes: WebAssembly.Module | null = null): (brain: Float32Array, world: World) => Exam {
  if (frame.sees) return crosser(frame, kind, lanes).exam;
  const fast = lanes && new Lanes(lanes, frame, kind, EXAM.starts), state = fast?.state ?? new Float32Array(stateSize(frame, EXAM.starts)), { steps } = EXAM;
  return (brain, world) => {
    const { ground, limits, pull } = examWorld(world), rules = { ...STEP, limits, pull };
    for (let i = 0; i < EXAM.starts; i++) begin(frame, state, i, i, limits.weight);
    if (fast) {
      for (let i = 0; i < EXAM.starts; i++) fast.brains.set(brain, i * brain.length);
      fast.live(ground, rules); fast.walk(0, steps, true);
    } else {
      const run = runnerFor(frame, ground, kind, {}, rules);
      for (let i = 0; i < EXAM.starts; i++) run(brain, state.subarray(i * stride(frame)), 0, 0, steps);
    }
    return mark(frame, state, limits.weight);
  };
}

/** Steps between two looks at where everybody is, on a course. */
const LOOK = 20;
/** Holds the exam on a course, where `blind` shuts the creature's eyes, and tries a champion out in the middle of a lesson. */
export function crosser(frame: Frame, kind: BrainKind, lanes: WebAssembly.Module | null = null): { exam: (brain: Float32Array, world: World, blind?: boolean) => Exam; tries: (brain: Float32Array, world: World, seed: number, generation: number) => Tries } {
  const { starts } = COURSES, { steps } = HURDLES.lesson, fast = lanes && new Lanes(lanes, frame, kind, starts), state = fast?.state ?? new Float32Array(stateSize(frame, starts)), wide = stride(frame), over = marksAt(frame) + MARK.over;
  /** Sixteen starts on one course. Each stands a little further from the first thing than the one before, so that no two come to it in the same stride. */
  const walk = (brain: Float32Array, world: World, key: number, level: Level, only: Kind | null, from: number): Tries => {
    const { limits, pull } = examWorld(world), ground = layOut(frame, key, level, only), rules = { ...STEP, limits, pull }, followed = new Followed(ground.hurdles!.things, frame.length);
    for (let i = 0; i < starts; i++) { const away = (i / starts) * HURDLES.within * frame.length; begin(frame, state, i, from + i, limits.weight); for (let p = 0; p < frame.points; p++) state[i * wide + p * PLACE] = state[i * wide + p * PLACE]! - away; state[i * wide + marksAt(frame) + MARK.last]! -= away; }
    const run = fast ? null : runnerFor(frame, ground, kind, {}, rules); if (fast) { for (let i = 0; i < starts; i++) fast.brains.set(brain, i * brain.length); fast.live(ground, rules); }
    const middle = (i: number) => { const marks = i * wide + marksAt(frame); if (state[marks + MARK.over]) return state[marks + MARK.score]! * frame.length + frame.startX; let sum = 0; for (let p = 0; p < frame.points; p++) sum += frame.mass[p]! * state[i * wide + p * PLACE]!; return sum / frame.points; };
    for (let at = 0; at < steps; at += LOOK) {
      if (fast) fast.walk(at, LOOK, true); else for (let i = 0; i < starts; i++) run!(brain, state.subarray(i * wide, (i + 1) * wide), 0, at, LOOK);
      for (let i = 0; i < starts; i++) followed.at(i, middle(i), at + LOOK);
    }
    return followed.count(steps, (i) => state[i * wide + over]! > 0);
  };
  const several = (brain: Float32Array, world: World, keys: readonly number[], level: Level, only: Kind | null = null): Tries => keys.map((key, k) => walk(brain, world, key, level, only, k * starts)).reduce((a, b) => ({ hurdle: [a.hurdle[0] + b.hurdle[0], a.hurdle[1] + b.hurdle[1]], bar: [a.bar[0] + b.bar[0], a.bar[1] + b.bar[1]] })), some = Array.from({ length: COURSES.exam }, (_, k) => k);
  return {
    // Until the course begins nothing has taught it to use its eyes, so it walks that exam with its eyes shut.
    exam: (all, world, blind = false) => { const brain = world.level && !blind ? all : eyesShut(all, kind, frame); return { upright: 0, lengths: 0, pace: 0, past: heightsOf((only, height) => { const [came, past] = several(brain, world, some.map(examCourse), { up: height, under: height }, only)[only]; return came ? past / came : 0; }) }; },
    tries: (brain, world, seed, generation) => several(brain, world, some.map((k) => trialCourse(seed, generation, k)), world.level!),
  };
}
