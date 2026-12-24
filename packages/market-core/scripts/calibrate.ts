/**
 * Measures the crowd against the plan's calibration table. Usage: node scripts/calibrate.ts [days] [--check]
 * `--check` stops with an error when a target is missed, which is how the build runs it.
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { openDay, RULESET, TICKERS, DAY_TICKS, OPEN_PRICE, type Market, type Ticker } from '../src/index.ts';

const HIT = 1200, SECOND = 10;
interface Quiet { move: number; spread: number; within: number; empty: number; trades: number; volume: number; /** Sums for the correlation of one-second returns: r², r·next, r⁴. */ mid: number[]; last: number[] }
interface Hit { ticker: number; way: number; qty: number; best: number; /** Gap to the ghost, in cents the way of the order, at each second after it. */ gap: number[]; cost: number }

const middleOf = (m: Market, t: Ticker) => { const q = m.view.quote(t); return q.bid && q.ask ? (q.bid + q.ask) / 2 : q.last; };
const sums = (path: number[]) => {
  const r = path.slice(1).map((p, i) => Math.log(p / path[i]!));
  let a = 0, b = 0, c = 0;
  r.forEach((x, i) => { a += x * x; c += x ** 4; if (i) b += x * r[i - 1]!; });
  return [a, b, c, r.length];
};

function quietDay(seed: string): Quiet[] {
  const m = openDay({ ruleset: RULESET, seed, wire: 'normal' });
  const paths = TICKERS.map(() => ({ mid: [] as number[], last: [] as number[], spread: 0, within: 0, empty: 0, n: 0 }));
  for (let t = 1; t <= DAY_TICKS; t++) {
    m.step(1);
    TICKERS.forEach(({ id }, i) => {
      const q = m.view.quote(id), p = paths[i]!;
      if (!q.bid || !q.ask) p.empty++;
      else { const s = q.ask - q.bid; p.spread += s; p.n++; if (s >= 2 && s <= 6) p.within++; }
      if (t % SECOND === 0) { p.mid.push((q.bid + q.ask) / 2); p.last.push(q.last); }
    });
  }
  return TICKERS.map(({ id }, i) => {
    const p = paths[i]!, q = m.view.quote(id);
    return { move: Math.log(p.mid.at(-1)! / OPEN_PRICE), spread: p.spread / p.n, within: p.within / p.n, empty: p.empty / DAY_TICKS, trades: m.view.trades(id, 0).length, volume: q.volume, mid: sums(p.mid), last: sums(p.last) };
  });
}

/** One order ten times the best quote's size, and the same day without it. */
function hitDay(n: number): Hit {
  const day = { ruleset: RULESET, seed: `hit-${n}`, wire: 'normal' as const }, ticker = n % TICKERS.length, way = n % (2 * TICKERS.length) < TICKERS.length ? 1 : -1, { id } = TICKERS[ticker]!;
  const real = openDay(day), ghost = openDay(day);
  real.step(HIT); ghost.step(HIT);
  const q = real.view.quote(id), best = way === 1 ? q.askQty : q.bidQty, before = middleOf(real, id);
  real.submit({ type: 'order', ticker: id, side: way === 1 ? 'buy' : 'sell', kind: 'market', qty: best * 10 });
  const gap: number[] = [];
  real.step(2); ghost.step(2);
  gap.push((middleOf(real, id) - middleOf(ghost, id)) * way);
  real.step(8); ghost.step(8);
  for (let s = 1; s <= 120; s++) { gap.push((middleOf(real, id) - middleOf(ghost, id)) * way); real.step(SECOND); ghost.step(SECOND); }
  const fills = real.view.account().fills, qty = fills.reduce((a, f) => a + f.qty, 0);
  return { ticker, way, qty, best, gap, cost: qty ? (fills.reduce((a, f) => a + f.px * f.qty, 0) / qty - before) * way : 0 };
}

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
/** A mean with its 95% interval. */
const about = (x: number[]) => { const m = mean(x); return [m, 1.96 * Math.sqrt(mean(x.map((v) => (v - m) ** 2)) / x.length)] as const; };

if (!isMainThread) {
  const { from, to, step } = workerData as { from: number; to: number; step: number }, quiet: Quiet[][] = [], hits: Hit[] = [];
  for (let i = from; i < to; i += step) { quiet.push(quietDay(`quiet-${i}`)); hits.push(hitDay(i)); }
  parentPort!.postMessage({ quiet, hits });
} else {
  const days = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 500), cores = Math.min(availableParallelism(), days);
  const parts = await Promise.all(Array.from({ length: cores }, (_, from) => new Promise<{ quiet: Quiet[][]; hits: Hit[] }>((done, fail) => {
    new Worker(fileURLToPath(import.meta.url), { workerData: { from, to: days, step: cores } }).on('message', done).on('error', fail);
  })));
  const quiet = parts.flatMap((p) => p.quiet), hits = parts.flatMap((p) => p.hits);
  const missed: string[] = [];
  const want = (name: string, ok: boolean, text: string) => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}: ${text}`); if (!ok) missed.push(name); };

  console.log(`${days} days with no news\n`);
  console.log('ticker  move/target  spread  in 2-6c  empty   trades  shares/day  lag-1 mid  lag-1 last  kurtosis');
  TICKERS.forEach(({ id, volatility }, i) => {
    const d = quiet.map((q) => q[i]!), move = Math.sqrt(mean(d.map((x) => x.move ** 2))) / (0.015 * volatility), spread = mean(d.map((x) => x.spread));
    const total = (k: 'mid' | 'last') => [0, 1, 2, 3].map((j) => d.reduce((a, x) => a + x[k][j]!, 0));
    const [a, b, c, n] = total('mid') as [number, number, number, number], [la, lb] = total('last') as [number, number], lag = b / a, lagLast = lb / la;
    console.log(`${id}    ${move.toFixed(3)}        ${spread.toFixed(2)}    ${(100 * mean(d.map((x) => x.within))).toFixed(1)}%    ${(100 * mean(d.map((x) => x.empty))).toFixed(2)}%   ${mean(d.map((x) => x.trades)).toFixed(0)}    ${(mean(d.map((x) => x.volume)) / 1e6).toFixed(2)}m       ${lag.toFixed(3)}      ${lagLast.toFixed(3)}       ${(c * n / a / a).toFixed(2)}`);
    want(`${id} movement`, Math.abs(move - 1) <= 0.15, `${(move * 1.5 * volatility).toFixed(2)}% a day against ${(1.5 * volatility).toFixed(2)}%`);
    want(`${id} spread`, spread >= 2 && spread <= 6, `${spread.toFixed(2)} cents`);
    want(`${id} returns`, Math.abs(lag) < 0.1 && Math.abs(lagLast) < 0.1, `one second to the next, ${lag.toFixed(3)} at the middle and ${lagLast.toFixed(3)} at the last price`);
  });

  const at = (s: number) => about(hits.map((h) => h.gap[s]!)), peak = at(0), later = at(30), back = 1 - later[0] / peak[0];
  console.log(`\nAn order ten times the best quote, ${mean(hits.map((h) => h.qty)).toFixed(0)} shares on average, paid ${mean(hits.map((h) => h.cost)).toFixed(1)} cents from the middle`);
  console.log(`Gap to the ghost in cents at 0, 1, 5, 10, 30, 60 and 120 s: ${[0, 1, 5, 10, 30, 60, 120].map((s) => at(s).map((x) => x.toFixed(1)).join('±')).join('  ')}`);
  want('impact', peak[0] - peak[1] >= 10, `${peak[0].toFixed(1)} cents, give or take ${peak[1].toFixed(1)}`);
  want('recovery', back >= 0.3, `${(100 * back).toFixed(0)}% within 30 seconds`);
  if (missed.length) { console.log(`\nMissed: ${missed.join(', ')}`); if (process.argv.includes('--check')) process.exit(1); }
}
