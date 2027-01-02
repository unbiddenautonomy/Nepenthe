import type { FromMarket, ToMarket } from '../contract/messages.ts';
import type { Passbook } from '../contract/broker.ts';
import { SimDesk } from './desk.ts';
import { goingOn, readPassbook } from './passbook.ts';
import { Archive, beside, FREE_WORLD } from './record.ts';

/**
 * The thread the market runs in. Its first message says which market to open, and brings a port for the first window. Every later one
 * brings a port for another window onto the same market.
 */
const FRAME = 16;
let desk: Promise<SimDesk> | undefined;

/** A scene, or a day of free play. The page says what today is, where the record lies, and what the device kept of the account. */
export type Asked = { scene: string; take: number } | { seed?: string; wire: 'calm' | 'normal' | 'busy'; today: string; /** This day, whatever today is, with a new account. */ date?: string; record: string; passbook?: Passbook | undefined };

async function open(asked: Asked): Promise<SimDesk> {
  if ('scene' in asked) return new SimDesk(asked);
  const { seed = FREE_WORLD, wire, today, date, record, passbook } = asked, archive = await Archive.open(seed, beside(record)), going = goingOn(date ?? today, date ? undefined : readPassbook(passbook)), closes = archive?.record.closes(going.date);
  return new SimDesk({ seed, wire, date: going.date, ...(closes ? { closes } : {}) }, going.book, undefined, { ...(archive ? { archive } : {}), ...(going.from ? { from: going.from } : {}) });
}

self.onmessage = ({ data, ports }: MessageEvent<Asked>) => {
  desk ??= open(data).then(start);
  // What goes wrong in here has to reach the page, which hears only of errors that nobody caught.
  desk.then((running) => { for (const port of ports) running.serve({ post: (m: FromMarket) => { port.postMessage(m); }, listen: (on) => { port.onmessage = (e: MessageEvent<ToMarket>) => { on(e.data); }; } }); }, (why: unknown) => { setTimeout(() => { throw why; }); });
};

function start(running: SimDesk): SimDesk {
  let last = performance.now();
  setInterval(() => { const now = performance.now(); running.pass(now - last); last = now; }, FRAME);
  return running;
}
