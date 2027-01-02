import { tradingDay } from '@nepenthe/market-core';
import type { FromMarket, ToMarket } from '../contract/messages.ts';
import { SimDesk, type Opening } from './desk.ts';

/**
 * The thread the market runs in. Its first message says which market to open, and brings a port for the first window. Every later one
 * brings a port for another window onto the same market.
 */
const FRAME = 16;
let desk: SimDesk | undefined;

/** The latest trading day is opened when none is named. The page says what today is. */
type Asked = Extract<Opening, { scene: string }> | (Omit<Extract<Opening, { date: string }>, 'date'> & { date?: string; today: string });

self.onmessage = ({ data, ports }: MessageEvent<Asked>) => {
  desk ??= start(new SimDesk('scene' in data ? data : { ...data, date: data.date ?? tradingDay(tradingDay(data.today, 1), -1) }));
  for (const port of ports) desk.serve({ post: (m: FromMarket) => { port.postMessage(m); }, listen: (on) => { port.onmessage = (e: MessageEvent<ToMarket>) => { on(e.data); }; } });
};

function start(running: SimDesk): SimDesk {
  let last = performance.now();
  setInterval(() => { const now = performance.now(); running.pass(now - last); last = now; }, FRAME);
  return running;
}
