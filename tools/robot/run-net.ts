/**
 * Runs a weights file through the room's own code for the Python checks, which compare it with PyTorch.
 *
 *   node tools/robot/run-net.ts file.rsw < rows          # what the network writes for each row, as 32-bit floats
 *   ROBOT_SPEC=feast.json node tools/robot/run-net.ts file.rsw < rows   # the same for a network of the big tables
 *   node tools/robot/run-net.ts file.rsw --sample 4      # 300 sampled plans on an empty view: the average number in each, as JSON
 */
import { readFileSync, writeSync } from 'node:fs';
import { INPUTS } from '../../packages/robot-school/core/feast/observe.ts';
import { FeastPolicy, readFeast } from '../../packages/robot-school/core/feast/policy.ts';
import { toNet } from '../../packages/robot-school/core/observe.ts';
import { Policy, readWeights } from '../../packages/robot-school/core/policy.ts';
import { SPEC } from '../../packages/robot-school/core/spec.ts';
import { AT, blank } from '../../packages/robot-school/core/world.ts';
import { flag } from './pool.ts';

const { outputs, candidates } = SPEC.policy, file = readFileSync(process.argv[2]!), big = process.env['ROBOT_SPEC'] === 'feast.json', inputs = big ? INPUTS : SPEC.policy.inputs, policy = big ? new FeastPolicy(readFeast(file), candidates) : new Policy(readWeights(file), candidates), steps = flag('sample');
if (steps && policy instanceof Policy) {
  // Everything in the middle of the table and nothing present is a view of zeros.
  const middle = blank(); for (const at of [AT.finger, AT.finger + 1, AT.thali + 1, AT.thali + 2, AT.thaliGoal, AT.thaliGoal + 1]) middle[at] = 0.5;
  const found: number[] = [];
  for (let seed = 0; seed < 300; seed++) { const { moves } = policy.plan(middle, middle, { seed, move: 0, steps: Number(steps), candidates: 1 }); const written = new Float32Array(outputs); toNet(middle, moves, written); found.push(written.reduce((sum, v) => sum + v, 0) / outputs); }
  console.log(JSON.stringify(found));
} else {
  const raw = readFileSync(0), x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), rows = x.length / inputs, out = new Float32Array(rows * outputs);
  for (let at = 0; at < rows; at += candidates) {
    const n = Math.min(candidates, rows - at);
    policy.input.set(x.subarray(at * inputs, (at + n) * inputs)); policy.pass(n); out.set(policy.output.subarray(0, n * outputs), at * outputs);
  }
  const bytes = Buffer.from(out.buffer);
  for (let sent = 0; sent < bytes.length;) sent += writeSync(1, bytes, sent);
}
