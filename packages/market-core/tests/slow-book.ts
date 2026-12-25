/**
 * A second order book, written to be obviously right and not fast: one flat list, sorted afresh for every match.
 * The tests send both books the same orders and compare every trade.
 */
import type { OrderSpec } from '../src/book.ts';

interface Slow extends OrderSpec { id: number; left: number; shown: number; seq: number; on: 'book' | 'stop' | 'held' }
export interface SlowTrade { px: number; qty: number; a: number; b: number }

export class SlowBook {
  last: number; phase = 'open'; seq = 0; tick: number; low: number; high: number; reference: number;
  live: Slow[] = [];
  trades: SlowTrade[] = [];
  constructor(last: number, tick: number, low: number, high: number) { this.last = last; this.reference = last; this.tick = tick; this.low = low; this.high = high; }
  side(way: number) {
    return this.live.filter((o) => o.on === 'book' && o.way === way).sort((x, y) => (y.px! - x.px!) * way || x.seq - y.seq);
  }
  refuses(s: OrderSpec): boolean {
    const wanted = [s.px, s.stopPx].filter((p) => p !== undefined);
    return wanted.some((p) => p % this.tick !== 0 || p < this.low || p > this.high)
      || (!!s.shows && (s.shows > s.qty || s.px === undefined || !!s.now)) || (this.phase === 'auction' && (s.stopPx !== undefined || !!s.now || !!s.shows));
  }
  submit(id: number, spec: OrderSpec) {
    const o: Slow = { ...spec, id, left: spec.qty, shown: 0, seq: this.seq++, on: 'book' };
    this.place(o);
  }
  place(o: Slow) {
    if (o.stopPx !== undefined && (o.way === 1 ? this.last < o.stopPx : this.last > o.stopPx)) { o.on = 'stop'; this.live.push(o); return; }
    this.enter(o);
    this.settle();
  }
  rest(o: Slow) { o.on = 'book'; o.shown = Math.min(o.left, o.shows || o.left); this.live.push(o); }
  enter(o: Slow) {
    const limited = o.px !== undefined;
    if (this.phase === 'auction') {
      const own = this.live.some((x) => x.owner === o.owner && x.way !== o.way && x.on !== 'stop' && (!limited || x.on === 'held' || (o.px! - x.px!) * o.way >= 0));
      if (own) return;
      if (limited) this.rest(o); else { o.on = 'held'; this.live.push(o); }
      return;
    }
    while (o.left > 0) {
      const m = this.side(-o.way)[0];
      if (!m || (limited && (o.px! - m.px!) * o.way < 0)) break;
      if (m.owner === o.owner) { this.cancel(m.id); continue; }
      this.match(m.px!, Math.min(o.left, m.shown), o, m);
    }
    if (o.left > 0 && limited && !o.now) this.rest(o);
  }
  match(px: number, qty: number, a: Slow, b: Slow) {
    for (const o of [a, b]) {
      o.left -= qty;
      if (o.on === 'book' && this.live.includes(o)) {
        o.shown -= qty;
        if (o.shown === 0 && o.left > 0) { o.shown = Math.min(o.left, o.shows!); o.seq = this.seq++; }
      }
    }
    this.last = px;
    this.trades.push({ px, qty, a: a.id, b: b.id });
    this.live = this.live.filter((o) => o.left > 0);
  }
  settle() {
    if (this.phase !== 'open') return;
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
  replace(id: number, qty: number, px: number, stopPx: number) {
    const o = this.live.find((x) => x.id === id && x.on !== 'held');
    if (!o) return;
    const waits = o.on === 'stop', to = { ...o, qty, ...(o.px === undefined ? {} : { px }), ...(o.stopPx === undefined ? {} : { stopPx }), shows: Math.min(o.shows ?? 0, qty) };
    if (this.refuses(waits ? to : { ...to, ...(o.stopPx === undefined ? {} : { stopPx: o.stopPx }) })) return;
    if (!waits && px === o.px && qty <= o.left) { o.left = qty; o.shown = Math.min(o.shown, qty); return; }
    this.cancel(id);
    o.left = qty; o.seq = this.seq++;
    if (o.px !== undefined) o.px = px;
    if (waits) { o.stopPx = stopPx; o.on = 'book'; this.place(o); } else { this.enter(o); this.settle(); }
  }
  setBand(low: number, high: number) {
    this.low = low; this.high = high; this.reference = Math.max(low, Math.min(high, this.reference));
    const out = (p?: number) => p !== undefined && (p < low || p > high);
    this.live = this.live.filter((o) => !out(o.px) && !(o.on === 'stop' && out(o.stopPx)));
  }
  startAuction(reference: number, low: number, high: number) {
    this.phase = 'auction'; this.reference = Math.round(reference / this.tick) * this.tick;
    this.live = this.live.filter((o) => o.on !== 'stop' && !o.shows);
    this.setBand(low, high);
  }
  /** Tries every price in the band. */
  indicative() {
    const book = this.live.filter((o) => o.on !== 'stop');
    let best = { px: this.reference, qty: -1, left: 0 };
    for (let px = Math.ceil(this.low / this.tick) * this.tick; px <= this.high; px += this.tick) {
      const sum = (way: number) => book.filter((o) => o.way === way && (o.on === 'held' || (o.px! - px) * way >= 0)).reduce((n, o) => n + o.left, 0);
      const buys = sum(1), sells = sum(-1), now = { px, qty: Math.min(buys, sells), left: buys - sells };
      const order = best.qty - now.qty || Math.abs(now.left) - Math.abs(best.left) || Math.abs(px - this.reference) - Math.abs(best.px - this.reference);
      if (order < 0) best = now;
    }
    return best;
  }
  uncross(leftovers: string) {
    const cross = this.indicative();
    const queue = (way: number) => [...this.live.filter((o) => o.on === 'held' && o.way === way).sort((x, y) => x.seq - y.seq), ...this.side(way)];
    const buys = queue(1), sells = queue(-1);
    let left = cross.qty;
    while (left > 0) {
      const a = buys.find((o) => o.left > 0)!, b = sells.find((o) => o.left > 0)!, qty = Math.min(left, a.left, b.left);
      this.match(cross.px, qty, a, b);
      left -= qty;
    }
    if (leftovers === 'cancel') this.live = [];
    for (const o of this.live) if (o.on === 'held') { o.on = 'book'; o.px = cross.px; o.shown = o.left; }
    this.phase = 'open';
    return cross;
  }
}
