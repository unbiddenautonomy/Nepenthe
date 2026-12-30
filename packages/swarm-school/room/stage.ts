/** Where the learner lives: the visitor's GPU, or the twin in a thread. The rest of the room does not know which. */
import type { Body } from '../core/body.ts';
import { MAIN, type Setup, type Swarm } from '../core/engine.ts';
import { frameOf } from '../core/body.ts';
import { groundOf } from '../core/ground.ts';
import { brainSize } from '../core/brain.ts';
import { sliceFor, speedOf, type Speed } from '../gpu/bench.ts';
import { BUDGET, TWIN_BUDGET } from '../gpu/budget.ts';
import { compile, GpuEngine, openDevice, roomFor, type Pipelines } from '../gpu/engine.ts';
import { GpuField } from '../gpu/field.ts';
import type { Pair } from '../gpu/scheduler.ts';
import { SPEC } from '../core/spec.ts';
import { remoteExaminer, twinPair, type Judged } from '../twin/remote.ts';
import { LESSON } from '../zoo/lesson.ts';
import { SWARMS } from './look.ts';

/** A small note in the browser's own store. It says that the GPU is at work, and a page that finds it died there last time. */
const NOTE = 'swarm-school:gpu-at-work';
export const note = {
  read(): boolean { try { return localStorage.getItem(NOTE) !== null; } catch { return false; } },
  write(on: boolean): void { try { if (on) localStorage.setItem(NOTE, '1'); else localStorage.removeItem(NOTE); } catch { /* A page without a store runs all the same. */ } },
};

export type Stage = { kind: 'gpu'; device: GPUDevice; pipelines: Pipelines; field: GpuField } | { kind: 'cpu'; why: string };

/** Compiles everything and runs nothing. */
export async function openGpu(canvas: HTMLCanvasElement): Promise<Stage | null> {
  try {
    const device = await openDevice(navigator.gpu);
    if (!device) return null;
    const [pipelines, field] = await Promise.all([compile(device), GpuField.open(device, canvas)]);
    return { kind: 'gpu', device, pipelines, field };
  } catch { return null; }
}
export type Swarms = Pick<Pair, 'learner' | 'replay' | 'lost'>;
export const gpuPair = ({ device, pipelines }: Extract<Stage, { kind: 'gpu' }>): Swarms => ({ learner: new GpuEngine(device, pipelines), replay: new GpuEngine(device, pipelines), lost: device.lost });
const newThread = () => new Worker(new URL('../twin/worker.ts', import.meta.url), { type: 'module' });
const twin = () => { const thread = newThread(), pair = twinPair(thread); pair.learner.dispose = pair.replay.dispose = () => thread.terminate(); return { thread, ...pair }; };
export function cpuPair(): Swarms { const { thread, learner, replay } = twin(); return { learner, replay, lost: new Promise((gone) => thread.addEventListener('error', gone)) }; }
/** One swarm on the twin, to play a recorded lesson with. */
export const player = (): Swarm => twin().replay;
let exams: ReturnType<typeof remoteExaminer> | null = null;
/** Who judges these brains. One thread holds all the exams of a visit, and it starts with the first of them. */
export const examinerFor = (of: Judged): ReturnType<ReturnType<typeof remoteExaminer>> => (exams ??= remoteExaminer(newThread()))(of);

/** This device's speed, from a short run of this body. It takes well under a second. */
export async function measure({ device, pipelines }: Extract<Stage, { kind: 'gpu' }>, body: Body): Promise<Speed> {
  const engine = new GpuEngine(device, pipelines), ground = groundOf({ kind: 'flat' }), at = async (n: number, slice: number, time: number) => { await engine.setup({ body, ground, brain: 'network', method: MAIN, n, seed: 1 }); engine.perturb(1); return speedOf(engine, n, slice, time); };
  let speed = await at(256, SPEC.world.tick, 80);
  const next = sliceFor(speed.own, 1024);
  if (next && roomFor(device, brainSize('network', frameOf(body))) >= 1024) speed = await at(1024, next, 200);
  engine.dispose();
  return speed;
}

/** Creature-steps a second of the twin, on one core: 64 creatures, one episode after another for a tenth of a second. */
export async function twinSpeed(body: Body): Promise<number> {
  const { thread, learner } = twin(), n = 64, { episode } = SPEC.world, time = () => { learner.reset(); return new Promise<number>((done) => { learner.spent = done; learner.step(episode); learner.spent = null; }); };
  await learner.setup({ body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: MAIN, n, seed: 1 }); learner.perturb(1);
  // The first episode warms the thread up.
  await time(); let ms = 0, episodes = 0;
  while (ms < 100) { ms += await time(); episodes++; }
  thread.terminate(); return (1000 * n * episode * episodes) / ms;
}

/** The swarms this device can carry, no larger than the setting file allows, those of them that learn at least as fast as they walk, which the room offers, and the one it opens with: the largest that finishes two generations a second in its share of every frame. A slower device waits longer for a swarm of the recorded lessons' size, because one of 128 may never get a walk out of the costs. */
export function swarmsFor(stage: Stage, body: Body, rate: number, most: number, senses: Pick<Setup, 'sees'>): { carried: readonly number[]; offered: readonly number[]; opening: number } {
  const gpu = stage.kind === 'gpu', room = gpu ? roomFor(stage.device, brainSize('network', frameOf(body, [], senses.sees))) / 2 : Infinity, share = ((gpu ? BUDGET : TWIN_BUDGET).frame * 60) / 1000, { episode } = SPEC.world;
  const carried = SWARMS.filter((n) => n === SWARMS[0] || (n <= Math.min(room, most) && sliceFor(rate, n) !== null)), offered = carried.filter((n) => n === SWARMS[0] || rate >= n / SPEC.world.dt);
  const inTime = (n: number, atLeast: number) => (share * rate) / (n * episode) >= atLeast;
  return { carried, offered, opening: offered.filter((n) => n <= 2048 && inTime(n, n > LESSON.n ? 2 : 0.25)).at(-1) ?? SWARMS[0] };
}
