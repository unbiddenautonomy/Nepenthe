/**
 * The twin in a thread of its own, so that the page stays quick. It holds the learner's swarm and the replay's for a
 * page without WebGPU, and an examiner for every page. The fast lanes are a file beside this one. Where a browser or
 * the page around the room refuses them, the plain twin does the same work and takes longer.
 */
import { frameOf } from '../core/body.ts';
import { CpuEngine } from './engine.ts';
import { crosser, examiner } from './examiner.ts';
import { raise } from './raise.ts';
import type { Asked, Judged, Told } from './remote.ts';

const tell = (told: Told) => postMessage(told);
async function fetchLanes(): Promise<WebAssembly.Module | null> { try { return await WebAssembly.compile(await (await fetch(new URL('./lanes.wasm', import.meta.url))).arrayBuffer()); } catch { return null; } }

let swarms: readonly [CpuEngine, CpuEngine], lanes: WebAssembly.Module | null, judge: { key: string; exam: ReturnType<typeof examiner>; tries: ReturnType<typeof crosser>['tries'] | null } | null = null;
/** The one judge for these brains, made anew only for others. */
function judgeOf(of: Judged) {
  const key = JSON.stringify(of); if (judge?.key === key) return judge;
  const frame = frameOf(of.body, [], of.eats ?? false, of.sees ?? false), course = of.sees ? crosser(frame, of.kind, lanes) : null;
  return (judge = { key, exam: course?.exam ?? examiner(frame, of.kind, lanes), tries: course?.tries ?? null });
}
function answer(data: Asked): void {
  const { id } = data, from = performance.now();
  if (data.go === 'examine') { tell({ id, exam: judgeOf(data.of).exam(data.brain, data.world, data.blind) }); return; }
  if (data.go === 'try') { tell({ id, tries: judgeOf(data.of).tries!(data.brain, data.world, data.seed, data.generation) }); return; }
  if (data.go === 'raise') { void raise(data.setup, data.generations, lanes).then((raised) => tell({ id, raised })); return; }
  const swarm = swarms[data.swarm];
  switch (data.go) {
    case 'setup': void swarm.setup(data.setup).then(() => tell({ id })); break;
    case 'world': swarm.setWorld(data.world); break;
    case 'perturb': swarm.perturb(data.generation); break;
    case 'reset': swarm.reset(); break;
    case 'step': swarm.step(data.steps); break;
    case 'update': swarm.update(data.weights); break;
    case 'take': swarm.take(swarms[data.swarm === 0 ? 1 : 0]); break;
    case 'put': swarm.setMiddle(data.brain); break;
    case 'scores': void swarm.scores().then((numbers) => tell({ id, numbers })); break;
    case 'middle': void swarm.middle().then((numbers) => tell({ id, numbers })); break;
    case 'state': tell({ id, numbers: swarm.state.slice() }); break;
  }
  if (data.timed) tell({ id, ms: performance.now() - from });
}
/** What was asked before the lanes had come. */
let early: Asked[] | null = [];
addEventListener('message', ({ data }: MessageEvent<Asked>) => { if (early) early.push(data); else answer(data); });
void fetchLanes().then((module) => {
  // Nobody sees the learner's swarm, so there a creature whose run is over need not drop.
  lanes = module; swarms = [new CpuEngine({ lanes, brief: true }), new CpuEngine({ lanes })];
  const waited = early!; early = null; waited.forEach(answer);
});
