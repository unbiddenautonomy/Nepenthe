/** The page that the parity check opens in a browser. */
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { house } from '../../packages/swarm-school/zoo/house.ts';
import { compile, GpuEngine, openDevice } from '../../packages/swarm-school/gpu/engine.ts';
import { Lesson } from '../../packages/swarm-school/gpu/scheduler.ts';
import { parity } from '../../packages/swarm-school/gpu/parity.ts';
import { gaitNumbers } from './gaits.ts';

async function open(workgroup?: number) {
  const device = await openDevice(navigator.gpu);
  if (!device) throw new Error('This browser offers no GPU, not even a software one.');
  const wrong: string[] = [];
  device.addEventListener('uncapturederror', (e) => wrong.push(e.error.message));
  return { device, wrong, pipelines: await compile(device, workgroup) };
}
const checks = {
  /** The gait of each trained house creature, measured in the browser. */
  gaits: () => house.map(gaitNumbers),
  async parity(bodies: Body[]) {
    const { device, wrong, pipelines } = await open(), found = await parity(device, pipelines, bodies);
    return { found, wrong, adapter: [device.adapterInfo?.vendor, device.adapterInfo?.architecture, device.adapterInfo?.description].filter(Boolean).join(' ') };
  },
  /** The generation at which half the swarm walked, or null, for one seed. */
  async learn(body: Body, seed: number, n: number, generations: number) {
    const { device, pipelines } = await open(), engine = new GpuEngine(device, pipelines);
    const { generations: all } = await train(engine, { body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: 'ars', n, seed }, { generations, slice: 100, each: (g) => g.walking < 0.5 });
    engine.dispose(); device.destroy();
    return all.at(-1)!.walking >= 0.5 ? all.length : null;
  },
  /** Two clocks on one device: every replay is compared with the learner, and the device is taken away once in the middle. */
  async lesson(body: Body, n: number, generations: number) {
    let device: GPUDevice | null = null;
    const swarms = async () => { const opened = await open(); device = opened.device; return { learner: new GpuEngine(opened.device, opened.pipelines), replay: new GpuEngine(opened.device, opened.pipelines), lost: opened.device.lost, stepsASecond: 5e5 }; };
    const lesson = new Lesson(swarms, { body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: 'ars', n, seed: 11 }), proven = new Map<number, boolean>();
    let now = 0, lost: { at: number; from: number } | null = null;
    /** Frames as fast as they come, each telling the lesson that 40 milliseconds passed. */
    const until = async (done: () => boolean, most = 4000) => { for (let f = 0; f < most && !done() && !lesson.trouble; f++) { lesson.frame((now += 40)); if (lesson.proven) proven.set(lesson.proven.generation, lesson.proven.same); await new Promise((go) => requestAnimationFrame(go)); } };
    await lesson.start();
    await until(() => lesson.generation > 10);
    const at = lesson.generation, before = lesson.curve.slice(0, 8).map((g) => g.median);
    (device as GPUDevice | null)?.destroy();
    await until(() => lesson.losses === 1 && lesson.replay !== null);
    lost = { at, from: lesson.generation };
    const kept = before.every((m, i) => lesson.curve[i]?.median === m);
    await until(() => lesson.generation > generations && proven.size > 2);
    lesson.show(5); await until(() => lesson.proven?.generation === 5);
    const rebuilt = lesson.proven, result = { proven: [...proven], lost, kept, rebuilt, generation: lesson.generation, trouble: lesson.trouble?.message ?? null };
    lesson.dispose(); return result;
  },
};
export type Checks = typeof checks;
(globalThis as unknown as { checks: Checks }).checks = checks;
