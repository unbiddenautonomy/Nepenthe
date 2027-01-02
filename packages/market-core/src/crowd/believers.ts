import { minuteOf } from '../bars.ts';
import type { Order } from '../book.ts';
import { stream } from '../random.ts';
import type { Tick } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';
import type { Value } from './value.ts';

const BESIDE = [[1, 1]] as const;

/**
 * Value traders think they know what a share is worth. Each reads the crowd's belief a little differently, trades
 * when the price has strayed from it, never pays past it, and otherwise leaves a bid and an offer either side.
 * Some act on a small gap and others wait for a wide one, so an order has to push twice as far to meet four times as many shares.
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
    // They do more when much trades, and so the first minutes find a price soon.
    const { desk, s } = this, busy = auction ? 1 : desk.hours.trade[minuteOf(tick)]!, [quick, slow] = s.patience, last = Math.max(1, this.traders.length - 1);
    for (let i = 0; i < this.traders.length; i++) {
      const t = this.traders[i]!;
      // Whoever has just heard something acts at once, and looks again every few seconds.
      const alert = this.value.heardAgo(i, tick);
      if (alert < s.fresh.looks ? alert % s.fresh.every !== 0 : (tick + t.phase) % s.every !== 0) continue;
      for (const o of t.resting) desk.book.cancel(o);
      t.resting.length = 0;
      const worth = this.value.beliefOf(i, tick) + t.lean, gap = worth - desk.middle(), stirred = this.value.fresh(i, tick, s.fresh.lasts) / desk.dayMove;
      // In an auction there is one price for everybody, and no reason to wait for a better one.
      const slack = (auction ? quick : (quick + (slow - quick) * i / last) / (1 + s.fresh.hastens * stirred)) * desk.unit, over = Math.abs(gap) - slack;
      // What does not fill at once is not left behind. Somebody who thinks it is worth less than the day's band allows sells at the edge of the band.
      if (!auction && over > 0) desk.limit(t.owner, gap > 0 ? 1 : -1, desk.shares(Math.min(s.sizeLimit, s.size * busy * (1 + s.fresh.adds * stirred) * over / desk.unit)), Math.max(desk.book.low, Math.min(desk.book.high, worth)), { now: true });
      else for (const way of [1, -1] as const) for (const [further, more] of auction ? s.ladder : BESIDE) {
        const order = desk.limit(t.owner, way, desk.shares(s.restingSize * more * (auction || 1)), Math.max(desk.book.low, Math.min(desk.book.high, worth - way * slack * further)));
        if (order) t.resting.push(order);
      }
    }
  }
}
