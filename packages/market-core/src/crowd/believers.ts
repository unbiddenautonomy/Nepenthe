import type { Order } from '../book.ts';
import { stream, type Stream } from '../random.ts';
import type { Tick } from '../units.ts';
import { limit, middle, type Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';
import type { Value } from './value.ts';

/**
 * Value traders think they know what a share is worth. Each reads the crowd's belief a little differently, trades
 * when the price has strayed from it, never pays past it, and otherwise leaves a bid and an offer either side.
 */
export class Believers {
  private readonly traders: { owner: number; lean: number; phase: Tick; resting: (Order | undefined)[] }[];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['believers'];
  private readonly value: Value;

  constructor(desk: Desk, settings: CrowdSettings, value: Value, owners: number[]) {
    this.desk = desk;
    this.s = settings.believers;
    this.value = value;
    const draws: Stream = stream(desk.seed, 'believers', desk.ticker);
    this.traders = owners.map((owner) => ({
      owner, lean: draws.normal() * this.s.disagreement * desk.volatility, phase: draws.below(this.s.every), resting: [],
    }));
  }

  act(tick: Tick): void {
    const { desk, s } = this, { volatility, book } = desk;
    for (let i = 0; i < this.traders.length; i++) {
      const t = this.traders[i]!;
      if ((tick + t.phase) % s.every !== 0) continue;
      for (const o of t.resting) if (o) book.cancel(o);
      t.resting.length = 0;
      const worth = this.value.beliefOf(i, tick) * (1 + t.lean), gap = worth - middle(book), away = Math.abs(gap);
      const slack = s.patience * volatility;
      if (away > slack) {
        const qty = Math.min(s.sizeLimit, 10 * Math.round(s.size * away / volatility / 10));
        const order = limit(desk, t.owner, gap > 0 ? 1 : -1, qty, Math.round(worth));
        // What does not fill at once is not left behind.
        if (order) book.cancel(order);
      } else {
        t.resting.push(limit(desk, t.owner, 1, s.restingSize, Math.floor(worth - slack)));
        t.resting.push(limit(desk, t.owner, -1, s.restingSize, Math.ceil(worth + slack)));
      }
    }
  }
}
