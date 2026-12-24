import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import { market, middle, type Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** Trend followers know nothing. They see the price move, join it, and get out when it turns or they tire. */
export class Trend {
  private readonly past: number[] = [];
  private readonly traders: { owner: number; trigger: number; phase: Tick; way: Way | 0; held: number; until: Tick }[];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['trend'];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.trend;
    const draws = stream(desk.seed, 'trend', desk.ticker);
    this.traders = owners.map((owner) => ({
      owner, trigger: this.s.trigger * desk.volatility * (1 + draws.next()), phase: draws.below(this.s.every), way: 0, held: 0, until: 0,
    }));
  }

  act(tick: Tick): void {
    const { desk, s } = this, now = middle(desk.book);
    this.past.push(now);
    if (this.past.length <= s.window) return;
    const move = now - this.past.shift()!;
    for (const t of this.traders) {
      if ((tick + t.phase) % s.every !== 0) continue;
      if (t.way !== 0) {
        if (tick < t.until && move * t.way > -t.trigger) continue;
        market(desk, t.owner, t.way === 1 ? -1 : 1, t.held);
        t.way = 0;
      } else if (Math.abs(move) > t.trigger) {
        t.way = move > 0 ? 1 : -1;
        const order = market(desk, t.owner, t.way, s.size);
        t.held = order.filled;
        t.until = tick + s.hold;
        if (t.held === 0) t.way = 0;
      }
    }
  }
}
