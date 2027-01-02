import type { Ended, Kind, Order } from './book.ts';
import { Packed } from './packed.ts';
import type { Paise, Tick, Way } from './units.ts';

const KINDS: readonly Kind[] = ['market', 'limit', 'stop', 'stop-limit'];
/** How an order came to its end. `changed` is not one: its owner asked for another size or price. */
const ENDS = ['filled', 'asked', 'unfilled', 'own order', 'band', 'session', 'changed'] as const;
export type How = 'filled' | Exclude<Ended, ''>;

/** One order as it was given, and what became of it. */
export interface Kept {
  readonly tick: Tick; readonly instrument: number; readonly owner: number;
  /** The larger order it belongs to, or 0. */
  readonly plan: number;
  readonly way: Way; readonly kind: Kind; readonly now: boolean;
  readonly qty: number; readonly px: Paise; readonly stopPx: Paise; /** The most it showed at a time, or 0 when it hid nothing. */ readonly shows: number;
  /** When and how it ended, and the shares it had traded by then. It has none of them while it lives. */
  readonly ended?: Tick; readonly how?: How; readonly filled?: number;
}

class Placed extends Packed {
  constructor() { super(8); }
  add(tick: Tick, instrument: number, o: Order): void {
    const block = this.room(), at = this.last;
    block[at] = tick;
    block[at + 1] = (instrument << 16) | o.owner;
    block[at + 2] = o.plan;
    block[at + 3] = KINDS.indexOf(o.kind) * 4 + (o.now ? 2 : 0) + (o.way === 1 ? 1 : 0);
    block[at + 4] = o.qty;
    block[at + 5] = o.px;
    block[at + 6] = o.stopPx;
    block[at + 7] = o.shows;
  }
  at(row: number): Kept {
    const who = this.get(row, 1), what = this.get(row, 3);
    return { tick: this.get(row, 0), instrument: who >>> 16, owner: who & 0xffff, plan: this.get(row, 2), way: what & 1 ? 1 : -1, kind: KINDS[what >> 2]!, now: (what & 2) !== 0, qty: this.get(row, 4), px: this.get(row, 5), stopPx: this.get(row, 6), shows: this.get(row, 7) };
  }
}
class After extends Packed {
  constructor() { super(5); }
  add(entry: number, tick: Tick, how: (typeof ENDS)[number], shares: number, px: Paise): void {
    const block = this.room(), at = this.last;
    block[at] = entry;
    block[at + 1] = tick;
    block[at + 2] = ENDS.indexOf(how);
    block[at + 3] = shares;
    block[at + 4] = px;
  }
  at(row: number) { return { entry: this.get(row, 0), tick: this.get(row, 1), how: ENDS[this.get(row, 2)]!, shares: this.get(row, 3), px: this.get(row, 4) }; }
}

/** Who placed which order, and how it ended. It is only ever added to, so a copy of the day costs next to nothing. */
export class OrderRecord {
  private readonly placed = new Placed();
  private readonly after = new After();

  /** Writes an order down, and gives the number it is known by here, from 1. */
  add(tick: Tick, instrument: number, order: Order): number { this.placed.add(tick, instrument, order); return this.placed.length; }
  changed(tick: Tick, order: Order): void { this.after.add(order.entry, tick, 'changed', order.qty, order.px || order.stopPx); }
  ended(tick: Tick, order: Order): void { this.after.add(order.entry, tick, order.state === 'filled' ? 'filled' : order.ended || 'asked', order.filled, 0); }

  /** Every order, the oldest first, each as it was last asked for. */
  all(): Kept[] {
    const out = Array.from({ length: this.placed.length }, (_, i) => this.placed.at(i));
    for (let i = 0; i < this.after.length; i++) {
      const { entry, tick, how, shares, px } = this.after.at(i), was = out[entry - 1]!;
      out[entry - 1] = how !== 'changed' ? { ...was, ended: tick, how, filled: shares } : { ...was, qty: shares, ...(was.px ? { px } : { stopPx: px }) };
    }
    return out;
  }
}
