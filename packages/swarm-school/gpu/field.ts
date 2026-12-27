/** Draws the replay and its floor from the GPU's own memory. */
import { SPEC } from '../core/spec.ts';
import type { GpuEngine } from './engine.ts';
import { drawingSource } from './shaders.ts';

/** Red, green, blue and alpha, each from 0 to 1. */
export type Colour = readonly [number, number, number, number];
export interface View {
  /** The place in the middle of the canvas, in the world's units, and how many units the canvas is wide. */
  x: number; y: number; wide: number;
}
/** The crowd is drawn thin in one colour. The star, which is one creature of it, is drawn thick: its muscles, then its plain springs and joints. */
export interface Ink { thick: number; thickStar: number; line: number; /** How much of a creature is left once its run is over. */ pale: number; crowd: Colour; muscle: Colour; bone: Colour; floor: Colour; edge: Colour; ice: Colour }
type Pens = Record<'surface' | 'spring' | 'joint', GPURenderPipeline>;
const SAMPLES = 4;

export class GpuField {
  #device: GPUDevice; #context: GPUCanvasContext; #pipelines: Pens; #view: GPUBuffer;
  /** Pictures sent and not finished. */
  #waiting = 0; #creatures = 0;
  #smooth: GPUTexture | null = null; #of: GpuEngine | null = null; #binds!: Record<keyof Pens, GPUBindGroup>;

  private constructor(device: GPUDevice, context: GPUCanvasContext, pipelines: Pens) {
    this.#device = device; this.#context = context; this.#pipelines = pipelines;
    this.#view = device.createBuffer({ label: 'view', size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  /** The canvas can be handed from a lost device to its successor. */
  static async open(device: GPUDevice, canvas: HTMLCanvasElement): Promise<GpuField> {
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
    if (!context) throw new Error('This canvas cannot be drawn on by the GPU.');
    const format = navigator.gpu.getPreferredCanvasFormat(), module = device.createShaderModule({ label: 'draw', code: drawingSource() });
    context.configure({ device, format, alphaMode: 'premultiplied' });
    const over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    const pipeline = (entryPoint: string, paint = 'paint') => device.createRenderPipelineAsync({ label: entryPoint, layout: 'auto', vertex: { module, entryPoint }, fragment: { module, entryPoint: paint, targets: [{ format, blend: { color: over, alpha: over } }] }, primitive: { topology: 'triangle-list' }, multisample: { count: SAMPLES } });
    const [surface, spring, joint] = await Promise.all([pipeline('surface', 'lay'), pipeline('spring'), pipeline('joint')]);
    return new GpuField(device, context, { surface, spring, joint });
  }

  /** Draws nothing while two pictures are still being drawn, so that a slow GPU drops frames and does not fall behind. */
  draw(replay: GpuEngine, creatures: number, star: number, view: View, ink: Ink): void {
    const { canvas } = this.#context, { width, height } = canvas;
    if (!width || !height || this.#waiting > 1) return;
    if (this.#of !== replay) {
      this.#of = replay;
      const b = replay.buffers, bind = (pen: keyof Pens, names: Record<number, GPUBuffer>) => this.#device.createBindGroup({ layout: this.#pipelines[pen].getBindGroupLayout(0), entries: Object.entries(names).map(([binding, buffer]) => ({ binding: Number(binding), resource: { buffer } })) });
      this.#binds = { surface: bind('surface', { 2: this.#view, 4: b['ground']! }), spring: bind('spring', { 0: b['shape']!, 1: b['body']!, 2: this.#view, 3: b['state']! }), joint: bind('joint', { 0: b['shape']!, 2: this.#view, 3: b['state']! }) };
    }
    if (this.#smooth?.width !== width || this.#smooth.height !== height) {
      this.#smooth?.destroy();
      this.#smooth = this.#device.createTexture({ size: [width, height], sampleCount: SAMPLES, format: this.#context.getConfiguration()!.format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    }
    this.#creatures = creatures;
    const numbers = new Float32Array(36), across = 2 / view.wide, flat = ([r, g, b, a]: Colour) => [r * a, g * a, b * a, a];
    numbers.set([view.x, view.y, across, (across * width) / height, width, height, ink.thick, ink.thickStar, ...[ink.crowd, ink.muscle, ink.bone, ink.floor, ink.edge, ink.ice].flatMap(flat)]);
    numbers[34] = ink.line; numbers[35] = ink.pale; new Uint32Array(numbers.buffer).set([creatures, star], 32);
    this.#device.queue.writeBuffer(this.#view, 0, numbers);
    this.again();
    this.#waiting++; void this.#device.queue.onSubmittedWorkDone().then(() => { this.#waiting--; }, () => {});
  }

  /** The last picture once more, for whoever has to read the canvas straight after it is drawn. */
  again(): void {
    if (!this.#of || !this.#smooth) return;
    const encoder = this.#device.createCommandEncoder(), pass = encoder.beginRenderPass({ colorAttachments: [{ view: this.#smooth.createView(), resolveTarget: this.#context.getCurrentTexture().createView(), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' }] });
    const { springs, points } = this.#of.frame, corners = { surface: 6 * SPEC.floor.cells, spring: 6 * this.#creatures * springs, joint: 6 * points };
    for (const pen of ['surface', 'spring', 'joint'] as const) { pass.setPipeline(this.#pipelines[pen]); pass.setBindGroup(0, this.#binds[pen]); pass.draw(corners[pen]); }
    pass.end(); this.#device.queue.submit([encoder.finish()]);
  }
}
