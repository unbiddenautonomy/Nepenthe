import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

/** Runs `job` for 0 to count - 1 on every core, and gives the results in order. The script at `url` must call this at its top level. */
export async function onEveryCore<T>(url: string, count: number, job: (i: number) => T): Promise<T[]> {
  if (!isMainThread) {
    const { from, step } = workerData as { from: number; step: number }, out: T[] = [];
    for (let i = from; i < count; i += step) out.push(job(i));
    parentPort!.postMessage(out);
    // The rest of the script is the main thread's, which stops this one when it has the answer.
    return new Promise(() => { parentPort!.on('message', () => {}); });
  }
  const step = Math.max(1, Math.min(availableParallelism(), count)), all = new Array<T>(count);
  await Promise.all(Array.from({ length: step }, (_, from) => new Promise<void>((done, fail) => {
    const worker = new Worker(fileURLToPath(url), { workerData: { from, step }, argv: process.argv.slice(2) });
    worker.on('message', (out: T[]) => { out.forEach((x, i) => { all[from + i * step] = x; }); void worker.terminate(); done(); }).on('error', fail);
  })));
  return all;
}

const mean = (x: number[]): number => x.reduce((a, b) => a + b, 0) / x.length;
/** A mean and half the width of its 95% interval. */
export const about = (x: number[]): [number, number] => { const m = mean(x); return [m, 1.96 * Math.sqrt(mean(x.map((v) => (v - m) ** 2)) / x.length)]; };
export { mean };

/** Prints each check, and stops with an error at the end when one was missed and `--check` was asked for. */
export function report() {
  const missed: string[] = [];
  return {
    want(name: string, ok: boolean, text: string) { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}: ${text}`); if (!ok) missed.push(name); },
    done() { if (missed.length) { console.log(`\nMissed: ${missed.join(', ')}`); if (process.argv.includes('--check')) process.exit(1); } },
  };
}
export const daysAsked = (usual: number): number => Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? usual);
