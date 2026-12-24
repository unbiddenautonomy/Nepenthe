/** The embedding model's own thread. It only turns lines into numbers: what they mean for the market is judged outside. */
import { env, pipeline } from '@huggingface/transformers';
import { MODEL } from './model.ts';

export type ToWorker =
  /** Folders ending in a slash. `runtime` holds the WebAssembly files, `models` the model's, or null to fetch it from its publisher. */
  | { type: 'load'; runtime: string; models: string | null }
  | { type: 'read'; id: number; text: string };
export type FromWorker =
  | { type: 'progress'; loaded: number }
  | { type: 'ready' }
  | { type: 'vector'; id: number; vector: Float32Array }
  | { type: 'failed'; id?: number; why: string };

const say = (m: FromWorker) => postMessage(m);
let run: Awaited<ReturnType<typeof pipeline<'feature-extraction'>>> | undefined;

addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'load') {
      const wasm = env.backends.onnx.wasm!;
      wasm.wasmPaths = { mjs: `${data.runtime}ort-wasm-simd-threaded.mjs`, wasm: `${data.runtime}ort-wasm-simd-threaded.wasm` };
      // One short line needs one thread, and more would need headers the site does not send.
      wasm.numThreads = 1;
      env.allowLocalModels = false;
      // The browser keeps the runtime by itself, and some pages may not run a script from a blob.
      env.useWasmCache = false;
      if (data.models !== null) { env.remoteHost = data.models; env.remotePathTemplate = '{model}/'; }
      const files = new Map<string, number>();
      run = await pipeline('feature-extraction', MODEL.name, {
        revision: MODEL.revision, dtype: MODEL.dtype, device: 'wasm',
        progress_callback: (p) => {
          if (p.status !== 'progress') return;
          files.set(p.file, p.loaded);
          say({ type: 'progress', loaded: [...files.values()].reduce((a, b) => a + b, 0) });
        },
      });
      // The first line through is slow, so it is not the visitor's.
      await run('ready', { pooling: 'mean', normalize: true });
      say({ type: 'ready' });
    } else {
      const out = await run!(data.text, { pooling: 'mean', normalize: true });
      say({ type: 'vector', id: data.id, vector: Float32Array.from(out.data as Float32Array) });
    }
  } catch (e) {
    say({ type: 'failed', ...(data.type === 'read' ? { id: data.id } : {}), why: e instanceof Error ? e.message : String(e) });
  }
});
