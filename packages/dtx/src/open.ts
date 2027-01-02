import { connect, type Desk } from './contract/connect.ts';
import type { Passbook } from './contract/broker.ts';
import type { FromMarket, ToMarket } from './contract/messages.ts';

/** Today where the exchange is, five and a half hours ahead of Greenwich. */
const today = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** The days that were traded before this one lie beside the page, one folder up from its scripts. */
const HERE = import.meta.url, record = (): string => new URL('../ghost/', HERE).href;

/** A session of free play. */
export interface FreePlay { /** Another world than the one that free play goes on in. */ seed?: string; /** A day to open with a new account. Without one it is the latest trading day, or where the passbook goes on. */ date?: string; wire: 'calm' | 'normal' | 'busy'; passbook?: Passbook | undefined }
export type ToOpen = FreePlay | { scene: string; take: number };
/** A market in a thread of its own, which stops when it is closed. */
export interface Opened extends Desk { close(): void }
/** Starts a simulated market in a thread of its own, and opens this window's desk on it. */
export function openSimulated(session: ToOpen): Promise<Opened> {
  const worker = new Worker(new URL('./market/worker.ts', import.meta.url), { type: 'module' }), { port1, port2 } = new MessageChannel();
  worker.postMessage('scene' in session ? session : { ...session, today: today(), record: record() }, [port2]);
  const desk = connect({ post: (m: ToMarket) => { port1.postMessage(m); }, listen: (on) => { port1.onmessage = (e: MessageEvent<FromMarket>) => { on(e.data); }; } });
  const broken = new Promise<never>((_, fail) => { worker.onerror = (e) => { fail(new Error(e.message || 'The market’s own thread did not run')); }; });
  return Promise.race([desk, broken]).then((d) => ({ ...d, close: () => { worker.terminate(); port1.close(); } }));
}
