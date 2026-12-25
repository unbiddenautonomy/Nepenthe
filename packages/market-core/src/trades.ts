import type { Paise, Tick, Way } from './units.ts';

export interface Traded { tick: Tick; px: Paise; qty: number; way: Way | 0; buyer: number; seller: number }

/** Trades in a block, and numbers a trade: when and which way, the price, the size, and who. */
const BLOCK = 1024, EACH = 4;

/**
 * One instrument's trades, the oldest first. A day of the whole market has about two million, so they sit packed in
 * blocks of plain numbers. The past never changes, so a copy keeps the same blocks and only starts a new one to write in.
 */
export class TradeTape {
  length = 0;
  private blocks: Int32Array[] = [];
  /** Whether the last block may be written to. A copy's belongs to the tape it came from. */
  private owns = true;

  add(tick: Tick, px: Paise, qty: number, way: Way | 0, buyer: number, seller: number): void {
    const at = (this.length % BLOCK) * EACH;
    if (at === 0) this.blocks.push(new Int32Array(BLOCK * EACH));
    else if (!this.owns) this.blocks[this.blocks.length - 1] = this.blocks[this.blocks.length - 1]!.slice();
    this.owns = true;
    const block = this.blocks[this.blocks.length - 1]!;
    block[at] = tick * 4 + way + 1;
    block[at + 1] = px;
    block[at + 2] = qty;
    block[at + 3] = (buyer << 16) | seller;
    this.length++;
  }

  at(i: number): Traded {
    const block = this.blocks[Math.floor(i / BLOCK)]!, at = (i % BLOCK) * EACH, when = block[at]!, who = block[at + 3]!;
    return { tick: when >> 2, px: block[at + 1]!, qty: block[at + 2]!, way: (when & 3) - 1 as Way | 0, buyer: who >>> 16, seller: who & 0xffff };
  }

  /** The number of the first trade at or after a tick. */
  since(tick: Tick): number {
    let lo = 0, hi = this.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.at(mid).tick < tick) lo = mid + 1; else hi = mid; }
    return lo;
  }

  slice(): TradeTape {
    const copy = new TradeTape();
    copy.length = this.length;
    copy.blocks = this.blocks.slice();
    copy.owns = false;
    return copy;
  }
}
