import type { FromMarket, ToMarket } from '../contract/messages.ts';
import { SimDesk, type Session } from './desk.ts';

/**
 * The thread the market runs in. Its first message names the session, and brings a port for the first window. Every later one
 * brings a port for another window onto the same market.
 */
const FRAME = 16;
let desk: SimDesk | undefined;

self.onmessage = ({ data, ports }: MessageEvent<Session>) => {
  desk ??= start(new SimDesk(data));
  for (const port of ports) desk.serve({ post: (m: FromMarket) => { port.postMessage(m); }, listen: (on) => { port.onmessage = (e: MessageEvent<ToMarket>) => { on(e.data); }; } });
};

function start(running: SimDesk): SimDesk {
  let last = performance.now();
  setInterval(() => { const now = performance.now(); running.pass(now - last); last = now; }, FRAME);
  return running;
}
