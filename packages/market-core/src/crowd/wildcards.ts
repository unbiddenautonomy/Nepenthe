import { stream, type Stream } from '../random.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick, Way } from '../units.ts';
import { tradeBy } from '../world/hours.ts';
import { DECK } from '../world/settings.ts';
import type { Wild } from '../world/wildcards.ts';
import type { Phase, Taking } from '../exchange.ts';
import type { TickerCrowd } from './index.ts';
import type { CrowdSettings } from './settings.ts';

const part = ([least, most]: readonly [number, number], size: number): number => least + (most - least) * size;

/** Whoever a rare event of the day happens to. The ones that are news reach the market through the wire, and need nobody here. */
export class Wildcard {
  private readonly wild: Wild;
  private readonly crowd: TickerCrowd;
  private readonly draws: Stream;
  /** Shares of a usual day in the company. */
  private readonly usual: number;
  /** Three numbers to trade under: whoever is in trouble, and the two sides of a block. */
  private readonly owner: number;
  private done = false;

  constructor(wild: Wild, crowd: TickerCrowd, settings: CrowdSettings, seed: string, first: number) {
    this.wild = wild;
    this.crowd = crowd;
    this.owner = first;
    this.usual = crowd.desk.shares(settings.usualShares);
    this.draws = stream(seed, 'wildcard hands');
  }

  act(tick: Tick, phase: Phase, taking: Taking): void {
    const { kind, size, way } = this.wild, { desk, makers } = this.crowd;
    if (kind === 'block') { if (!this.done && phase === 'pre-open' && taking === 'all' && tick >= HOURS.preOpen.limitOnly - 30) this.block(); return; }
    if (phase !== 'trading' || tick < this.wild.tick) return;
    if (kind === 'hole') { if (tick < this.wild.tick + part(DECK.hole.lasts, size)) makers.thin(DECK.hole.thin); return; }
    if (kind === 'mistake') {
      if (!this.done) {
        // Somebody typed a nought too many. The order stops where their own system does.
        this.done = true;
        desk.limit(this.owner, way, Math.round(this.usual * part(DECK.mistake.share, size)), desk.middle() * (1 + way * part(DECK.mistake.stops, size) * desk.dayMove), { now: true });
      } else if ((tick - this.wild.tick) % 20 === 0) this.undo(tick);
      return;
    }
    // Those who sold what they did not have must buy it back before the close, and the price they chase is their own.
    if (kind === 'squeeze' && (tick - this.wild.tick) % 10 === 0) {
      const want = this.usual * part(DECK.squeeze, size), into = (tradeBy(tick) - tradeBy(this.wild.tick)) / (1 - tradeBy(this.wild.tick)), due = want * into * into - Math.abs(desk.holding(this.owner));
      if (due >= 1) desk.market(this.owner, way, Math.round(Math.min(due, want / 40) * (0.6 + 0.8 * this.draws.next())) || 1);
    }
  }

  /** Two large holders meet in the opening auction, and the price hardly knows of it. */
  private block(): void {
    const { desk } = this.crowd, qty = Math.round(this.usual * part(DECK.block, this.wild.size)), { px } = desk.book.indicative();
    this.done = true;
    desk.limit(this.owner + 1, 1, qty, Math.min(desk.book.high, px * 1.01));
    desk.limit(this.owner + 2, -1, qty, Math.max(desk.book.low, px * 0.99));
  }

  /** The mistake is traded back bit by bit. */
  private undo(tick: Tick): void {
    const { desk } = this.crowd, held = desk.holding(this.owner), left = Math.max(1, (this.wild.tick + DECK.mistake.undoes - tick) / 20);
    if (held !== 0) desk.market(this.owner, (held > 0 ? -1 : 1) as Way, Math.ceil(Math.abs(held) / left));
  }
}
