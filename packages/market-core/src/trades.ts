import { Packed } from './packed.ts';
import type { Paise, Tick, Way } from './units.ts';

export interface Traded { tick: Tick; px: Paise; qty: number; way: Way | 0; buyer: number; seller: number }

/** One instrument's trades, the oldest first. A day of the whole market has about two million. */
export class TradeTape extends Packed {
  constructor() { super(4); }

  add(tick: Tick, px: Paise, qty: number, way: Way | 0, buyer: number, seller: number): void {
    const block = this.room(), at = this.last;
    block[at] = tick * 4 + way + 1;
    block[at + 1] = px;
    block[at + 2] = qty;
    block[at + 3] = (buyer << 16) | seller;
  }

  at(i: number): Traded {
    const when = this.get(i, 0), who = this.get(i, 3);
    return { tick: when >> 2, px: this.get(i, 1), qty: this.get(i, 2), way: (when & 3) - 1 as Way | 0, buyer: who >>> 16, seller: who & 0xffff };
  }

  /** The number of the first trade at or after a tick. */
  since(tick: Tick): number {
    let lo = 0, hi = this.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.get(mid, 0) >> 2 < tick) lo = mid + 1; else hi = mid; }
    return lo;
  }
}
