import { NEWS } from '../news/settings.ts';
import type { Tick, Way } from '../units.ts';
import { market, type Desk } from './desk.ts';

export interface EarlyTrade { from: Tick; until: Tick; leaves: Tick; way: Way; who: number }

/** A regular trader who knows a line before it prints. They buy ahead of it and sell out after. */
export class EarlyTraders {
  private readonly trades: (EarlyTrade & { owner: number; held: number })[] = [];
  private readonly desk: Desk;
  private readonly regulars: number[];

  constructor(desk: Desk, regulars: number[]) { this.desk = desk; this.regulars = regulars; }

  expect(trade: EarlyTrade): void { this.trades.push({ ...trade, owner: this.regulars[trade.who % this.regulars.length]!, held: 0 }); }

  act(tick: Tick): void {
    const { every, size } = NEWS.leaks;
    for (const t of this.trades) {
      if (tick < t.from || (tick - t.from) % every !== 0) continue;
      if (tick < t.until) t.held += market(this.desk, t.owner, t.way, size).filled;
      else if (tick >= t.leaves && t.held > 0) t.held -= market(this.desk, t.owner, t.way === 1 ? -1 : 1, Math.min(size, t.held)).filled;
    }
  }
}
