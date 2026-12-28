/** Holds the exam on the twin: 64 creatures with one brain. */
import type { BrainKind } from '../core/brain.ts';
import type { Frame } from '../core/body.ts';
import { begin, courseIn, EXAM, examSteps, examWorld, mark, type Exam } from '../core/exam.ts';
import { runnerFor, stateSize, STEP } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import type { World } from '../core/world.ts';
import { Lanes } from './lanes.ts';

/** `blind` hides from a creature that eats where its food lies. `lanes` are the compiled fast ones. The mark is the same without them, and takes twenty times as long. */
export function examiner(frame: Frame, kind: BrainKind, lanes: WebAssembly.Module | null = null): (brain: Float32Array, world: World, blind?: boolean) => Exam {
  const fast = lanes && new Lanes(lanes, frame, kind, EXAM.starts), state = fast?.state ?? new Float32Array(stateSize(frame, EXAM.starts)), steps = examSteps(frame);
  return (brain, world, blind = false) => {
    const { ground, limits, pull } = examWorld(world), rules = { ...STEP, limits, pull, course: frame.eats ? courseIn(0) : null, blind }, ahead = Array.from({ length: EXAM.starts }, (_, i) => begin(frame, state, i));
    if (fast) {
      for (let i = 0; i < EXAM.starts; i++) fast.brains.set(brain, i * brain.length);
      fast.phase.set(ahead); fast.live(ground, rules); if (frame.eats) fast.keys.set(ahead.map((_, i) => courseIn(i).key)); fast.walk(0, steps, true);
    } else {
      const run = (i: number) => runnerFor(frame, ground, kind, {}, frame.eats ? { ...rules, course: courseIn(i) } : rules);
      ahead.forEach((ticks, i) => run(i)(brain, state.subarray(i * (state.length / EXAM.starts)), 0, ticks * SPEC.world.tick, steps));
    }
    return mark(frame, state);
  };
}
