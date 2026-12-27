/**
 * How many creature-steps the CPU twin manages in a second on one core, on the 12-point bench body.
 *   npm run speed -w @nepenthe/swarm-school
 */
import { cpus } from 'node:os';
import { frameOf } from '../../packages/swarm-school/core/body.ts';
import { firstBrain } from '../../packages/swarm-school/core/brain.ts';
import { groundOf } from '../../packages/swarm-school/core/ground.ts';
import { rest, runnerFor, stateSize } from '../../packages/swarm-school/core/sim.ts';
import { SPEC } from '../../packages/swarm-school/core/spec.ts';
import { benchBody } from '../../packages/swarm-school/zoo/bench-body.ts';

const TARGET = 1_000_000, N = 256, frame = frameOf(benchBody), run = runnerFor(frame, groundOf({ kind: 'flat' }), 'network');
const first = firstBrain('network', frame, 1), brains = new Float32Array(N * first.length), state = new Float32Array(stateSize(frame, N));
for (let i = 0; i < N; i++) brains.set(firstBrain('network', frame, i), i * first.length);
const rates = Array.from({ length: 6 }, () => {
  for (let i = 0; i < N; i++) rest(frame, state, i);
  const began = performance.now();
  for (let i = 0; i < N; i++) run(brains, state, i, 0, SPEC.world.episode);
  return (N * SPEC.world.episode * 1000) / (performance.now() - began);
}).slice(1).sort((a, b) => a - b);
const rate = rates[rates.length >> 1]!;
console.log(`${(rate / 1e6).toFixed(2)} million creature-steps a second on one core of ${cpus()[0]!.model.trim()}, Node ${process.versions.node}. The target is ${TARGET / 1e6} million.`);
