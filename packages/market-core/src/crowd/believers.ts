import type { Order } from '../book.ts';
import { stream } from '../random.ts';
import type { Tick } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';
import type { Value } from './value.ts';

/**
 * Value traders think they know what a share is worth. Each reads the crowd's belief a little differently, trades
 * when the price has strayed from it, never pays past it, and otherwise leaves a bid and an offer either side.
 */
export class Believers {
  private readonly traders: { owner: number; lean: number; phase: Tick; resting: Order[] }[];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['believers'];
  private readonly value: Value;

  constructor(desk: Desk, settings: CrowdSettings, value: Value, owners: number[]) {
    this.desk = desk;
    this.s = settings.believers;
    this.value = value;
    const draws = stream(desk.seed, 'believers', desk.ticker);
    this.traders = owners.map((owner) => ({ owner, lean: draws.normal() * this.s.disagreement * desk.unit, phase: draws.below(this.s.every), resting: [] }));
  }

  /** `auction` is how many times their usual size they bring to one, or 0 in ordinary trading. */
  act(tick: Tick, auction: number): void {
    const { desk, s } = this, slack = s.patience * desk.unit;
    for (let i = 0; i < this.traders.length; i++) {
      const t = this.traders[i]!;
      if ((tick + t.phase) % s.every !== 0) continue;
      for (const o of t.resting) desk.book.cancel(o);
      t.resting.length = 0;
      const worth = this.value.beliefOf(i, tick) + t.lean, gap = worth - desk.middle();
      // What does not fill at once is not left behind.
      if (!auction && Math.abs(gap) > slack) desk.limit(t.owner, gap > 0 ? 1 : -1, desk.shares(Math.min(s.sizeLimit, s.size * Math.abs(gap) / desk.unit)), worth, true);
      else for (const way of [1, -1] as const) {
        const order = desk.limit(t.owner, way, desk.shares(s.restingSize * (auction || 1)), worth - way * slack);
        if (order) t.resting.push(order);
      }
    }
  }
}
