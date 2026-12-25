import { crowdSize } from '../src/crowd/index.ts';
import { CROWD } from '../src/crowd/settings.ts';
import { HOURS, openDay, Pace, RULESET, type Market } from '../src/index.ts';

export type Ask = { type: 'flat'; ticks: number } | { type: 'paced'; speed: number; ghost: boolean; seconds: number };
export type Told =
  | { type: 'frame'; quotes: Float64Array }
  | { type: 'flat'; perTick: number; slow: number; worst: number; trades: number; traders: number; books: number }
  | { type: 'paced'; busy: number; late: number; ticks: number };

declare const self: { onmessage: ((e: { data: Ask }) => void) | null; postMessage(m: Told, moved?: ArrayBuffer[]): void };

let market: Market | undefined, ghost: Market | undefined;
self.onmessage = ({ data }) => { if (data.type === 'flat') flat(data.ticks); else paced(data); };

/** A busy day of all fifty companies, just after the open. */
function opened(): Market {
  const m = openDay({ ruleset: RULESET, seed: 'speed', date: '2026-12-24', wire: 'busy' });
  m.step(HOURS.opens);
  return m;
}

/** Runs as fast as the device can, after a warm-up of the same length. */
function flat(ticks: number): void {
  const m = market = opened(), { instruments } = m.view;
  ghost = undefined;
  m.step(ticks);
  const took: number[] = [], from = m.view.tick;
  for (let i = 0; i < ticks; i += 10) { const t = performance.now(); m.step(10); took.push((performance.now() - t) / 10); }
  const inOrder = [...took].sort((a, b) => a - b);
  self.postMessage({
    type: 'flat', perTick: took.reduce((a, b) => a + b, 0) / took.length, slow: inOrder[Math.floor(inOrder.length * 0.99)]!, worst: inOrder[inOrder.length - 1]!,
    trades: instruments.reduce((a, { id }) => a + m.view.trades(id, from).length, 0) / ticks, traders: crowdSize(CROWD) * instruments.length, books: instruments.length,
  });
}

/** Keeps to a clock, as the desk will, and sends the screen what changed sixty times a second. */
function paced({ speed, ghost: twice, seconds }: Extract<Ask, { type: 'paced' }>): void {
  const real = market ??= opened(), { instruments } = real.view;
  if (twice && ghost?.view.tick !== real.view.tick) ghost = real.fork();
  const start = performance.now(), first = real.view.tick, pace = new Pace(speed);
  let busy = 0, late = 0, was = start;
  const beat = () => {
    const now = performance.now(), due = pace.pass(now - was);
    was = now;
    // Behind by more than a tenth of a second of the clock is behind.
    if (due > Math.max(2, speed / 10)) late++;
    if (due > 0) { real.step(due); if (twice) ghost!.step(due); }
    const quotes = new Float64Array(instruments.length * 6);
    instruments.forEach(({ id }, i) => { const q = real.view.quote(id); quotes.set([q.last, q.bid, q.ask, q.bidQty, q.askQty, q.volume], i * 6); });
    self.postMessage({ type: 'frame', quotes }, [quotes.buffer as ArrayBuffer]);
    busy += performance.now() - now;
    if (now - start < seconds * 1000) setTimeout(beat, Math.max(0, 16 - (performance.now() - now)));
    else self.postMessage({ type: 'paced', busy: busy / (now - start), late, ticks: real.view.tick - first });
  };
  beat();
}
