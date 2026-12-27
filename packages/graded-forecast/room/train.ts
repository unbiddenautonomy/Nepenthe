/** The workshop's second thread. It trains one model at a time, and drops it when it is asked for another. */
import type { Site } from '../core/features.ts';
import { Workshop, type Choice, type Graded, type Kit, type Marks } from '../core/trial.ts';

export type Ask = { open: { about: Kit; bytes: ArrayBuffer; sites: readonly Site[] } } | { id: number; choice: Choice } | { raw: true };
export type Answer = { id: number; done: number } | { id: number; marks: Marks } | { id: number; failed: string } | { raw: Record<string, Graded> };

const PATIENCE = 40;
let shop: Workshop | null = null, newest = 0;
const answer = (a: Answer) => { postMessage(a); };

addEventListener('message', ({ data }: MessageEvent<Ask>) => {
  if ('open' in data) { shop = new Workshop(data.open.about, data.open.bytes, data.open.sites); return; }
  if ('raw' in data) { answer({ raw: { ai: shop!.raw('ai'), physics: shop!.raw('physics') } }); return; }
  const { id, choice } = data;
  newest = id;
  const steps = shop!.try(choice);
  // It stops now and then to hear whether something else is wanted.
  const go = () => {
    if (newest !== id) return;
    const began = performance.now();
    try {
      for (;;) {
        const step = steps.next();
        if (step.done) { answer({ id, marks: step.value }); return; }
        if (performance.now() - began > PATIENCE) { answer({ id, done: step.value }); setTimeout(go); return; }
      }
    } catch (error) { answer({ id, failed: String(error) }); }
  };
  go();
});
