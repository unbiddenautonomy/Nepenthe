import { BOOKS, SpeedMarket } from './market.ts';

export type Ask = { type: 'flat'; ticks: number } | { type: 'paced'; speed: number; ghost: boolean; seconds: number };
export type Told =
  | { type: 'frame'; quotes: Float64Array }
  | { type: 'flat'; perTick: number; slow: number; worst: number; trades: number; traders: number }
  | { type: 'paced'; busy: number; late: number; ticks: number };

declare const self: { onmessage: ((e: { data: Ask }) => void) | null; postMessage(m: Told, moved?: ArrayBuffer[]): void };

let market: SpeedMarket | undefined, ghost: SpeedMarket | undefined;
self.onmessage = ({ data }) => { if (data.type === 'flat') flat(data.ticks); else paced(data); };

/** Runs as fast as the device can, after a warm-up of the same length. */
function flat(ticks: number): void {
  market = new SpeedMarket();
  market.step(ticks);
  const took: number[] = [], before = market.trades;
  for (let i = 0; i < ticks; i += 10) { const t = performance.now(); market.step(10); took.push((performance.now() - t) / 10); }
  const inOrder = [...took].sort((a, b) => a - b);
  self.postMessage({
    type: 'flat', perTick: took.reduce((a, b) => a + b, 0) / took.length, slow: inOrder[Math.floor(inOrder.length * 0.99)]!, worst: inOrder[inOrder.length - 1]!,
    trades: (market.trades - before) / ticks, traders: market.traders,
  });
}

/** Keeps to a clock, as the desk will, and sends the screen what changed sixty times a second. */
function paced({ speed, ghost: twice, seconds }: Extract<Ask, { type: 'paced' }>): void {
  market ??= new SpeedMarket();
  const real = market;
  if (twice) { ghost ??= new SpeedMarket(); }
  const start = performance.now(), first = real.tick;
  let busy = 0, late = 0;
  const beat = () => {
    const now = performance.now(), due = Math.floor((now - start) / 1000 * speed) - (real.tick - first);
    // Behind by more than a tenth of a second of the clock is behind.
    if (due > Math.max(2, speed / 10)) late++;
    if (due > 0) { real.step(due); if (twice) ghost!.step(due); }
    const quotes = new Float64Array(BOOKS * 6);
    real.books.forEach((b, i) => quotes.set([b.last, b.best(1), b.best(-1), b.bestQty(1), b.bestQty(-1), real.bars[i * 5 + 4]!], i * 6));
    self.postMessage({ type: 'frame', quotes }, [quotes.buffer as ArrayBuffer]);
    busy += performance.now() - now;
    if (now - start < seconds * 1000) setTimeout(beat, Math.max(0, 16 - (performance.now() - now)));
    else self.postMessage({ type: 'paced', busy: busy / (now - start), late, ticks: real.tick - first });
  };
  beat();
}
