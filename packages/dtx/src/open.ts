import { connect, type Desk } from './contract/connect.ts';
import type { FromMarket, ToMarket } from './contract/messages.ts';

/** Today where the exchange is, five and a half hours ahead of Greenwich. */
const today = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Starts a simulated market in a thread of its own, and opens this window's desk on it. */
export type ToOpen = { seed: string; /** The latest trading day when it is left out. */ date?: string; wire: 'calm' | 'normal' | 'busy' } | { scene: string; take: number };
/** A market in a thread of its own, which stops when it is closed. */
export interface Opened extends Desk { close(): void }
export function openSimulated(session: ToOpen): Promise<Opened> {
  const worker = new Worker(new URL('./market/worker.ts', import.meta.url), { type: 'module' }), { port1, port2 } = new MessageChannel();
  worker.postMessage('scene' in session ? session : { ...session, today: today() }, [port2]);
  const desk = connect({ post: (m: ToMarket) => { port1.postMessage(m); }, listen: (on) => { port1.onmessage = (e: MessageEvent<FromMarket>) => { on(e.data); }; } });
  const broken = new Promise<never>((_, fail) => { worker.onerror = (e) => { fail(new Error(e.message || 'The market’s own thread did not run')); }; });
  return Promise.race([desk, broken]).then((d) => ({ ...d, close: () => { worker.terminate(); port1.close(); } }));
}
