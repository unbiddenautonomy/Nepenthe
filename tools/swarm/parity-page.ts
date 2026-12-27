/** The page that the parity check opens in a browser. */
import type { Body } from '../../packages/swarm-school/core/body.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { train } from '../../packages/swarm-school/core/run.ts';
import { compile, GpuEngine, openDevice } from '../../packages/swarm-school/gpu/engine.ts';
import { parity } from '../../packages/swarm-school/gpu/parity.ts';

async function open(workgroup?: number) {
  const device = await openDevice(navigator.gpu);
  if (!device) throw new Error('This browser offers no GPU, not even a software one.');
  const wrong: string[] = [];
  device.addEventListener('uncapturederror', (e) => wrong.push(e.error.message));
  return { device, wrong, pipelines: await compile(device, workgroup) };
}
const checks = {
  async parity(bodies: Body[]) {
    const { device, wrong, pipelines } = await open(), found = await parity(device, pipelines, bodies);
    return { found, wrong, adapter: [device.adapterInfo?.vendor, device.adapterInfo?.architecture, device.adapterInfo?.description].filter(Boolean).join(' ') };
  },
  /** The generation at which half the swarm walked, or null, for one seed. */
  async learn(body: Body, seed: number, n: number, generations: number) {
    const { device, pipelines } = await open(), engine = new GpuEngine(device, pipelines);
    const { reached } = await train(engine, { body, ground: groundOf({ kind: 'flat' }), brain: 'network', method: 'es', n, seed }, { generations, untilHalfWalks: true, slice: 100 });
    engine.dispose(); device.destroy();
    return reached;
  },
};
export type Checks = typeof checks;
(globalThis as unknown as { checks: Checks }).checks = checks;
