/** How long the GPU spends on a piece of work: by its own clock where it has one, and by the wait where it has not. */
export interface Timing {
  /** For the pass that is timed. */
  pass: GPUComputePassDescriptor;
  /** Called after that pass and before the encoder finishes. */
  close(encoder: GPUCommandEncoder): void;
  /** Called once the work is submitted. Milliseconds. */
  took(): Promise<number>;
}
interface Slot { at: number; times: GPUBuffer; copy: GPUBuffer }

const SLOTS = 8, BYTES = 16;

export class GpuClock {
  /** Whether the GPU has a clock of its own. */
  readonly exact: boolean;
  #device: GPUDevice; #set: GPUQuerySet | null = null; #free: Slot[] = []; #cleared = 0;

  constructor(device: GPUDevice) {
    this.#device = device; this.exact = device.features.has('timestamp-query');
    if (!this.exact) return;
    this.#set = device.createQuerySet({ label: 'clock', type: 'timestamp', count: 2 * SLOTS });
    const { QUERY_RESOLVE, COPY_SRC, COPY_DST, MAP_READ } = GPUBufferUsage;
    for (let at = 0; at < SLOTS; at++) this.#free.push({ at, times: device.createBuffer({ size: BYTES, usage: QUERY_RESOLVE | COPY_SRC }), copy: device.createBuffer({ size: BYTES, usage: COPY_DST | MAP_READ }) });
  }

  time(): Timing {
    const slot = this.#free.pop(), set = this.#set, asked = performance.now();
    /** The GPU takes work in turn, so a piece starts when it is asked for or when the one before it ends. */
    const wait = async () => { await this.#device.queue.onSubmittedWorkDone(); const now = performance.now(), took = now - Math.max(asked, this.#cleared); this.#cleared = now; return took; };
    if (!slot || !set) return { pass: {}, close: () => {}, took: wait };
    return {
      pass: { timestampWrites: { querySet: set, beginningOfPassWriteIndex: 2 * slot.at, endOfPassWriteIndex: 2 * slot.at + 1 } },
      close: (encoder) => { encoder.resolveQuerySet(set, 2 * slot.at, 2, slot.times, 0); encoder.copyBufferToBuffer(slot.times, 0, slot.copy, 0, BYTES); },
      took: async () => {
        const waited = wait();
        await slot.copy.mapAsync(GPUMapMode.READ);
        const [from, to] = new BigUint64Array(slot.copy.getMappedRange()) as unknown as [bigint, bigint], took = Number(to - from) / 1e6;
        slot.copy.unmap(); this.#free.push(slot);
        // The standard allows a clock that jumps, so a time that cannot be right gives way to the wait.
        return took > 0 && took < 10_000 ? took : waited;
      },
    };
  }
}
