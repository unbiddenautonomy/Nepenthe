/** What every tool writes about a training run. The Board and the recorded lessons are built from these. */
import type { BrainKind } from '../../packages/swarm-school/core/brain.ts';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { floatsToText } from '../../packages/swarm-school/core/bytes.ts';
import type { Method, Setup } from '../../packages/swarm-school/core/engine.ts';
import type { Exam } from '../../packages/swarm-school/core/exam.ts';
import { foodText } from '../../packages/swarm-school/core/food.ts';
import { hurdlesText } from '../../packages/swarm-school/core/hurdles.ts';
import { groundOf, type Floor } from '../../packages/swarm-school/core/ground.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { specText } from '../../packages/swarm-school/core/spec.ts';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { limitsName } from '../../packages/swarm-school/board/bars.ts';
import { FREE, worldAt, worldOf, type Laid, type Limits } from '../../packages/swarm-school/core/world.ts';
import { floorName } from '../../packages/swarm-school/zoo/lesson.ts';
import { compiled } from '../../packages/swarm-school/scripts/lanes.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';
import { examiner } from '../../packages/swarm-school/twin/examiner.ts';

/** Everything that decides a run. */
export interface Job { body: Body; floor: Floor; brain: BrainKind; method: Method; n: number; seed: number; generations: number; /** Stops once half the swarm walks, or once the champion is a good walker. */ until?: 'walks' | 'passes'; checkpoints: boolean; /** The limits it lives under, by the generation from which they hold. */ limits?: readonly (Limits & { from: number })[] }
export interface RunRecord {
  v: 1; spec: string; engine: 'cpu'; node: string;
  body: string; floor: string; brain: BrainKind; method: Method; n: number; seed: number;
  /** One value a generation. */
  champion: number[]; median: number[]; best: number[]; walking: number[];
  /** The first generation where half the swarm walked, and the first that left a good walker, or null. */
  walked: number | null; reached: number | null;
  /** The last champion's exam. */
  exam: Exam;
  /** A fingerprint of the last middle brain's bits. Two machines that agree on it agreed on every step before it. */
  ended: string;
  checkpoints?: { g: number; middle: string }[];
  /** Only in a run under limits: what they were, and how its champion moved at the end. */
  limits?: Job['limits']; gait?: { score: number; froude: number; cost: number | null; jolt: number; air: number; dragged: number; tilt: number; steps: number };
}

/** The world that a record comes from. For a creature that eats, the rules of its food are a part of it, and for one on a course the rules of that. */
export const spec = ({ eats, sees }: Pick<Setup, 'eats' | 'sees'> = {}): string => fingerprint(eats ? foodText() : sees ? hurdlesText() : specText());
export const jobName = (j: Job): string => [j.body.id, fingerprint(JSON.stringify([j.body.points, j.body.springs])), floorName(j.floor), j.method, j.brain, j.n, j.generations, j.until ?? 'full', ...(j.limits ?? []).map((l) => `${l.from}-${limitsName(l)}`), j.seed].join('_');
const short = (n: number) => Number(n.toFixed(4)), lanes = compiled().module;

export async function record(job: Job): Promise<RunRecord> {
  const { body, brain, method, n, seed, generations, until } = job, checkpoints: { g: number; middle: string }[] = [], engine = new CpuEngine({ lanes, brief: true }), ground = groundOf(job.floor), changes: Laid[] = (job.limits ?? []).map(({ from, ...limits }) => ({ ...worldOf(ground, limits), from }));
  const run = await train(engine, { body, ground, brain, method, n, seed }, { generations, untilPassed: until === 'passes', each: (g) => until !== 'walks' || g.walking < 0.5, examine: examiner(frameOf(body), brain, lanes), changes, ...(job.checkpoints ? { checkpoint: (g, m) => checkpoints.push({ g, middle: floatsToText(m) }) } : {}) });
  const list = (k: 'champion' | 'median' | 'best' | 'walking') => run.generations.map((g) => short(g[k]));
  const { distance: score, falls: _, ended: __, ...gait } = gaitOf(frameOf(body), worldAt(changes, run.generations.length) ?? worldOf(ground, FREE), brain, run.middle);
  return {
    v: 1, spec: spec(), engine: 'cpu', node: process.versions.node, body: body.id, floor: floorName(job.floor), brain, method, n, seed,
    champion: list('champion'), median: list('median'), best: list('best'), walking: list('walking'), walked: run.generations.find((g) => g.walking >= 0.5)?.generation ?? null, reached: run.reached, exam: run.generations.at(-1)!.exam!, ended: fingerprint(run.middle), ...(job.checkpoints ? { checkpoints } : {}), ...(job.limits ? { limits: job.limits, gait: { score, ...gait } } : {}),
  };
}
