import type { Order } from '../book.ts';
import { stream, type Stream } from '../random.ts';
import { COMPANIES, HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

interface Act { readonly desk: Desk; readonly at: Tick; readonly until: Tick; /** The way they mean to trade. The wall goes up on the other side. */ readonly way: Way }

/**
 * Somebody who stacks orders they never mean to fill. Others lean away from a wall, so the price comes to the small order that
 * is meant, and the wall is gone before anyone reaches it. They come on some days, to one or two companies.
 */
export class Spoofer {
  private readonly acts: Act[];
  private readonly owner: number;
  private readonly s: CrowdSettings['spoofer'];
  private readonly draws: Stream;
  private now: Act | undefined;
  private walls: Order[] = [];
  private meant: Order | undefined;
  /** Where they may still hold something. It is sold or bought back after the last act. */
  private used: Desk[];

  /** `deskOf` gives a company's desk by its place among the fifty, when it is listed. */
  constructor(settings: CrowdSettings, seed: string, deskOf: (company: number) => Desk | undefined, owner: number) {
    const s = this.s = settings.spoofer, plan = stream(seed, 'spoofer'), comes = plan.next() < s.days, first = HOURS.opens + s.after, last = HOURS.closes - s.before, acts: Act[] = [];
    this.owner = owner;
    this.draws = stream(seed, 'spoofer hands');
    const companies = Array.from({ length: s.companies }, () => plan.below(COMPANIES.length)), count = s.acts[0] + plan.below(s.acts[1] - s.acts[0] + 1), slot = Math.floor((last - first) / count);
    for (let i = 0; i < count; i++) {
      const company = companies[plan.below(companies.length)]!, at = first + i * slot + plan.below(slot - s.holds[1]), holds = s.holds[0] + plan.below(s.holds[1] - s.holds[0]), way: Way = plan.next() < 0.5 ? 1 : -1, desk = deskOf(company);
      if (comes && desk) acts.push({ desk, at, until: at + holds, way });
    }
    this.acts = acts;
    this.used = [...new Set(acts.map((a) => a.desk))];
  }

  act(tick: Tick): void {
    const { now } = this;
    if (now) { if (tick >= now.until || this.meant?.state !== 'resting' || this.near(now)) this.pull(now); return; }
    if (this.acts.length) { if (tick >= this.acts[0]!.at) this.stack(this.acts.shift()!); return; }
    for (const desk of this.used) { const held = desk.holding(this.owner); if (held !== 0) desk.market(this.owner, held > 0 ? -1 : 1, Math.abs(held)); }
    this.used = [];
  }

  /** A halt or the end of trading takes everything down. */
  stop(): void { if (this.now) this.pull(this.now); }

  private stack(act: Act): void {
    const { s, draws, owner } = this, { desk, way } = act, { book } = desk, wall: Way = way === 1 ? -1 : 1, front = book.best(wall), own = book.best(way);
    if (!front || !own) return;
    this.now = act;
    for (let i = 0; i < s.levels; i++) {
      const away = Math.max((s.ticks + i) * book.tick, (s.away + i * s.step) * desk.unit), order = desk.limit(owner, wall, desk.shares(s.size * (0.7 + 0.6 * draws.next())), front - wall * away);
      if (order) this.walls.push(order);
    }
    // They already hold what the last act left them with, and this one trades it back before it adds.
    this.meant = desk.limit(owner, way, desk.shares(s.means) + Math.max(0, -way * desk.holding(owner)), own);
  }

  /** The price is about to reach the wall. */
  private near({ desk, way }: Act): boolean {
    const wall: Way = way === 1 ? -1 : 1, first = this.walls[0], best = desk.book.best(wall);
    return !first || first.state !== 'resting' || !best || (best - first.px) * wall <= desk.book.tick;
  }

  private pull({ desk }: Act): void {
    for (const o of this.walls) desk.book.cancel(o);
    if (this.meant) desk.book.cancel(this.meant);
    this.walls = [];
    this.meant = undefined;
    this.now = undefined;
  }
}
