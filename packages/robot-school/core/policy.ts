/**
 * The learned policies. One network, trained three ways, reads the table and writes the fingertip's next sixteen
 * targets.
 *
 * - Flow matching starts from noise. At each step the network names a finished plan, and the candidate moves part of
 *   the way along the straight line toward it. The last step lands on it. Naming the finished plan, and not the
 *   direction to it, is the same line written another way; Li and He argue for that form in "Back to basics" (2025).
 * - Diffusion starts from noise too. The network names the noise that was added, as in Diffusion Policy, and DDIM
 *   (Song and others, 2020) walks back through the levels.
 * - Plain regression writes its plan in one pass.
 */
import { bench, type Bench, type Layer } from './kernel.ts';
import type { Actor, Plan, PlanKey } from './episode.ts';
import { FIRST, fromNet, observe, SEEN } from './observe.ts';
import type { World } from './world.ts';
import { candidateKey, noiseAt } from './rng.ts';
import { METHODS, SPEC, SPEC_HASH, type Method } from './spec.ts';

export interface WeightsHead {
  v: 2; spec: string; method: Exclude<Method, 'planner'> | 'direction' | 'diffusion-plan';
  inputs: number; hidden: number; blocks: number; outputs: number;
  trained: { rows: string; demos: { planner: number; human: number }; seed: number; steps: number; minutes: number; machine: string };
  /** 8 bits: a scale for each output, then whole numbers from -127 to 127. 32 bits: floats, which only the Board's Shrink row uses. The biases follow, and are always floats. */
  layers: { in: number; out: number; bits: 8 | 32 }[];
  /** Rows of time inputs after the layers, and then numbers for the diffusion sampler. */
  times: number; sampler: number;
}
export interface Weights { head: WeightsHead; layers: Layer[]; times: Float32Array; sampler: Float32Array }

const f32 = Math.fround;
/** How a policy looks at a table and writes its plan on it. The small table has one, and the big tables have another. */
export interface View<W> {
  readonly spec: string; readonly inputs: number; readonly seen: number; readonly blocks: number;
  /** What the policy sees, and then how to read a plan that it wrote as places on that table. */
  see(before: W, now: W, into: Float32Array): (written: Float32Array, into: Float32Array, at: number) => void;
}
export const SMALL: View<World> = {
  spec: SPEC_HASH, inputs: SPEC.policy.inputs, seen: SEEN, blocks: SPEC.policy.blocks,
  see(before, now, into) { observe(before, now, into); return (written, to, at) => fromNet(now, written, to, at); },
};
/** Reads a `.rsw` file: "RSW1", the length of its heading, the heading as JSON, then the numbers. */
export function readWeights(file: Uint8Array, view: Pick<View<never>, 'spec' | 'inputs' | 'blocks'> = SMALL): Weights {
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength), no = (why: string) => new Error(`This is not a weights file for this room: ${why}.`);
  if (file.length < 8 || String.fromCharCode(...file.subarray(0, 4)) !== 'RSW1') throw no('it does not begin like one');
  const size = data.getUint32(4, true);
  if (8 + size > file.length) throw no('it was cut short');
  let text = ''; for (const b of file.subarray(8, 8 + size)) text += String.fromCharCode(b);
  const head = JSON.parse(text) as WeightsHead, { outputs } = SPEC.policy, { inputs, blocks } = view, { hidden } = head;
  if (head.v !== 2 || head.spec !== view.spec) throw no('it was made for a table or a frame with other rules');
  if (head.inputs !== inputs || head.outputs !== outputs || head.blocks !== blocks || hidden % 16 || hidden < 16 || hidden > 1024) throw no('its network has another shape');
  const wanted = 1 + 2 * blocks + 1, floats = (n: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++, at += 4) a[i] = data.getFloat32(at, true); return a; };
  if (head.layers.length !== wanted) throw no('it has the wrong number of layers');
  let at = 8 + size;
  if (at + head.layers.reduce((sum, l) => sum + (l.bits === 8 ? l.in + 4 : 4 * l.in) * l.out + 4 * l.out, 0) + 4 * (head.times * SPEC.policy.times + head.sampler) !== file.length) throw no('it is not as long as it says');
  const layers = head.layers.map((l, n): Layer => {
    if (l.in !== (n ? hidden : inputs) || l.out !== (n === wanted - 1 ? outputs : hidden)) throw no('one of its layers has another shape');
    const scales = l.bits === 8 ? floats(l.out) : null, weights = scales ? new Float32Array(l.in * l.out) : floats(l.in * l.out);
    if (scales) for (let i = 0; i < weights.length; i++) weights[i] = f32(data.getInt8(at++) * scales[Math.floor(i / l.in)]!);
    return { in: l.in, out: l.out, weights, bias: floats(l.out) };
  });
  return { head, layers, times: floats(head.times * SPEC.policy.times), sampler: floats(head.sampler) };
}

/** The levels that diffusion visits in this many steps, from the noisiest down, evenly spaced. */
export const levelsFor = (steps: number): number[] => Array.from({ length: steps }, (_, j) => Math.round(((steps - j) * SPEC.policy.levels) / steps) - 1);

export class Net<W> {
  readonly method: Exclude<Method, 'planner'>;
  readonly weights: Weights;
  private readonly at: Bench;
  private readonly most: number;
  private readonly view: View<W>;
  private readonly seen: Float32Array;

  constructor(view: View<W>, weights: Weights, most: number, plain = false) {
    const { hidden, method } = weights.head, { outputs } = SPEC.policy, { inputs } = view;
    this.view = view; this.seen = new Float32Array(view.seen); this.weights = weights; this.most = most; this.method = method === 'direction' ? 'flow' : method === 'diffusion-plan' ? 'diffusion' : (METHODS.find((m) => m === method) as Exclude<Method, 'planner'>);
    this.at = bench(weights.layers, [inputs, hidden, hidden, hidden, outputs], most, plain);
  }
  get fast(): boolean { return this.at.fast; }
  /** The network's input rows and output rows, one for each candidate. */
  get input(): Float32Array { return this.at.rows[0]!; }
  get output(): Float32Array { return this.at.rows[4]!; }

  /** One pass: the first layer, four blocks that each add to their own input, and the last layer. */
  pass(batch: number): void {
    const { at } = this, { hidden } = this.weights.head, n = batch * hidden;
    at.dense(0, 0, 1, batch, true);
    let here = 1, next = 3, layer = 1;
    for (let b = 0; b < this.view.blocks; b++) {
      at.dense(layer++, here, 2, batch, true); at.dense(layer++, 2, next, batch, false);
      const h = at.rows[here]!, y = at.rows[next]!;
      for (let i = 0; i < n; i++) { const s = f32(y[i]! + h[i]!); y[i] = s < 0 ? 0 : s; }
      [here, next] = [next, here];
    }
    at.dense(layer, here, 4, batch, false);
  }

  /** Writes one row of time inputs into every candidate's row. */
  private setTime(row: number, batch: number): void {
    const { outputs, times } = SPEC.policy, { inputs } = this.view, from = this.weights.times.subarray(row * times, (row + 1) * times);
    for (let c = 0; c < batch; c++) this.input.set(from, c * inputs + outputs);
  }

  plan(before: W, now: W, key: PlanKey): Plan {
    const { outputs } = SPEC.policy, { inputs } = this.view, batch = Math.min(key.candidates, this.most), x = this.input, y = this.output, { method } = this.weights.head;
    /** What the network wrote, as places on the table. */
    const read = this.view.see(before, now, this.seen), placed = (from: Float32Array, to: Float32Array, at = 0) => { read(from, to, at); return to; };
    x.fill(0, 0, batch * inputs);
    for (let c = 0; c < batch; c++) x.set(this.seen, c * inputs + FIRST);
    if (method === 'regression') { this.pass(1); return { moves: placed(y, new Float32Array(outputs)) }; }
    for (let c = 0; c < batch; c++) { const k = candidateKey(key.seed, key.move, c); for (let j = 0; j < outputs; j++) x[c * inputs + j] = noiseAt(k, j); }
    const K = key.steps, fan = batch > 1 ? new Float32Array((K + 1) * batch * outputs) : null, keep = (step: number) => { if (fan) for (let c = 0; c < batch; c++) placed(x.subarray(c * inputs), fan, (step * batch + c) * outputs); };
    keep(0);
    if (this.method === 'diffusion') this.walkBack(K, batch, keep); else for (let step = 0; step < K; step++) {
      const left = f32(1 - step / K);
      this.setTime((step * SPEC.policy.finest) / K, batch); this.pass(batch);
      for (let c = 0; c < batch; c++) for (let j = 0; j < outputs; j++) {
        const i = c * inputs + j, named = y[c * outputs + j]!;
        x[i] = method === 'direction' ? f32(x[i]! + f32(named / K)) : step === K - 1 ? named : f32(x[i]! + f32(f32(f32(named - x[i]!) / left) / K));
      }
      keep(step + 1);
    }
    const plan: Plan = { moves: placed(x, new Float32Array(outputs)) };
    if (fan) plan.fan = fan;
    return plan;
  }

  /** DDIM with nothing random added: name the noise, take it off, and put less of it back. A network that names the
   *  finished plan skips the taking off. */
  private walkBack(K: number, batch: number, keep: (step: number) => void): void {
    const { outputs, most } = SPEC.policy, { inputs } = this.view, x = this.input, y = this.output, kept = this.weights.sampler, levels = levelsFor(K), named = this.weights.head.method === 'diffusion-plan';
    levels.forEach((level, step) => {
      this.setTime(level, batch); this.pass(batch);
      const signal = f32(Math.sqrt(kept[level]!)), noise = f32(Math.sqrt(f32(1 - kept[level]!))), to = step + 1 < K ? kept[levels[step + 1]!]! : 1, nextSignal = f32(Math.sqrt(to)), nextNoise = f32(Math.sqrt(f32(1 - to)));
      for (let c = 0; c < batch; c++) for (let j = 0; j < outputs; j++) {
        const i = c * inputs + j, wrote = y[c * outputs + j]!, raw = named ? wrote : f32(f32(x[i]! - f32(noise * wrote)) / signal), clean = raw > most ? most : raw < -most ? -most : raw;
        // The finished plan is held within reach, so the noise that goes with it is worked out again from that.
        const again = f32(f32(x[i]! - f32(signal * clean)) / noise);
        x[i] = f32(f32(nextSignal * clean) + f32(nextNoise * again));
      }
      keep(step + 1);
    });
  }
}

/** A policy for the small table. */
export class Policy extends Net<World> implements Actor {
  constructor(weights: Weights, most: number = SPEC.policy.candidates, plain = false) { super(SMALL, weights, most, plain); }
}
