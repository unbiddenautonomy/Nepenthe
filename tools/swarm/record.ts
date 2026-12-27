/** What every tool writes about a training run. The Board and the recorded lessons are built from these. */
import type { BrainKind } from '../../packages/swarm-school/core/brain.ts';
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { floatsToText } from '../../packages/swarm-school/core/bytes.ts';
import type { Method } from '../../packages/swarm-school/core/engine.ts';
import { groundOf, type Floor } from '../../packages/swarm-school/core/ground.ts';
import { fingerprint } from '../../packages/swarm-school/core/rng.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { specText } from '../../packages/swarm-school/core/spec.ts';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { gaitOf } from '../../packages/swarm-school/core/gait.ts';
import { FREE, worldAt, worldOf, type Laid, type Limits } from '../../packages/swarm-school/core/world.ts';
import { floorName } from '../../packages/swarm-school/zoo/lesson.ts';
import { CpuEngine } from '../../packages/swarm-school/twin/engine.ts';

/** Everything that decides a run. */
export interface Job { body: Body; floor: Floor; brain: BrainKind; method: Method; n: number; seed: number; generations: number; untilHalfWalks: boolean; checkpoints: boolean; /** The limits it lives under, by the generation from which they hold. */ limits?: readonly (Limits & { from: number })[] }
export interface RunRecord {
  v: 1; spec: string; engine: 'cpu'; node: string;
  body: string; floor: string; brain: BrainKind; method: Method; n: number; seed: number;
  /** One value a generation. */
  champion: number[]; median: number[]; best: number[]; walking: number[];
  /** The first generation where half the swarm walked, or null. */
  reached: number | null;
  /** A fingerprint of the last middle brain's bits. Two machines that agree on it agreed on every step before it. */
  ended: string;
  checkpoints?: { g: number; middle: string }[];
  /** Only in a run under limits: what they were, and how its champion moved at the end. */
  limits?: Job['limits']; gait?: { score: number; froude: number; cost: number | null; jolt: number; air: number; dragged: number; tilt: number; steps: number };
}

/** Limits in a few characters: food, fragility and weight, then an s for shoves. */
export const limitsName = ({ food, fragility, weight, shoves }: Limits): string => `${food ?? 'endless'}-${fragility}-${weight}${shoves ? '-s' : ''}`;

export const spec = (): string => fingerprint(specText());
export const jobName = (j: Job): string => [j.body.id, fingerprint(JSON.stringify([j.body.points, j.body.springs])), floorName(j.floor), j.method, j.brain, j.n, j.generations, j.untilHalfWalks ? 'until' : 'full', ...(j.limits ?? []).map((l) => `${l.from}-${limitsName(l)}`), j.seed].join('_');
const short = (n: number) => Number(n.toFixed(4));

export async function record(job: Job): Promise<RunRecord> {
  const { body, brain, method, n, seed, generations, untilHalfWalks } = job, checkpoints: { g: number; middle: string }[] = [], engine = new CpuEngine(), ground = groundOf(job.floor), changes: Laid[] = (job.limits ?? []).map(({ from, ...limits }) => ({ ...worldOf(ground, limits), from }));
  const run = await train(engine, { body, ground, brain, method, n, seed }, { generations, untilHalfWalks, changes, ...(job.checkpoints ? { checkpoint: (g, m) => checkpoints.push({ g, middle: floatsToText(m) }) } : {}) });
  const list = (k: 'champion' | 'median' | 'best' | 'walking') => run.generations.map((g) => short(g[k]));
  const { distance: score, falls: _, ...gait } = gaitOf(frameOf(body), worldAt(changes, run.generations.length) ?? worldOf(ground, FREE), brain, run.middle);
  return {
    v: 1, spec: spec(), engine: 'cpu', node: process.versions.node, body: body.id, floor: floorName(job.floor), brain, method, n, seed,
    champion: list('champion'), median: list('median'), best: list('best'), walking: list('walking'), reached: run.reached, ended: fingerprint(run.middle), ...(job.checkpoints ? { checkpoints } : {}), ...(job.limits ? { limits: job.limits, gait: { score, ...gait } } : {}),
  };
}
