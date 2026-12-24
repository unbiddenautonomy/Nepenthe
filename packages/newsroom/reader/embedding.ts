import { MODEL } from './model.ts';
import { unnamed } from './rooms.ts';
import type { FromWorker, ToWorker } from './worker.ts';

/** The model file and the WebAssembly that runs it, as they cross the network. Shown before anything is fetched. */
export const DOWNLOAD = { model: MODEL.bytes, runtime: 3_700_000 };

/** The embedding model behind a plain promise. Nothing is fetched until `load`, and no text leaves the device. */
export class Embedder {
  private readonly worker: Worker;
  private readonly waiting = new Map<number, { done(v: Float32Array): void; fail(e: Error): void }>();
  private next = 1;
  private loading: Promise<void> | undefined;

  constructor(worker: Worker) {
    this.worker = worker;
  }

  /** Fetches the model once, however often it is asked. A load that failed can be tried again. */
  load(from: { runtime: string; models: string | null }, progress: (share: number) => void): Promise<void> {
    this.loading ??= new Promise<void>((done, fail) => {
      this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'progress') progress(Math.min(1, data.loaded / MODEL.bytes));
        else if (data.type === 'ready') done();
        else if (data.type === 'vector') { this.waiting.get(data.id)?.done(data.vector); this.waiting.delete(data.id); }
        else if (data.id !== undefined) { this.waiting.get(data.id)?.fail(new Error(data.why)); this.waiting.delete(data.id); }
        else { this.loading = undefined; fail(new Error(data.why)); }
      };
      this.worker.onerror = (e) => { this.loading = undefined; fail(new Error(e.message || 'The reader could not start')); };
      this.send({ type: 'load', ...from });
    });
    return this.loading;
  }

  /** A line as 384 numbers. */
  read(text: string): Promise<Float32Array> {
    return new Promise((done, fail) => {
      const id = this.next++;
      this.waiting.set(id, { done, fail });
      this.send({ type: 'read', id, text: unnamed(text) });
    });
  }

  private send(m: ToWorker): void { this.worker.postMessage(m); }
}
