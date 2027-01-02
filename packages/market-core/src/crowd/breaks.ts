import { HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/**
 * A trading desk in one company. It marks the highest and lowest price of the first part of the day, and waits for a break that fails: the price
 * goes past one of them, finds nobody there, and comes back. Then it trades the way back, and is out by the middle of the range or when it was wrong.
 * It holds nothing overnight.
 */
export class FailedBreaks {
  private high = 0;
  private low = Infinity;
  /** The break it watches: which way, when it began, and how far it has gone. */
  private way: Way | 0 = 0;
  private since: Tick = 0;
  private furthest = 0;
  /** Where it gives up and where it is content, while it holds something. */
  private wrong = 0;
  private right = 0;
  private want = 0;
  private readonly desk: Desk;
  private readonly owner: number;
  private readonly s: CrowdSettings['breaks'];

  constructor(desk: Desk, settings: CrowdSettings, owner: number) { this.desk = desk; this.owner = owner; this.s = settings.breaks; }

  act(tick: Tick): void {
    const { s, desk, owner } = this;
    if (tick % s.every !== 0) return;
    const px = desk.middle(), { unit } = desk;
    if (tick < HOURS.opens + s.range) { if (px > this.high) this.high = px; if (px < this.low) this.low = px; return; }
    const held = desk.holding(owner), late = tick > HOURS.closes - s.leaves;
    if (this.want !== 0) {
      const way = this.want > 0 ? 1 : -1;
      if (late || (px - this.wrong) * way <= 0 || (px - this.right) * way >= 0) this.want = 0;
      else if (Math.abs(held) < Math.abs(this.want)) desk.market(owner, way, Math.min(desk.shares(s.clip), Math.abs(this.want) - Math.abs(held)));
    }
    if (this.want === 0 && held !== 0) { desk.market(owner, held > 0 ? -1 : 1, Math.min(desk.shares(s.clip), Math.abs(held))); return; }
    if (this.want !== 0 || late) return;
    const past = px > this.high + s.past * unit ? 1 : px < this.low - s.past * unit ? -1 : 0;
    if (past !== 0) {
      if (this.way !== past) { this.way = past; this.since = tick; this.furthest = px; }
      if ((px - this.furthest) * past > 0) this.furthest = px;
      // A break that lasts is a new edge, and the desk looks for the next one there.
      if (tick - this.since > s.fails) { if (past === 1) this.high = px; else this.low = px; this.way = 0; }
      return;
    }
    const edge = this.way === 1 ? this.high : this.low;
    if (this.way === 0 || (edge - px) * this.way < s.back * unit) return;
    if (tick - this.since <= s.fails) {
      this.want = -this.way * desk.shares(s.size);
      this.wrong = this.furthest + this.way * s.room * unit;
      this.right = (this.high + this.low) / 2;
    }
    if (this.way === 1) this.high = Math.max(this.high, this.furthest); else this.low = Math.min(this.low, this.furthest);
    this.way = 0;
  }

  /** Trading stops with something still held. */
  leaveAll(): void { const held = this.desk.holding(this.owner); this.want = 0; if (held !== 0) this.desk.market(this.owner, held > 0 ? -1 : 1, Math.abs(held)); }
}
