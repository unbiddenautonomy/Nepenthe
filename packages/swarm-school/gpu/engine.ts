/** The swarm on the visitor's GPU, behind the same interface as the twin. */
import { beatOf, brainSize, metronome, weightsIn } from '../core/brain.ts';
import { frameOf, type Frame } from '../core/body.ts';
import { worldIn, type Setup, type Swarm } from '../core/engine.ts';
import { slideOf, type Ground } from '../core/ground.ts';
import { courseKey, layOut } from '../core/hurdles.ts';
import { f32 } from '../core/maths.ts';
import { spreadOf, UPDATE, warmUp } from '../core/learners.ts';
import { ratesOf, TALLY } from '../core/pay.ts';
import { feltSize, stateSize, stride } from '../core/sim.ts';
import { METRONOME, SPEC } from '../core/spec.ts';
import { setOut, startOf } from '../core/start.ts';
import { endsOf, rubOf, SHOVE, shovesOf, STORE, type World } from '../core/world.ts';
import { newborn } from '../twin/engine.ts';
import { GpuClock, type Timing } from './clock.ts';
import { METHOD, NO_BEST, NO_MUSCLE, ROOM } from './constants.ts';
import { PROGRAMS, sourceOf, type Program } from './shaders.ts';

export type Pipelines = Record<Program, GPUComputePipeline>;

/** The most creatures whose brains fit in one binding on this device. Phones and old laptops grant less. */
export const roomFor = (device: GPUDevice, size: number): number => Math.floor(Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) / (4 * size));

/** Asks for a device with the room that a large swarm's brains need, and for a clock where there is one. */
export async function openDevice(gpu: GPU | undefined): Promise<GPUDevice | null> {
  const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!adapter) return null;
  const { maxStorageBufferBindingSize, maxBufferSize } = adapter.limits;
  return adapter.requestDevice({ requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize, maxBufferSize } }).catch(() => null);
}

/** Compiles every program without holding up the page. A mistake in one is thrown with its line. */
export async function compile(device: GPUDevice, workgroup?: number): Promise<Pipelines> {
  const made = await Promise.all(PROGRAMS.map(async (program) => {
    const module = device.createShaderModule({ label: program, code: sourceOf(program, workgroup) });
    const wrong = (await module.getCompilationInfo()).messages.filter((m) => m.type === 'error');
    if (wrong.length) throw new Error(wrong.map((m) => `${program}, line ${m.lineNum}: ${m.message}`).join('\n'));
    return [program, await device.createComputePipelineAsync({ label: program, layout: 'auto', compute: { module, entryPoint: program } })] as const;
  }));
  return Object.fromEntries(made) as Pipelines;
}

export class GpuEngine implements Swarm {
  readonly kind = 'gpu';
  spent: ((milliseconds: number) => void) | null = null;
  readonly device: GPUDevice;
  readonly workgroup: number;
  readonly clock: GpuClock;
  at = 0;
  #pipelines: Pipelines; #setup!: Setup; #frame!: Frame; #size = 0; #world!: World; #waiting = false; #generation = 0; #fades = { fade1: 1, fade2: 1 };
  #buffers: Record<string, GPUBuffer> = {}; #binds!: Record<Program, GPUBindGroup>;

  constructor(device: GPUDevice, pipelines: Pipelines, workgroup = 64) { this.device = device; this.#pipelines = pipelines; this.workgroup = workgroup; this.clock = new GpuClock(device); }

  get buffers(): Readonly<Record<string, GPUBuffer>> { return this.#buffers; }
  get frame(): Frame { return this.#frame; }

  async setup(s: Setup): Promise<void> {
    if (s.n % 2 || s.n < 4) throw new Error('A swarm is an even number of creatures, and at least four.');
    this.dispose();
    const frame = this.#frame = frameOf(s.body, [], s.sees), size = this.#size = brainSize(s.brain, frame), fours = stride(frame) / 4;
    if (s.n > roomFor(this.device, size)) throw new Error(`This device has room for ${roomFor(this.device, size)} brains of this size.`);
    this.#setup = s; this.setWorld(worldIn(s));
    const { STORAGE, UNIFORM, COPY_DST, COPY_SRC } = GPUBufferUsage;
    const make = (label: string, bytes: number, usage: number) => { this.#buffers[label] = this.device.createBuffer({ label, size: Math.max(16, bytes), usage: usage | COPY_DST | COPY_SRC }); };
    make('shape', 80, UNIFORM); make('body', BODY, UNIFORM); make('call', 16, UNIFORM); make('noise', 16, UNIFORM); make('change', 32, UNIFORM); make('life', LIFE, UNIFORM);
    make('ground', 4 * (s.sees ? 13 : 5) * SPEC.floor.cells, STORAGE); make('brains', 4 * s.n * size, STORAGE); make('state', 16 * s.n * fours, STORAGE); make('tallies', 4 * TALLY.size * s.n, STORAGE); make('starts', 16 * SPEC.learner.starts * fours, STORAGE);
    make('middle', 4 * size, STORAGE); make('memory', 8 * size, STORAGE); make('weights', 2 * s.n, STORAGE); make('felt', 4 * feltSize(frame), STORAGE);
    const shape = new DataView(new ArrayBuffer(80));
    [s.n, frame.points, frame.springs, frame.muscles, frame.inputs, size, fours, s.brain === 'one-layer' ? 0 : 1].forEach((n, i) => shape.setUint32(i * 4, n, true));
    shape.setFloat32(32, frame.length, true); shape.setFloat32(36, frame.startX, true); shape.setUint32(40, s.seed, true); shape.setUint32(44, weightsIn(s.brain, frame), true); shape.setUint32(48, frame.own, true); [Number(frame.sees), frame.voices, frame.feet.length, frame.round.length, Number(frame.side.includes(1))].forEach((n, i) => shape.setUint32(52 + 4 * i, n, true));
    this.#write('shape', shape.buffer);
    const bind = (program: Program, names: string[]) => this.device.createBindGroup({ label: program, layout: this.#pipelines[program].getBindGroupLayout(0), entries: names.map((name, binding) => ({ binding, resource: { buffer: this.#buffers[name]! } })) });
    this.#binds = {
      perturb: bind('perturb', ['shape', 'noise', 'middle', 'brains']), reset: bind('reset', ['shape', 'starts', 'state']),
      simulate: bind('simulate', ['shape', 'body', 'call', 'life', 'ground', 'brains', 'state', 'tallies', 'felt']), update: bind('update', ['shape', 'change', 'brains', 'weights', 'middle', 'memory', 'felt']),
    };
    this.setMiddle(newborn(s, frame)); this.reset();
  }

  setWorld(w: World): void { this.#world = w; this.#waiting = true; }

  take(from: GpuEngine): void {
    const encoder = this.device.createCommandEncoder(), to = this.#buffers['brains']!;
    encoder.copyBufferToBuffer(from.#buffers['brains']!, 0, to, 0, to.size);
    this.device.queue.submit([encoder.finish()]);
    this.setWorld(from.#world); this.#generation = from.#generation;
  }

  perturb(generation: number): void {
    const { method, n } = this.#setup, noise = new DataView(new ArrayBuffer(16)); this.#generation = generation;
    noise.setUint32(0, generation, true); noise.setUint32(4, method === 'random' ? 1 : 0, true); noise.setFloat32(8, spreadOf(method, this.#world.limits), true);
    this.#write('noise', noise.buffer);
    this.#dispatch('perturb', Math.ceil(this.#size / this.workgroup), n);
  }

  reset(): void {
    const { ground, limits, level } = this.#world, { seed } = this.#setup, frame = this.#frame, starts = new Float32Array(stateSize(frame, SPEC.learner.starts));
    if (level) this.#write('ground', groundData(layOut(frame, courseKey(seed, this.#generation), level), limits.grip)); else if (this.#waiting) this.#write('ground', groundData(ground, limits.grip));
    if (this.#waiting) { this.#write('body', this.#bodyData()); this.#waiting = false; }
    for (let k = 0; k < SPEC.learner.starts; k++) setOut(frame, starts, k, startOf(seed, this.#generation, k), limits);
    this.#write('starts', starts.buffer); this.#write('life', this.#lifeData());
    this.#write('felt', new ArrayBuffer(this.#buffers['felt']!.size)); this.at = 0;
    this.#dispatch('reset', Math.ceil(this.#setup.n / this.workgroup));
  }

  step(steps: number): void { this.#slice(steps); }
  /** The same, and how many milliseconds of the GPU's time it took. */
  timed(steps: number): Promise<number> {
    const timing = this.clock.time();
    this.#slice(steps, timing);
    return timing.took();
  }
  #slice(steps: number, timing?: Timing): void {
    if (steps % SPEC.world.tick) throw new Error(`A slice is a multiple of ${SPEC.world.tick} steps.`);
    this.run(steps, timing);
  }
  /** Any number of steps, for the parity check alone. */
  run(steps: number, timing?: Timing): void {
    this.#write('call', Uint32Array.of(this.at, steps, 0, 0).buffer);
    this.#dispatch('simulate', Math.ceil(this.#setup.n / this.workgroup), 1, timing);
    this.at += steps;
  }

  tallies(): Promise<Float32Array> { return this.read('tallies'); }

  update(pairWeights: Float32Array): void {
    const { method, n } = this.#setup, change = new DataView(new ArrayBuffer(32)), pair = pairWeights.findIndex((w) => w !== 0);
    change.setUint32(0, METHOD[method], true); change.setUint32(4, method === 'random' && pair >= 0 ? 2 * pair + (pairWeights[pair]! < 0 ? 1 : 0) : NO_BEST, true);
    change.setFloat32(8, UPDATE.unspread(method, this.#world.limits), true); change.setFloat32(12, UPDATE.esScale(n, this.#world.limits), true); change.setFloat32(24, UPDATE.esRate(n), true); change.setFloat32(28, UPDATE.newest(this.#generation), true);
    if (method === 'es') warmUp(this.#fades).forEach((c, i) => change.setFloat32(16 + 4 * i, c, true));
    this.#write('change', change.buffer); this.#write('weights', pairWeights.slice().buffer);
    this.#dispatch('update', Math.ceil(this.#size / this.workgroup));
  }

  middle(): Promise<Float32Array> { return this.read('middle'); }
  state(): Promise<Float32Array> { return this.read('state'); }
  /** The state of one creature alone, which is cheap enough to ask for in every frame. */
  creature(i: number): Promise<Float32Array> { const bytes = 4 * stride(this.#frame); return this.read('state', i * bytes, bytes); }
  setMiddle(brain: Float32Array): void {
    this.#write('middle', brain.slice().buffer); this.#write('memory', new ArrayBuffer(8 * this.#size));
    this.#fades = { fade1: 1, fade2: 1 };
  }

  /** Copies one of the buffers back, or a part of it, counted in bytes. */
  async read(name: string, start = 0, size = this.#buffers[name]!.size - start): Promise<Float32Array> {
    const to = this.device.createBuffer({ label: `${name} copy`, size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(this.#buffers[name]!, start, to, 0, size);
    this.device.queue.submit([encoder.finish()]);
    await to.mapAsync(GPUMapMode.READ);
    const copy = new Float32Array(to.getMappedRange()).slice();
    to.destroy();
    return copy;
  }
  /** Writes one of the buffers, for tests that start both engines from the same place. */
  write(name: string, numbers: Float32Array): void { this.#write(name, numbers.slice().buffer); }

  dispose(): void { for (const b of Object.values(this.#buffers)) b.destroy(); this.#buffers = {}; }

  #write(name: string, data: ArrayBuffer): void { this.device.queue.writeBuffer(this.#buffers[name]!, 0, data); }
  #dispatch(program: Program, x: number, y = 1, timing?: Timing): void {
    const spent = program === 'reset' ? null : this.spent;
    if (spent) timing ??= this.clock.time();
    const encoder = this.device.createCommandEncoder(), pass = encoder.beginComputePass(timing?.pass);
    pass.setPipeline(this.#pipelines[program]); pass.setBindGroup(0, this.#binds[program]); pass.dispatchWorkgroups(x, y); pass.end();
    timing?.close(encoder);
    this.device.queue.submit([encoder.finish()]);
    if (spent) void timing!.took().then(spent, () => {});
  }
  /** Follows `Body` in common.wgsl. */
  #bodyData(): ArrayBuffer {
    const { mostPoints, mostSprings } = SPEC.body, f = this.#frame, { pull: strength, limits } = this.#world, rub = rubOf(f, limits.joints), beats = beatOf(f, limits), beat = metronome(this.#setup.brain, beats), data = new DataView(new ArrayBuffer(BODY)); let from = 0;
    /** One list of rows of four, of which `rows` have a place and `many` are there. */
    const list = (rows: number, many: number, row: (i: number) => readonly number[], how: 'setFloat32' | 'setUint32' | 'setInt32' = 'setFloat32') => { for (let i = 0; i < many; i++) row(i).forEach((n, k) => data[how](from + 16 * i + 4 * k, n, true)); from += 16 * rows; };
    list(mostPoints, f.points, (p) => [f.mass[p]!, f.light[p]!]);
    list(mostSprings, f.springs, (s) => [f.a[s]!, f.b[s]!, f.muscle[s]! < 0 ? NO_MUSCLE : f.muscle[s]!], 'setUint32');
    list(mostSprings, f.springs, (s) => [f.rest[s]!, strength && f.muscle[s]! >= 0 ? f32(f.reach[s]! * strength[f.muscle[s]!]!) : f.reach[s]!, rub[s]!, f.stiff[s]!]);
    list(mostSprings, f.muscles, (m) => [f.voice[m]!, f.side[m]!], 'setUint32');
    list(ROOM.mirrors, Math.ceil(f.mirror.length / 4), (i) => [...f.mirror.subarray(4 * i, 4 * i + 4)], 'setUint32');
    list(mostPoints, f.feet.length, (i) => [f.feet[i]!], 'setUint32');
    list(ROOM.triangles, f.round.length, (t) => [...f.triangles.subarray(3 * t, 3 * t + 3), f.round[t]!], 'setInt32');
    list(SPEC.brain.longest, beats, (tick) => [tick, tick + beats / 2].flatMap((at) => [...beat.subarray(METRONOME * (at % beats), METRONOME * (at % beats) + METRONOME)]));
    return data.buffer;
  }
  /** Follows runnerFor(), and `Life` in simulate.wgsl. Energy without end is a store of 0, of which nothing is ever weak. */
  #lifeData(): ArrayBuffer {
    const { limits, level } = this.#world, frame = this.#frame, { foot, store, back } = endsOf(frame, limits), data = new DataView(new ArrayBuffer(LIFE)), shoves = limits.shoves ? shovesOf(this.#setup.seed, this.#generation) : null;
    const { pace, keeps, adds, often, force, load, energy, effort, landing, shake, haste, scuff, bears } = ratesOf(frame, limits);
    [f32(SPEC.world.dt * limits.weight), Math.max(...frame.y), f32(limits.air), ...(limits.energy === null ? [0, 0, 0] : [store, back, f32(store * STORE.weak)]), pace, keeps, adds, often, force, load, energy, effort, landing, shake, haste, scuff, bears].forEach((n, i) => data.setFloat32(4 * i, n, true));
    [foot.reduce((bits, is, p) => bits | (is << p), 0), Number(Boolean(level)), Number(limits.fragility > 0), beatOf(frame, limits), shoves?.at.length ?? 0].forEach((n, i) => data.setUint32(76 + 4 * i, n, true));
    shoves?.at.forEach((step, i) => { data.setUint32(96 + 4 * i, step, true); data.setFloat32(96 + 4 * (SHOVE.count + i), shoves.push[i]!, true); });
    return data.buffer;
  }
}
/** The bytes of what is written above. */
const BODY = 16 * (2 * SPEC.body.mostPoints + 3 * SPEC.body.mostSprings + ROOM.mirrors + ROOM.triangles + SPEC.brain.longest), LIFE = 96 + 8 * SHOVE.count;

/** Each cell's height, rise and normal, then what is left of a pressed point's sideways speed. On a course, what hangs overhead in the same way, then what a creature sees and whether any point may touch. */
function groundData(g: Ground, grip: number): ArrayBuffer {
  const cells = g.height.length, way = g.hurdles, data = new Float32Array((way ? 13 : 5) * cells);
  for (let i = 0; i < cells; i++) data.set([g.height[i]!, g.rise[i]!, g.normalX[i]!, g.normalY[i]!], 4 * i);
  data.set(slideOf(g, grip), 4 * cells);
  if (way) for (let i = 0; i < cells; i++) { data.set([way.over[i]!, way.overRise[i]!, way.overX[i]!, way.overY[i]!], 5 * cells + 4 * i); data.set([way.front[i]!, way.up[i]!, way.low[i]!, way.loose[i]!], 9 * cells + 4 * i); }
  return data.buffer;
}
