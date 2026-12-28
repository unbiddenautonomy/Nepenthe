/**
 * The twin's fast lanes: `lanes.c`, compiled for WebAssembly, walks sixteen creatures side by side, in about a
 * twentieth of the time that `core/sim.ts` takes and to the same bits. Whoever has the compiled module hands it to a
 * `CpuEngine`. Without it, or in a browser that refuses it, the twin does the same work in plain code.
 */
import { brainSize, metronome, weightsIn, type BrainKind } from '../core/brain.ts';
import type { Frame } from '../core/body.ts';
import { mealsOf } from '../core/food.ts';
import { slideOf, type Ground } from '../core/ground.ts';
import { f32 } from '../core/maths.ts';
import { feltSize, stateSize, type Rules } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { endsOf, FREE, isFree, rubOf, STORE } from '../core/world.ts';

interface Kernel {
  memory: WebAssembly.Memory; heap(): number; whole(): number; real(): number; live(): void;
  walk(brains: number, states: number, felt: number, phase: number, keys: number, n: number, from: number, steps: number, brief: number): void;
  perturb(middle: number, plus: number, minus: number, key: number, spread: number, fresh: number): void;
}
const PAGE = 65536;

/** Room for one swarm, and the machinery that walks it. */
export class Lanes {
  readonly brains: Float32Array; readonly state: Float32Array; readonly felt: Float32Array;
  /** How many ticks each creature's metronome is ahead of the swarm's. */
  readonly phase: Int32Array;
  /** What says where each creature's food falls. `live` gives all of them the same. */
  readonly keys: Uint32Array;
  #kernel: Kernel; #frame: Frame; #kind: BrainKind; #n: number; #middle: Float32Array;

  constructor(module: WebAssembly.Module, frame: Frame, kind: BrainKind, n: number) {
    const kernel = this.#kernel = new WebAssembly.Instance(module).exports as unknown as Kernel, size = brainSize(kind, frame), { memory } = kernel;
    this.#frame = frame; this.#kind = kind; this.#n = n;
    let at = Math.ceil(kernel.heap() / 16) * 16;
    const room = (numbers: number) => { const from = at; at = Math.ceil((at + 4 * numbers) / 16) * 16; return [from, numbers] as const; }, all = [n * size, stateSize(frame, n), feltSize(frame), size, n, n].map(room), short = at - memory.buffer.byteLength;
    if (short > 0) memory.grow(Math.ceil(short / PAGE));
    [this.brains, this.state, this.felt, this.#middle] = all.slice(0, 4).map(([from, numbers]) => new Float32Array(memory.buffer, from, numbers)) as [Float32Array, Float32Array, Float32Array, Float32Array];
    this.phase = new Int32Array(memory.buffer, ...all[4]!); this.keys = new Uint32Array(memory.buffer, ...all[5]!);
  }

  /** The world from here on. Follows what `runnerFor` works out before its first step. */
  live(ground: Ground, { drag, answer, limits = FREE, pull = null, shoves = null, course = null, blind = false }: Rules): void {
    const f = this.#frame, kernel = this.#kernel, eats = f.eats && course !== null, way = ground.hurdles, limited = eats || way !== undefined || !isFree(limits), ends = endsOf(f, limits), { foot } = ends, meals = mealsOf(f, limits.weight, course?.practice ?? false), { store, back } = eats ? meals : ends, hungry = eats || limits.energy !== null, rub = rubOf(f, limits.joints), slide = slideOf(ground, limits.grip), gusts = limited && shoves ? shoves : { at: [], push: [] };
    const same = (row: Float32Array) => row.every((n) => n === row[0]), level = [ground.height, ground.rise, ground.normalX, ground.normalY, slide].every(same);
    const wholes = [f.points, f.springs, f.muscles, f.inputs, brainSize(this.#kind, f), weightsIn(this.#kind, f), Number(this.#kind !== 'one-layer'), Number(limited), Number(hungry), Number(level), gusts.at.length, eats ? 1 + Number(blind) : 0, meals.next, Number(f.sees), Number(way !== undefined), f.own];
    for (let s = 0; s < f.springs; s++) wholes.push(f.a[s]!, f.b[s]!, f.muscle[s]!);
    wholes.push(...foot, ...gusts.at);
    const reals = [f.length, f.startX, Math.max(...f.y), f32(SPEC.world.dt * limits.weight), limits.air === FREE.air ? drag : f32(limits.air), answer, hungry ? store : 0, hungry ? back : 0, hungry ? f32(store * STORE.weak) : 0, meals.meal, meals.gone];
    for (let s = 0; s < f.springs; s++) { const m = f.muscle[s]!; reals.push(f.rest[s]!, pull && m >= 0 ? f32(f.reach[s]! * pull[m]!) : f.reach[s]!, limited ? rub[s]! : 0); }
    reals.push(...gusts.push, ...metronome(this.#kind));
    for (let c = 0; c < slide.length; c++) { reals.push(ground.height[c]!, ground.rise[c]!, ground.normalX[c]!, ground.normalY[c]!, slide[c]!); if (way) reals.push(way.over[c]!, way.overRise[c]!, way.overX[c]!, way.overY[c]!, way.loose[c]!, way.front[c]!, way.up[c]!, way.low[c]!); }
    new Int32Array(kernel.memory.buffer, kernel.whole(), wholes.length).set(wholes); this.keys.fill(course?.key ?? 0); new Float32Array(kernel.memory.buffer, kernel.real(), reals.length).set(reals); kernel.live();
  }
  /** Walks the whole swarm. With `brief`, creatures whose runs are all over are left where they are, which no score can tell. */
  walk(from: number, steps: number, brief: boolean): void { this.#kernel.walk(this.brains.byteOffset, this.state.byteOffset, this.felt.byteOffset, this.phase.byteOffset, this.keys.byteOffset, this.#n, from, steps, Number(brief)); }
  /** The two brains of a pair, whose noise has this key. */
  perturb(middle: Float32Array, pair: number, key: number, spread: number, fresh: boolean): void {
    const size = middle.length, plus = this.brains.byteOffset + 8 * pair * size;
    this.brains.set(middle, 2 * pair * size); this.brains.set(middle, (2 * pair + 1) * size); this.#middle.set(middle);
    if (pair) this.#kernel.perturb(this.#middle.byteOffset, plus, plus + 4 * size, key, spread, Number(fresh));
  }
}
