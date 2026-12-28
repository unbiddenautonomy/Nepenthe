/** Splits a long job over the processor's cores. A tool starts copies of itself, and each copy answers for its own part. */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

/** In the main thread: runs `job` in this many copies of the calling file and returns every answer. In a copy: does its part and ends. */
export async function shared<J, T>(file: string, jobs: readonly J[], work: (job: J) => T | Promise<T>, cores = availableParallelism(), done?: (answer: T, job: J) => void): Promise<T[]> {
  if (!isMainThread) {
    const { jobs: mine } = workerData as { jobs: J[] };
    for (let i = 0; i < mine.length; i++) parentPort!.postMessage({ i, answer: await work(mine[i]!) });
    process.exit(0);
  }
  const answers = new Array<T>(jobs.length), lanes = Math.max(1, Math.min(cores, jobs.length));
  await Promise.all(Array.from({ length: lanes }, (_, lane) => new Promise<void>((resolve, reject) => {
    const mine = jobs.map((job, i) => ({ job, i })).filter(({ i }) => i % lanes === lane);
    const worker = new Worker(file, { workerData: { jobs: mine.map(({ job }) => job) }, argv: process.argv.slice(2) });
    worker.on('message', ({ i, answer }: { i: number; answer: T }) => { answers[mine[i]!.i] = answer; done?.(answer, mine[i]!.job); });
    worker.on('error', reject); worker.on('exit', (code) => (code ? reject(new Error(`A copy of ${file} ended with ${code}.`)) : resolve()));
  })));
  return answers;
}

/** What follows a flag on the command line. */
export const flag = (name: string): string | undefined => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
