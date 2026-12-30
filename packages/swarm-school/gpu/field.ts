/** Draws the replay from the GPU's own memory, and the floor under it. */
import { STRETCH, type Track } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import type { GpuEngine } from './engine.ts';
import { drawingSource } from './shaders.ts';

/** Red, green, blue and alpha, each from 0 to 1. */
export type Colour = readonly [number, number, number, number];
export interface View {
  /** The place in the middle of the canvas, in the world's units, and how many units the canvas is wide. */
  x: number; y: number; wide: number;
}
/** Most of a swarm is a haze in one colour. The first `herd` of it are solid, each a step further from `front` to `back`, so that a visitor can tell one from the next. */
export interface Ink { thick: number; line: number; /** How much of a creature is left once its run is over. */ pale: number; herd: number; front: Colour; back: Colour; crowd: Colour; floor: Colour; edge: Colour; ice: Colour }
type Pens = Record<'surface' | 'spring', GPURenderPipeline>;
const SAMPLES = 4;

export class GpuField {
  #device: GPUDevice; #context: GPUCanvasContext; #pipelines: Pens; #view: GPUBuffer; #stretch: GPUBuffer; #girth: GPUBuffer; #track: Track | null = null; /** How many times the floor's stretch is laid to fill the view. */ #turns = 0;
  /** Pictures sent and not finished. */
  #waiting = 0; #creatures = 0;
  #smooth: GPUTexture | null = null; #of: GpuEngine | null = null; #binds!: Record<keyof Pens, GPUBindGroup>;

  private constructor(device: GPUDevice, context: GPUCanvasContext, pipelines: Pens) {
    this.#device = device; this.#context = context; this.#pipelines = pipelines;
    this.#view = device.createBuffer({ label: 'view', size: 160, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.#girth = device.createBuffer({ label: 'girth', size: 4 * SPEC.body.mostSprings, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.#stretch = device.createBuffer({ label: 'stretch', size: 16 * STRETCH.long, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }

  /** The canvas can be handed from a lost device to its successor. */
  static async open(device: GPUDevice, canvas: HTMLCanvasElement): Promise<GpuField> {
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) throw new Error('This canvas cannot be drawn on by the GPU.');
    const format = navigator.gpu.getPreferredCanvasFormat(), module = device.createShaderModule({ label: 'draw', code: drawingSource() });
    context.configure({ device, format, alphaMode: 'premultiplied' });
    const over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    const pipeline = (entryPoint: string, paint = 'paint') => device.createRenderPipelineAsync({ label: entryPoint, layout: 'auto', vertex: { module, entryPoint }, fragment: { module, entryPoint: paint, targets: [{ format, blend: { color: over, alpha: over } }] }, primitive: { topology: 'triangle-list' }, multisample: { count: SAMPLES } });
    const [surface, spring] = await Promise.all([pipeline('surface', 'lay'), pipeline('spring')]);
    return new GpuField(device, context, { surface, spring });
  }

  /** `girths` is how thick each spring is, in the world's units. Draws nothing while two pictures are still being drawn, so that a slow GPU drops frames and does not fall behind. */
  draw(replay: GpuEngine, creatures: number, girths: Float32Array<ArrayBuffer>, track: Track, view: View, ink: Ink): void {
    const { canvas } = this.#context, { width, height } = canvas;
    if (!width || !height || this.#waiting > 1) return;
    if (this.#of !== replay) {
      this.#of = replay;
      const b = replay.buffers, bind = (pen: keyof Pens, names: Record<number, GPUBuffer>) => this.#device.createBindGroup({ layout: this.#pipelines[pen].getBindGroupLayout(0), entries: Object.entries(names).map(([binding, buffer]) => ({ binding: Number(binding), resource: { buffer } })) });
      this.#binds = { surface: bind('surface', { 2: this.#view, 4: this.#stretch }), spring: bind('spring', { 0: b['shape']!, 1: b['body']!, 2: this.#view, 3: b['state']!, 5: this.#girth }) };
    }
    if (this.#smooth?.width !== width || this.#smooth.height !== height) {
      this.#smooth?.destroy();
      this.#smooth = this.#device.createTexture({ size: [width, height], sampleCount: SAMPLES, format: this.#context.getConfiguration()!.format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    }
    this.#creatures = creatures;
    if (this.#track !== track) {
      this.#track = track; const { ground } = track;
      this.#device.queue.writeBuffer(this.#stretch, 0, Float32Array.from({ length: 4 * STRETCH.long }, (_, k) => { const i = STRETCH.from + (k >> 2); return [ground.height[i]!, ground.rise[i]!, Number(ground.slide[i]! > 0.5), 0][k % 4]!; }));
    }
    const numbers = new Float32Array(40), across = 2 / view.wide, flat = ([r, g, b, a]: Colour) => [r * a, g * a, b * a, a], { start, cell } = SPEC.floor, left = start + STRETCH.from * cell, turnOf = (x: number) => Math.floor((x - left) / track.long), first = turnOf(view.x - view.wide / 2);
    this.#turns = turnOf(view.x + view.wide / 2) - first + 1;
    numbers.set([view.x, view.y, across, (across * width) / height, width, height, 0, 0, ...[ink.crowd, ink.floor, ink.edge, ink.ice, ink.front].flatMap(flat), ...ink.back.slice(0, 3), ink.herd]);
    numbers.set([ink.thick, ink.line, ink.pale, left, track.long, track.climb, first], 33); new Uint32Array(numbers.buffer)[32] = creatures;
    this.#device.queue.writeBuffer(this.#view, 0, numbers); this.#device.queue.writeBuffer(this.#girth, 0, girths);
    this.again();
    this.#waiting++; void this.#device.queue.onSubmittedWorkDone().then(() => { this.#waiting--; }, () => {});
  }

  /** The last picture once more, for whoever has to read the canvas straight after it is drawn. */
  again(): void {
    if (!this.#of || !this.#smooth) return;
    const encoder = this.#device.createCommandEncoder(), pass = encoder.beginRenderPass({ colorAttachments: [{ view: this.#smooth.createView(), resolveTarget: this.#context.getCurrentTexture().createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }] });
    const runs = { surface: { corners: 6 * STRETCH.long, times: this.#turns }, spring: { corners: 6 * this.#creatures * this.#of.frame.springs, times: 1 } };
    for (const pen of ['surface', 'spring'] as const) { pass.setPipeline(this.#pipelines[pen]); pass.setBindGroup(0, this.#binds[pen]); pass.draw(runs[pen].corners, runs[pen].times); }
    pass.end(); this.#device.queue.submit([encoder.finish()]);
  }
}
