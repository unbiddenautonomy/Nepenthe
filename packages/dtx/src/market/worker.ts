import { tradingDay } from '@nepenthe/market-core';
import type { FromMarket, ToMarket } from '../contract/messages.ts';
import { SimDesk, type Session } from './desk.ts';

/**
 * The thread the market runs in. Its first message names the session, and brings a port for the first window. Every later one
 * brings a port for another window onto the same market.
 */
const FRAME = 16;
let desk: SimDesk | undefined;

/** Today where the exchange is, five and a half hours ahead of Greenwich. */
const today = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

self.onmessage = ({ data, ports }: MessageEvent<Omit<Session, 'date'> & { date?: string }>) => {
  desk ??= start(new SimDesk({ ...data, date: data.date ?? tradingDay(tradingDay(today(), 1), -1) }));
  for (const port of ports) desk.serve({ post: (m: FromMarket) => { port.postMessage(m); }, listen: (on) => { port.onmessage = (e: MessageEvent<ToMarket>) => { on(e.data); }; } });
};

function start(running: SimDesk): SimDesk {
  let last = performance.now();
  setInterval(() => { const now = performance.now(); running.pass(now - last); last = now; }, FRAME);
  return running;
}
