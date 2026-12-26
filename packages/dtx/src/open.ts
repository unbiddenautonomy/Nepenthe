import { connect, type Desk } from './contract/connect.ts';
import type { FromMarket, ToMarket } from './contract/messages.ts';

/** Starts a simulated market in a thread of its own, and opens this window's desk on it. */
export function openSimulated(session: { seed: string; /** The latest trading day when it is left out. */ date?: string; wire: 'calm' | 'normal' | 'busy' }): Promise<Desk> {
  const worker = new Worker(new URL('./market/worker.ts', import.meta.url), { type: 'module' }), { port1, port2 } = new MessageChannel();
  worker.postMessage(session, [port2]);
  return connect({ post: (m: ToMarket) => { port1.postMessage(m); }, listen: (on) => { port1.onmessage = (e: MessageEvent<FromMarket>) => { on(e.data); }; } });
}
