import { LEVERAGE } from '@nepenthe/market-core';
import type { Product, Side } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';

/** What an account holds of one instrument as one product. Whatever closes a part takes its share of the cost with it, so profit adds up to the paisa. */
export class Holding {
  /** Below 0 when sold short. */
  qty = 0;
  /** What the open part was bought or sold for. */
  cost: Paise = 0;
  realised: Paise = 0;

  fill(side: Side, px: Paise, qty: number): void {
    const way = side === 'buy' ? 1 : -1, closes = this.qty * way < 0 ? Math.min(qty, Math.abs(this.qty)) : 0;
    if (closes) {
      const cost = Math.round(this.cost * closes / Math.abs(this.qty));
      this.realised += way * (cost - px * closes);
      this.cost -= cost;
      this.qty += way * closes;
    }
    this.qty += way * (qty - closes);
    this.cost += px * (qty - closes);
  }

  /** Takes out some of what is held, with its share of the cost, and says what that was. */
  take(qty: number): Paise { const cost = Math.round(this.cost * qty / Math.abs(this.qty)); this.cost -= cost; this.qty -= Math.sign(this.qty) * qty; return cost; }
  /** Adds shares that were bought before. */
  add(qty: number, cost: Paise): void { this.qty += qty; this.cost += cost; }

  /** Profit on the open part at a price. */
  open(last: Paise): Paise { return this.qty * last - Math.sign(this.qty) * this.cost; }
}

/** Shares an order may still trade, and the price they are judged by. */
export interface Working { side: Side; qty: number; px: Paise }

/**
 * Money held back for what is held and what is still working. Delivery is paid in full. Intraday puts up a share of the
 * larger of its two worst cases, with every buy filled or with every sell. An order that only closes needs nothing.
 */
export function marginOf(product: Product, { qty, cost }: Pick<Holding, 'qty' | 'cost'>, working: readonly Working[]): Paise {
  const side = (s: Side) => working.filter((w) => w.side === s).reduce((a, w) => ({ qty: a.qty + w.qty, value: a.value + w.qty * w.px }), { qty: 0, value: 0 }), buys = side('buy'), sells = side('sell');
  if (product === 'delivery') return cost + buys.value;
  const [adds, closes] = qty >= 0 ? [buys, sells] : [sells, buys], turned = Math.max(0, closes.qty - Math.abs(qty));
  return Math.ceil(Math.max(cost + adds.value, closes.qty ? closes.value * turned / closes.qty : 0) / LEVERAGE);
}
