import { NEWS } from '../news/settings.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';

export interface EarlyTrade { /** The line they know of. */ line: number; from: Tick; until: Tick; leaves: Tick; way: Way; who: number; /** How many times the usual size they trade. */ times?: number }

/** A regular trader who knows a line before it prints. They buy ahead of it and sell out after. */
export class EarlyTraders {
  private trades: (EarlyTrade & { owner: number; held: number })[] = [];
  private readonly desk: Desk;
  private readonly regulars: number[];

  constructor(desk: Desk, regulars: number[]) { this.desk = desk; this.regulars = regulars; }

  expect(trade: EarlyTrade): void { this.trades.push({ ...trade, owner: this.regulars[trade.who % this.regulars.length]!, held: 0 }); }
  /** The line will not print after all, and nobody has acted on it yet. */
  forget(line: number): void { this.trades = this.trades.filter((t) => t.line !== line); }

  act(tick: Tick): void {
    const { every, size } = NEWS.leaks, { desk } = this;
    for (const t of this.trades) {
      if (tick < t.from || (tick - t.from) % every !== 0) continue;
      if (tick < t.until) t.held += desk.market(t.owner, t.way, desk.shares(size * (t.times ?? 1))).filled;
      else if (tick >= t.leaves && t.held > 0) t.held -= desk.market(t.owner, t.way === 1 ? -1 : 1, Math.min(desk.shares(size * (t.times ?? 1)), t.held)).filled;
    }
  }
}
