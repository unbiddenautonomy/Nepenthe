/**
 * A second order book, written to be obviously right and not fast: one flat list, sorted afresh for every match.
 * The tests send both books the same orders and compare every trade.
 */
import type { OrderSpec } from '../src/book.ts';

interface Slow extends OrderSpec { id: number; left: number; seq: number; on: 'book' | 'stop' | 'held' }
export interface SlowTrade { px: number; qty: number; a: number; b: number }

export class SlowBook {
  last: number; halted = false; seq = 0;
  live: Slow[] = [];
  trades: SlowTrade[] = [];
  constructor(last: number) { this.last = last; }
  side(way: number) {
    return this.live.filter((o) => o.on === 'book' && o.way === way).sort((x, y) => (y.px! - x.px!) * way || x.seq - y.seq);
  }
  submit(id: number, spec: OrderSpec) {
    const o: Slow = { ...spec, id, left: spec.qty, seq: this.seq++, on: 'book' };
    if (spec.stopPx !== undefined && (o.way === 1 ? this.last < spec.stopPx : this.last > spec.stopPx)) { o.on = 'stop'; this.live.push(o); return; }
    this.enter(o);
    this.settle();
  }
  enter(o: Slow) {
    const limited = o.px !== undefined;
    if (this.halted) { o.on = limited ? 'book' : 'held'; this.live.push(o); return; }
    for (const m of this.side(-o.way)) {
      if (o.left === 0 || (limited && (o.px! - m.px!) * o.way < 0)) break;
      this.match(m.px!, Math.min(o.left, m.left), o, m);
    }
    if (o.left > 0 && limited) { o.on = 'book'; this.live.push(o); }
  }
  match(px: number, qty: number, a: Slow, b: Slow) {
    a.left -= qty; b.left -= qty; this.last = px;
    this.trades.push({ px, qty, a: a.id, b: b.id });
    this.live = this.live.filter((o) => o.left > 0);
  }
  settle() {
    if (this.halted) return;
    const queue: Slow[] = [];
    for (;;) {
      const hit = this.live.filter((o) => o.on === 'stop' && (o.way === 1 ? o.stopPx! <= this.last : o.stopPx! >= this.last));
      hit.sort((x, y) => y.way - x.way || (x.stopPx! - y.stopPx!) * x.way || x.seq - y.seq);
      this.live = this.live.filter((o) => !hit.includes(o));
      queue.push(...hit);
      const next = queue.shift();
      if (!next) return;
      next.seq = this.seq++;
      this.enter(next);
    }
  }
  cancel(id: number) { this.live = this.live.filter((o) => o.id !== id); }
  replace(id: number, qty: number, px: number) {
    const o = this.live.find((x) => x.id === id && x.on === 'book');
    if (!o) return;
    if (px === o.px && qty <= o.left) { o.left = qty; return; }
    this.cancel(id);
    o.left = qty; o.px = px; o.seq = this.seq++;
    this.enter(o);
    this.settle();
  }
  /** Tries every whole price in reach. */
  indicative() {
    const book = this.live.filter((o) => o.on !== 'stop'), limits = book.flatMap((o) => (o.on === 'book' ? [o.px!] : []));
    let best = { px: this.last, qty: -1, gap: 0 };
    for (let px = Math.max(1, Math.min(this.last, ...limits) - 1); px <= Math.max(this.last, ...limits) + 1; px++) {
      const sum = (way: number) => book.filter((o) => o.way === way && (o.on === 'held' || (o.px! - px) * way >= 0)).reduce((n, o) => n + o.left, 0);
      const buys = sum(1), sells = sum(-1), now = { px, qty: Math.min(buys, sells), gap: Math.abs(buys - sells) };
      const order = best.qty - now.qty || now.gap - best.gap || Math.abs(px - this.last) - Math.abs(best.px - this.last) || px - best.px;
      if (order < 0) best = now;
    }
    return { px: best.px, qty: best.qty };
  }
  reopen() {
    const cross = this.indicative();
    const queue = (way: number) => [...this.live.filter((o) => o.on === 'held' && o.way === way).sort((x, y) => x.seq - y.seq), ...this.side(way)];
    const buys = queue(1), sells = queue(-1);
    let left = cross.qty;
    while (left > 0) {
      const a = buys.find((o) => o.left > 0)!, b = sells.find((o) => o.left > 0)!, qty = Math.min(left, a.left, b.left);
      this.match(cross.px, qty, a, b);
      left -= qty;
    }
    this.live = this.live.filter((o) => o.on !== 'held');
    this.halted = false;
    this.settle();
    return cross;
  }
}
