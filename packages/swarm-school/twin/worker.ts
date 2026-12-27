/** The twin in a thread of its own, so that a page without WebGPU stays quick. It holds the learner's swarm and the replay's. */
import type { Asked, Told } from './remote.ts';
import { CpuEngine } from './engine.ts';

const swarms = [new CpuEngine(), new CpuEngine()] as const, tell = (told: Told) => postMessage(told);

addEventListener('message', ({ data }: MessageEvent<Asked>) => {
  const swarm = swarms[data.swarm], { id } = data, from = performance.now();
  switch (data.go) {
    case 'setup': void swarm.setup(data.setup).then(() => tell({ id })); break;
    case 'world': swarm.setWorld(data.world); break;
    case 'perturb': swarm.perturb(data.generation); break;
    case 'reset': swarm.reset(); break;
    case 'step': swarm.step(data.steps); break;
    case 'update': swarm.update(data.weights); break;
    case 'take': swarm.take(swarms[data.swarm === 0 ? 1 : 0]); break;
    case 'put': swarm.setMiddle(data.brain); break;
    case 'shove': swarm.shove(data.creature, data.push); break;
    case 'scores': void swarm.scores().then((numbers) => tell({ id, numbers })); break;
    case 'middle': void swarm.middle().then((numbers) => tell({ id, numbers })); break;
    case 'state': tell({ id, numbers: swarm.state.slice() }); break;
  }
  if (data.timed) tell({ id, ms: performance.now() - from });
});
