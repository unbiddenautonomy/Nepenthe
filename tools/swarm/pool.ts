/** Runs jobs on every core, each in its own thread, and hands the results back in the order they finish. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

export async function onEveryCore<Job, Done>(script: URL, jobs: readonly Job[], done: (result: Done, job: Job) => void, cores = availableParallelism()): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(cores, jobs.length) }, () => new Promise<void>((finish, fail) => {
    const worker = new Worker(script);
    const feed = () => { if (next < jobs.length) worker.postMessage({ at: next, job: jobs[next++] }); else { finish(); void worker.terminate(); } };
    worker.on('message', ({ at, result }: { at: number; result: Done }) => { done(result, jobs[at]!); feed(); });
    worker.on('error', fail);
    feed();
  })));
}
