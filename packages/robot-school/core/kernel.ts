/**
 * The network's arithmetic: one dense layer over a batch of candidates. The fast one is a few hundred bytes of
 * WebAssembly. The plain one is its twin for a browser without 128-bit arithmetic: the same sums in the same order,
 * each rounded to 32 bits, so both write the same plan to the last bit.
 */
import { bytesFrom } from './bytes.ts';
import { KERNEL } from './kernel-bytes.ts';

export interface Layer { in: number; out: number; weights: Float32Array; bias: Float32Array }
/** A network laid out in memory for up to `most` candidates at once. The first layer reads `input`. */
export interface Bench {
  readonly fast: boolean;
  /** Room for every layer's output, and the network's input in front of them. */
  readonly rows: readonly Float32Array[];
  /** Runs layer `n` from one row to another, over the first `batch` candidates. */
  dense(n: number, from: number, to: number, batch: number, clamp: boolean): void;
}

const f32 = Math.fround;
export function plainDense(x: Float32Array, w: Float32Array, bias: Float32Array, y: Float32Array, nIn: number, nOut: number, batch: number, clamp: boolean): void {
  const a = new Float32Array(16);
  for (let b = 0; b < batch; b++) for (let j = 0; j < nOut; j++) {
    const xo = b * nIn, wo = j * nIn;
    a.fill(0);
    // A product or a sum of two 32-bit numbers, worked out in 64 bits and then rounded, is the 32-bit one exactly.
    for (let i = 0; i < nIn; i += 16) for (let k = 0; k < 16; k++) a[k] = a[k]! + f32(x[xo + i + k]! * w[wo + i + k]!);
    const lane = (k: number) => f32(f32(a[k]! + a[k + 4]!) + f32(a[k + 8]! + a[k + 12]!));
    const s = f32(f32(f32(f32(lane(0) + lane(1)) + lane(2)) + lane(3)) + bias[j]!);
    y[b * nOut + j] = clamp && s < 0 ? 0 : s;
  }
}

interface Exports { memory: WebAssembly.Memory; dense(x: number, w: number, bias: number, y: number, nIn: number, nOut: number, batch: number, clamp: number): void }
let compiled: WebAssembly.Module | null | undefined;
/** The fast kernel, or null where the browser cannot run it. */
function fastKernel(): Exports | null {
  try {
    compiled ??= new WebAssembly.Module(bytesFrom(KERNEL)! as Uint8Array<ArrayBuffer>);
    return new WebAssembly.Instance(compiled).exports as unknown as Exports;
  } catch { return null; }
}

/** Lays a network out. `rows` is how many numbers each candidate needs in each row. */
export function bench(layers: readonly Layer[], rows: readonly number[], most: number, plain = false): Bench {
  const kernel = plain ? null : fastKernel();
  if (!kernel) {
    const at = rows.map((n) => new Float32Array(n * most));
    return { fast: false, rows: at, dense: (n, from, to, batch, clamp) => plainDense(at[from]!, layers[n]!.weights, layers[n]!.bias, at[to]!, layers[n]!.in, layers[n]!.out, batch, clamp) };
  }
  let top = 64;
  const room = (n: number) => { const at = top; top = (top + 4 * n + 63) & ~63; return at; };
  const places = layers.map((l) => ({ w: room(l.weights.length), b: room(l.bias.length) })), starts = rows.map((n) => room(n * most));
  kernel.memory.grow(Math.max(0, Math.ceil(top / 65536) - 1));
  const { buffer } = kernel.memory;
  layers.forEach((l, i) => { new Float32Array(buffer, places[i]!.w, l.weights.length).set(l.weights); new Float32Array(buffer, places[i]!.b, l.bias.length).set(l.bias); });
  return {
    fast: true, rows: rows.map((n, i) => new Float32Array(buffer, starts[i]!, n * most)),
    dense: (n, from, to, batch, clamp) => kernel.dense(starts[from]!, places[n]!.w, places[n]!.b, starts[to]!, layers[n]!.in, layers[n]!.out, batch, clamp ? 1 : 0),
  };
}
