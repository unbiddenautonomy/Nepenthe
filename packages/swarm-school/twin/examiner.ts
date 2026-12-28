/** Holds the exam on the twin: 64 creatures with one brain. */
import type { BrainKind } from '../core/brain.ts';
import type { Frame } from '../core/body.ts';
import { begin, EXAM, examWorld, mark, type Exam } from '../core/exam.ts';
import { runnerFor, stateSize, STEP } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { World } from '../core/world.ts';
import { Lanes } from './lanes.ts';

/** `lanes` are the compiled fast ones. The mark is the same without them, and takes twenty times as long. */
export function examiner(frame: Frame, kind: BrainKind, lanes: WebAssembly.Module | null = null): (brain: Float32Array, world: World) => Exam {
  const fast = lanes && new Lanes(lanes, frame, kind, EXAM.starts), state = fast?.state ?? new Float32Array(stateSize(frame, EXAM.starts));
  return (brain, world) => {
    const { ground, limits, pull } = examWorld(world), rules = { ...STEP, limits, pull }, ahead = Array.from({ length: EXAM.starts }, (_, i) => begin(frame, state, i));
    if (fast) {
      for (let i = 0; i < EXAM.starts; i++) fast.brains.set(brain, i * brain.length);
      fast.phase.set(ahead); fast.live(ground, rules); fast.walk(0, EXAM.steps, true);
    } else {
      const run = runnerFor(frame, ground, kind, {}, rules);
      ahead.forEach((ticks, i) => run(brain, state.subarray(i * (state.length / EXAM.starts)), 0, ticks * SPEC.world.tick, EXAM.steps));
    }
    return mark(frame, state);
  };
}
