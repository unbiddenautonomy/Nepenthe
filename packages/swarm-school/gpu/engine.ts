/** The swarm on the visitor's GPU, behind the same interface as the twin. */
import { brainSize, metronome, weightsIn } from '../core/brain.ts';
import { frameOf, type Frame } from '../core/body.ts';
import { worldIn, type Setup, type Swarm } from '../core/engine.ts';
import { courseOf, mealsOf } from '../core/food.ts';
import { slideOf, type Ground } from '../core/ground.ts';
import { courseKey, layOut } from '../core/hurdles.ts';
import { f32 } from '../core/maths.ts';
import { spreadOf, UPDATE, warmUp } from '../core/learners.ts';
import { feltSize, stride } from '../core/sim.ts';
import { SPEC } from '../core/spec.ts';
import { endsOf, isFree, rubOf, SHOVE, shovesOf, STORE, type World } from '../core/world.ts';
import { startOf } from '../twin/engine.ts';
import { GpuClock, type Timing } from './clock.ts';
import { METHOD, NO_BEST, NO_MUSCLE } from './constants.ts';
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
    const frame = this.#frame = frameOf(s.body, [], s.eats, s.sees), size = this.#size = brainSize(s.brain, frame), fours = stride(frame) / 4;
    if (s.n > roomFor(this.device, size)) throw new Error(`This device has room for ${roomFor(this.device, size)} brains of this size.`);
    this.#setup = s; this.setWorld(worldIn(s));
    const { STORAGE, UNIFORM, COPY_DST, COPY_SRC } = GPUBufferUsage;
    const make = (label: string, bytes: number, usage: number) => { this.#buffers[label] = this.device.createBuffer({ label, size: Math.max(16, bytes), usage: usage | COPY_DST | COPY_SRC }); };
    make('shape', 64, UNIFORM); make('body', this.#bodyData().byteLength, UNIFORM); make('call', 16, UNIFORM); make('noise', 16, UNIFORM); make('change', 32, UNIFORM); make('limits', LIMITS, UNIFORM);
    make('ground', 4 * (s.sees ? 13 : 5) * SPEC.floor.cells, STORAGE); make('brains', 4 * s.n * size, STORAGE); make('state', 16 * s.n * fours, STORAGE); make('scores', 4 * s.n, STORAGE);
    make('middle', 4 * size, STORAGE); make('memory', 8 * size, STORAGE); make('weights', 2 * s.n, STORAGE); make('felt', 4 * feltSize(frame), STORAGE);
    const shape = new DataView(new ArrayBuffer(64));
    [s.n, frame.points, frame.springs, frame.muscles, frame.inputs, size, fours, s.brain === 'one-layer' ? 0 : 1].forEach((n, i) => shape.setUint32(i * 4, n, true));
    shape.setFloat32(32, frame.length, true); shape.setFloat32(36, frame.startX, true); shape.setUint32(40, s.seed, true); shape.setUint32(44, weightsIn(s.brain, frame), true); shape.setUint32(48, frame.own, true); shape.setUint32(52, Number(frame.sees), true);
    this.#write('shape', shape.buffer);
    const walk = ['shape', 'body', 'call', 'ground', 'brains', 'state', 'scores', 'felt'], bind = (program: Program, names: string[]) => this.device.createBindGroup({ label: program, layout: this.#pipelines[program].getBindGroupLayout(0), entries: names.map((name, binding) => ({ binding, resource: { buffer: this.#buffers[name]! } })) });
    this.#binds = {
      perturb: bind('perturb', ['shape', 'noise', 'middle', 'brains']), reset: bind('reset', ['shape', 'body', 'state']),
      simulate: bind('simulate', walk), limited: bind('limited', [...walk, 'limits']), update: bind('update', ['shape', 'change', 'brains', 'weights', 'middle', 'memory', 'felt']),
    };
    this.setMiddle(startOf(s, frame)); this.reset();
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
    noise.setUint32(0, generation, true); noise.setUint32(4, method === 'random' ? 1 : 0, true); noise.setFloat32(8, spreadOf(method), true);
    this.#write('noise', noise.buffer);
    this.#dispatch('perturb', Math.ceil(this.#size / this.workgroup), n);
  }

  reset(): void {
    const { ground, limits, level } = this.#world;
    if (level) this.#write('ground', groundData(layOut(this.#frame, courseKey(this.#setup.seed, this.#generation), level), limits.grip)); else if (this.#waiting) this.#write('ground', groundData(ground, limits.grip));
    if (this.#waiting) { this.#write('body', this.#bodyData()); this.#waiting = false; }
    if (this.#limited) this.#write('limits', this.#limitsData());
    this.#write('felt', new ArrayBuffer(this.#buffers['felt']!.size)); this.at = 0;
    this.#dispatch('reset', Math.ceil(this.#setup.n / this.workgroup));
  }

  get #limited(): boolean { return this.#frame.eats || this.#frame.sees || !isFree(this.#world.limits); }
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
    this.#dispatch(this.#limited ? 'limited' : 'simulate', Math.ceil(this.#setup.n / this.workgroup), 1, timing);
    this.at += steps;
  }

  scores(): Promise<Float32Array> { return this.read('scores'); }

  update(pairWeights: Float32Array): void {
    const { method, n } = this.#setup, change = new DataView(new ArrayBuffer(32)), pair = pairWeights.findIndex((w) => w !== 0);
    change.setUint32(0, METHOD[method], true); change.setUint32(4, method === 'random' && pair >= 0 ? 2 * pair + (pairWeights[pair]! < 0 ? 1 : 0) : NO_BEST, true);
    change.setFloat32(8, UPDATE.unspread(method), true); change.setFloat32(12, UPDATE.esScale(n), true); change.setFloat32(24, UPDATE.esRate(n), true); change.setFloat32(28, UPDATE.newest(this.#generation), true);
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
  #bodyData(): ArrayBuffer {
    const { mostPoints, mostSprings } = SPEC.body, f = this.#frame, { pull: strength, limits } = this.#world, rub = rubOf(f, limits.joints), beat = metronome(this.#setup?.brain ?? 'network'), data = new DataView(new ArrayBuffer(16 * (mostPoints + 2 * mostSprings) + beat.byteLength));
    f.x.forEach((x, p) => { data.setFloat32(16 * p, x, true); data.setFloat32(16 * p + 4, f.y[p]!, true); });
    f.rest.forEach((long, s) => {
      const ends = 16 * (mostPoints + s), pull = 16 * (mostPoints + mostSprings + s), m = f.muscle[s]!;
      [f.a[s]!, f.b[s]!, m < 0 ? NO_MUSCLE : m].forEach((n, i) => data.setUint32(ends + 4 * i, n, true));
      data.setFloat32(pull, long, true); data.setFloat32(pull + 4, strength && m >= 0 ? f32(f.reach[s]! * strength[m]!) : f.reach[s]!, true); data.setFloat32(pull + 8, rub[s]!, true);
    });
    beat.forEach((n, i) => data.setFloat32(16 * (mostPoints + 2 * mostSprings) + 4 * i, n, true));
    return data.buffer;
  }
  /** Follows runnerFor(). Energy without end is a store of 0, of which nothing is ever weak. */
  #limitsData(): ArrayBuffer {
    const { limits } = this.#world, frame = this.#frame, course = courseOf(this.#setup.seed, this.#generation), ends = endsOf(frame, limits), { foot } = ends, meals = mealsOf(frame, limits.weight, course.practice), { store, back } = frame.eats ? meals : ends, data = new DataView(new ArrayBuffer(LIMITS));
    [f32(SPEC.world.dt * limits.weight), Math.max(...frame.y), f32(limits.air), ...(limits.energy === null && !frame.eats ? [0, 0, 0] : [store, back, f32(store * STORE.weak)])].forEach((n, i) => data.setFloat32(4 * i, n, true));
    data.setUint32(24, foot.reduce((bits, is, p) => bits | (is << p), 0), true); data.setUint32(28, frame.eats ? (course.practice ? 2 : 1) : 0, true);
    data.setUint32(LAST, course.key, true); [meals.next, meals.meal, meals.gone].forEach((n, i) => data.setFloat32(LAST + 4 + 4 * i, n, true)); data.setUint32(LAST + 16, Number(Boolean(this.#world.level)), true);
    const shoves = limits.shoves ? shovesOf(this.#setup.seed, this.#generation) : null;
    for (let i = 0; i < SHOVE.count; i++) { data.setUint32(32 + 4 * i, shoves ? shoves.at[i]! : NEVER, true); data.setFloat32(32 + 4 * (SHOVE.count + i), shoves ? shoves.push[i]! : 0, true); }
    return data.buffer;
  }
}
/** A step that no episode reaches, and the bytes of what only the program with limits reads. */
const NEVER = 0xffffffff, LAST = 32 + 8 * SHOVE.count, LIMITS = LAST + 32;

/** Each cell's height, rise and normal, then what is left of a pressed point's sideways speed. On a course, what hangs overhead in the same way, then what a creature sees and whether any point may touch. */
function groundData(g: Ground, grip: number): ArrayBuffer {
  const cells = g.height.length, way = g.hurdles, data = new Float32Array((way ? 13 : 5) * cells);
  for (let i = 0; i < cells; i++) data.set([g.height[i]!, g.rise[i]!, g.normalX[i]!, g.normalY[i]!], 4 * i);
  data.set(slideOf(g, grip), 4 * cells);
  if (way) for (let i = 0; i < cells; i++) { data.set([way.over[i]!, way.overRise[i]!, way.overX[i]!, way.overY[i]!], 5 * cells + 4 * i); data.set([way.front[i]!, way.up[i]!, way.low[i]!, way.loose[i]!], 9 * cells + 4 * i); }
  return data.buffer;
}
