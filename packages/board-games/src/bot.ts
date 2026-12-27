/** The page's end of the Worker. A search is stopped at once by ending its Worker and starting a fresh one. */
import type { Step } from '@nepenthe/board-core';
import type { Answer, Ask, Told } from './ask.ts';

type Waiting = { ok: (v: never) => void; bad: (e: Error) => void; step?: (s: Step) => void };
export class Stopped extends Error {}

export function hireBot() {
  let worker: Worker | null = null, next = 0;
  const waiting = new Map<number, Waiting>();
  const start = () => {
    const w = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
    const fail = (e: Error) => { for (const x of waiting.values()) x.bad(e); waiting.clear(); };
    w.addEventListener('message', (e: MessageEvent<Told>) => {
      const m = e.data, x = waiting.get(m.id);
      if (!x) return;
      if ('step' in m) { x.step?.(m.step); return; }
      waiting.delete(m.id);
      if ('failed' in m) x.bad(new Error(m.failed)); else x.ok(m.done as never);
    });
    w.addEventListener('error', () => { fail(new Error('The bot could not start in this browser.')); worker = null; });
    return w;
  };
  return {
    ask<K extends Ask['do']>(ask: Extract<Ask, { do: K }>, step?: (s: Step) => void): Promise<Answer[K]> {
      worker ??= start();
      const id = next++;
      return new Promise((ok, bad) => { waiting.set(id, { ok: ok as Waiting['ok'], bad, ...(step ? { step } : {}) }); worker!.postMessage({ id, ask }); });
    },
    stop() {
      if (!waiting.size) return;
      worker?.terminate(); worker = null;
      for (const x of waiting.values()) x.bad(new Stopped());
      waiting.clear();
    },
  };
}
export type Bot = ReturnType<typeof hireBot>;
