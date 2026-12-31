/** Teaches one body from nothing, and holds the exam for what comes of it. It is how a body that evolves gets its mark. */
import { frameOf } from '../core/body.ts';
import { worldIn, type Setup } from '../core/engine.ts';
import type { Exam } from '../core/exam.ts';
import { train } from '../core/run.ts';
import { wobble } from '../core/wobble.ts';
import { CpuEngine } from './engine.ts';
import { examiner } from './examiner.ts';

/** The champion of the last generation. There is none for a body that shakes itself apart, and its mark is nothing. */
export interface Raised { exam: Exam; brain: Float32Array | null }
export async function raise(setup: Setup, generations: number, lanes: WebAssembly.Module | null): Promise<Raised> {
  const nothing: Raised = { exam: { upright: 0, lengths: 0, pace: 0 }, brain: null }; if (!wobble(setup.body, setup.limits).ok) return nothing;
  const { middle } = await train(new CpuEngine({ lanes, brief: true }), setup, { generations }), exam = examiner(frameOf(setup.body), setup.brain, lanes)(middle, worldIn(setup));
  return middle.every((n) => n - n === 0) && exam.lengths - exam.lengths === 0 ? { exam, brain: middle } : nothing;
}
