import type { Phase, Taking } from '../exchange.ts';
import type { Hearer } from '../news/news.ts';
import type { Shock } from '../news/shock.ts';
import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import type { Program } from '../world/institutions.ts';
import { Believers } from './believers.ts';
import { FailedBreaks } from './breaks.ts';
import type { Desk } from './desk.ts';
import { EarlyTraders, type EarlyTrade } from './early.ts';
import { Hands } from './hands.ts';
import { Intraday } from './intraday.ts';
import { Makers } from './makers.ts';
import { Noise } from './noise.ts';
import type { CrowdSettings } from './settings.ts';
import { Trend } from './trend.ts';
import { readingsOf, Value } from './value.ts';

/** Traders in each company. */
export const crowdSize = (s: CrowdSettings): number => s.makers.count + s.noise.count + s.believers.count + s.trend.count + s.intraday.count;

/** What the institutions bring to one company today: their large orders, the number each trades under, and the trading desk that watches it. */
export interface Large { readonly programs: readonly Program[]; readonly ownerOf: (who: number) => number; readonly watcher: number }

/** Everyone who trades one company. */
export class TickerCrowd implements Hearer {
  readonly value: Value;
  readonly desk: Desk;
  private readonly listeners: number;
  private readonly auctions: CrowdSettings['auctions'];
  private readonly early: EarlyTraders;
  readonly makers: Makers;
  private readonly noise: Noise;
  private readonly believers: Believers;
  private readonly trend: Trend;
  private readonly intraday: Intraday;
  private readonly breaks: FailedBreaks;
  readonly hands: Hands;

  /** `first` is the first of this crowd's owner numbers, and `worth` what a share is worth at the open. */
  constructor(desk: Desk, first: number, settings: CrowdSettings, worth: number, large: Large) {
    let next = first;
    const owners = (count: number) => Array.from({ length: count }, () => next++);
    this.desk = desk;
    this.listeners = settings.believers.count;
    this.auctions = settings.auctions;
    this.value = new Value(worth);
    this.makers = new Makers(desk, settings, owners(settings.makers.count));
    const regulars = owners(settings.noise.count);
    this.noise = new Noise(desk, settings, regulars);
    this.early = new EarlyTraders(desk, regulars);
    this.believers = new Believers(desk, settings, this.value, owners(settings.believers.count));
    this.trend = new Trend(desk, settings, owners(settings.trend.count));
    this.intraday = new Intraday(desk, settings, owners(settings.intraday.count));
    this.hands = new Hands(desk, settings, large.programs, large.ownerOf);
    this.breaks = new FailedBreaks(desk, settings, large.watcher);
  }

  heard(way: Way, qty: number, waited: number): void { this.makers.heard(way, qty, waited); }

  /** Someone will know a line before it prints. */
  expect(trade: EarlyTrade): void { this.early.expect(trade); }
  forget(line: number): void { this.early.forget(line); }

  /** Each kind of trader takes the news in its own way. Trend followers only ever see the price. */
  hear(shock: Shock, truth: number, tick: Tick): void {
    const { seed, ticker } = this.desk;
    if (truth !== 0) this.value.learn(truth);
    this.value.hear(shock, tick, readingsOf(shock, tick, this.listeners, stream(seed, 'hearing', shock.key, ticker)));
    this.makers.startle(shock.stir);
    this.noise.stir(stream(seed, 'burst', shock.key, ticker), tick, shock.stir, shock.way);
  }

  /** The exchange has moved to another phase of the day. */
  enter(tick: Tick, phase: Phase): void { if (phase === 'trading') this.makers.open(); else this.makers.withdraw(); this.hands.enter(tick, phase); }

  act(tick: Tick, phase: Phase, taking: Taking): void {
    if (phase === 'trading') {
      this.makers.act(tick);
      this.noise.act(tick);
      this.early.act(tick);
      this.hands.act(tick, phase, taking);
      this.believers.act(tick, 0);
      this.trend.act(tick);
      this.intraday.act(tick);
      this.breaks.act(tick);
    } else if (taking !== 'nothing') {
      const closing = phase === 'closing', { noise, believers } = closing ? this.auctions.closing : this.auctions.opening, eager = closing ? 1 : this.desk.hours.opening;
      if (closing && taking === 'all') { this.trend.leaveAll(); this.intraday.leaveAll(); this.breaks.leaveAll(); }
      this.hands.act(tick, phase, taking);
      this.noise.gather(tick, noise * eager, taking === 'limits');
      this.believers.act(tick, believers * eager);
    }
  }
}
