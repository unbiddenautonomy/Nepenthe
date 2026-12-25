import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';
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
    this.traders = owners.map((owner) => ({ owner, trigger: this.s.trigger * desk.unit * (1 + draws.next()), phase: draws.below(this.s.every), way: 0, held: 0, until: 0 }));
  }

  act(tick: Tick): void {
    const { desk, s } = this, now = desk.middle();
    this.past.push(now);
    if (this.past.length <= s.window) return;
    const move = now - this.past.shift()!;
    for (const t of this.traders) {
      if ((tick + t.phase) % s.every !== 0) continue;
      if (t.way !== 0) {
        if (tick < t.until && move * t.way > -t.trigger) continue;
        this.leave(t);
      } else if (Math.abs(move) > t.trigger) {
        const way = move > 0 ? 1 : -1;
        t.held = desk.market(t.owner, way, desk.shares(s.size)).filled;
        t.until = tick + s.hold;
        if (t.held > 0) t.way = way;
      }
    }
  }

  /** Trading stops. Nobody here means to hold on, so what they have goes into the auction. */
  leaveAll(): void {
    this.past.length = 0;
    for (const t of this.traders) if (t.way !== 0) this.leave(t);
  }

  private leave(t: { owner: number; way: Way | 0; held: number }): void {
    this.desk.market(t.owner, t.way === 1 ? -1 : 1, t.held);
    t.way = 0;
  }
}
