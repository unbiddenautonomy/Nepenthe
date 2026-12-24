import type { Order } from '../book.ts';
import { stream, type Stream } from '../random.ts';
import type { Tick } from '../units.ts';
import { limit, market, type Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** Noise traders buy and sell for reasons of their own. Every tick spends the same draws whether or not one trades. */
export class Noise {
  private readonly draws: Stream;
  private readonly waiting: { order: Order; until: Tick }[] = [];
  private readonly desk: Desk;
  private readonly s: CrowdSettings['noise'];
  private readonly owners: number[];

  constructor(desk: Desk, settings: CrowdSettings, owners: number[]) {
    this.desk = desk;
    this.s = settings.noise;
    this.owners = owners;
    this.draws = stream(desk.seed, 'noise', desk.ticker);
  }

  act(tick: Tick): void {
    const { s, draws, desk } = this;
    while (this.waiting.length && this.waiting[0]!.until <= tick) desk.book.cancel(this.waiting.shift()!.order);
    const comes = draws.next() < s.rate, way = draws.next() < 0.5 ? 1 : -1, resting = draws.next() < s.limitShare;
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
