import type { Order } from '../book.ts';
import { NEWS } from '../news/settings.ts';
import { stream, type Stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import { limit, market, type Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** Noise traders buy and sell for reasons of their own. Every tick spends the same draws whether or not one trades. */
export class Noise {
  private readonly draws: Stream;
  private readonly waiting: { order: Order; until: Tick }[] = [];
  private bursts: { draws: Stream; until: Tick; stir: number; way: Way | 0 }[] = [];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['noise'];
  private readonly owners: number[];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.noise;
    this.owners = owners;
    this.draws = stream(desk.seed, 'noise', desk.ticker);
  }

  /** News brings a rush of orders, drawn from the shock's own stream so the usual ones stay as they were. */
  stir(draws: Stream, tick: Tick, stir: number, way: Way | 0): void { this.bursts.push({ draws, until: tick + NEWS.burst.lasts, stir, way }); }

  act(tick: Tick): void {
    while (this.waiting.length && this.waiting[0]!.until <= tick) this.desk.book.cancel(this.waiting.shift()!.order);
    this.maybe(this.draws, this.s.rate, 0.5, tick);
    if (!this.bursts.length) return;
    this.bursts = this.bursts.filter((b) => b.until > tick);
    for (const b of this.bursts) for (let i = 0; i < NEWS.burst.slots; i++) this.maybe(b.draws, this.s.rate * b.stir, 0.5 + NEWS.burst.lean * b.way * b.stir, tick);
  }

  private maybe(draws: Stream, rate: number, buying: number, tick: Tick): void {
    const { s, desk } = this;
    const comes = draws.next() < rate, way = draws.next() < buying ? 1 : -1, resting = draws.next() < s.limitShare;
    const owner = this.owners[draws.below(this.owners.length)]!, behind = draws.below(s.behind + 1);
    const qty = Math.min(s.sizeLimit, 10 * Math.ceil(draws.exponential() * s.size / 10 + 0.001));
    if (!comes) return;
    if (!resting) { market(desk, owner, way, qty); return; }
    const best = desk.book.best(way);
    if (!best) return;
    const order = limit(desk, owner, way, qty, best - way * behind);
    if (order) this.waiting.push({ order, until: tick + s.patience });
  }
}
