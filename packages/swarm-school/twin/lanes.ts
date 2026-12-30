/**
 * The twin's fast lanes: `lanes.c`, compiled for WebAssembly, walks four creatures side by side, in about a
 * thirtieth of the time that `core/sim.ts` takes and to the same bits. Whoever has the compiled module hands it to a
 * `CpuEngine`. Without it, or in a browser that refuses it, the twin does the same work in plain code.
 */
import { beatOf, brainSize, metronome, weightsIn, type BrainKind } from '../core/brain.ts';
import type { Frame } from '../core/body.ts';
import { slideOf, type Ground } from '../core/ground.ts';
import { f32 } from '../core/maths.ts';
import { ratesOf } from '../core/pay.ts';
import { feltSize, stateSize, type Rules } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { endsOf, HOME, rubOf, STORE } from '../core/world.ts';

interface Kernel {
  memory: WebAssembly.Memory; heap(): number; whole(): number; real(): number; live(): void;
  walk(brains: number, states: number, felt: number, n: number, from: number, steps: number, brief: number): void;
  perturb(middle: number, plus: number, minus: number, key: number, spread: number, fresh: number): void;
}
const PAGE = 65536;

/** Room for one swarm, and the machinery that walks it. */
export class Lanes {
  readonly brains: Float32Array; readonly state: Float32Array; readonly felt: Float32Array;
  #kernel: Kernel; #frame: Frame; #kind: BrainKind; #n: number; #middle: Float32Array;

  constructor(module: WebAssembly.Module, frame: Frame, kind: BrainKind, n: number) {
    const kernel = this.#kernel = new WebAssembly.Instance(module).exports as unknown as Kernel, size = brainSize(kind, frame), { memory } = kernel;
    this.#frame = frame; this.#kind = kind; this.#n = n;
    let at = Math.ceil(kernel.heap() / 16) * 16;
    const room = (numbers: number) => { const from = at; at = Math.ceil((at + 4 * numbers) / 16) * 16; return [from, numbers] as const; }, all = [n * size, stateSize(frame, n), feltSize(frame), size].map(room), short = at - memory.buffer.byteLength;
    if (short > 0) memory.grow(Math.ceil(short / PAGE));
    [this.brains, this.state, this.felt, this.#middle] = all.map(([from, numbers]) => new Float32Array(memory.buffer, from, numbers)) as [Float32Array, Float32Array, Float32Array, Float32Array];
  }

  /** The world from here on. Follows what `runnerFor` works out before its first step. */
  live(ground: Ground, { answer, limits = HOME, pull = null, shoves = null }: Rules): void {
    const f = this.#frame, kernel = this.#kernel, way = ground.hurdles, ends = endsOf(f, limits), { foot, store, back } = ends, hungry = limits.energy !== null, rub = rubOf(f, limits.joints), slide = slideOf(ground, limits.grip), gusts = shoves ?? { at: [], push: [] }, beats = beatOf(f, limits.weight), rates = ratesOf(f, limits.weight);
    const same = (row: Float32Array) => row.every((n) => n === row[0]), level = [ground.height, ground.rise, ground.normalX, ground.normalY, slide].every(same);
    const wholes = [f.points, f.springs, f.muscles, f.inputs, f.voices, f.feet.length, f.round.length, beats, brainSize(this.#kind, f), weightsIn(this.#kind, f), Number(this.#kind !== 'one-layer'), Number(f.side.includes(1)), Number(hungry), Number(limits.fragility > 0), Number(level), gusts.at.length, Number(f.sees), Number(way !== undefined)];
    for (let s = 0; s < f.springs; s++) wholes.push(f.a[s]!, f.b[s]!, f.muscle[s]!);
    for (let m = 0; m < f.muscles; m++) wholes.push(f.voice[m]!, f.side[m]!);
    wholes.push(...foot, ...f.feet, ...f.mirror, ...f.triangles, ...gusts.at);
    const reals = [f.length, f.startX, Math.max(...f.y), f32(SPEC.world.dt * limits.weight), f32(limits.air), answer, hungry ? store : 0, hungry ? back : 0, hungry ? f32(store * STORE.weak) : 0];
    // In the order of `rate` in the C text.
    const { pace, keeps, adds, often, force, load, energy, effort, landing, shake, haste, scuff, bears } = rates; reals.push(pace, keeps, adds, often, force, load, energy, effort, landing, shake, haste, scuff, bears);
    for (let p = 0; p < f.points; p++) reals.push(f.mass[p]!, f.light[p]!);
    for (let s = 0; s < f.springs; s++) { const m = f.muscle[s]!; reals.push(f.rest[s]!, pull && m >= 0 ? f32(f.reach[s]! * pull[m]!) : f.reach[s]!, f.stiff[s]!, rub[s]!); }
    reals.push(...f.round, ...gusts.push, ...metronome(this.#kind, beats));
    for (let c = 0; c < slide.length; c++) { reals.push(ground.height[c]!, ground.rise[c]!, ground.normalX[c]!, ground.normalY[c]!, slide[c]!); if (way) reals.push(way.over[c]!, way.overRise[c]!, way.overX[c]!, way.overY[c]!, way.loose[c]!, way.front[c]!, way.up[c]!, way.low[c]!); }
    new Int32Array(kernel.memory.buffer, kernel.whole(), wholes.length).set(wholes); new Float32Array(kernel.memory.buffer, kernel.real(), reals.length).set(reals); kernel.live();
  }
  /** Walks the whole swarm. With `brief`, creatures whose runs are all over are left where they are, which no score can tell. */
  walk(from: number, steps: number, brief: boolean): void { this.#kernel.walk(this.brains.byteOffset, this.state.byteOffset, this.felt.byteOffset, this.#n, from, steps, Number(brief)); }
  /** The two brains of a pair, whose noise has this key. */
  perturb(middle: Float32Array, pair: number, key: number, spread: number, fresh: boolean): void {
    const size = middle.length, plus = this.brains.byteOffset + 8 * pair * size;
    this.brains.set(middle, 2 * pair * size); this.brains.set(middle, (2 * pair + 1) * size); this.#middle.set(middle);
    if (pair) this.#kernel.perturb(this.#middle.byteOffset, plus, plus + 4 * size, key, spread, Number(fresh));
  }
}
