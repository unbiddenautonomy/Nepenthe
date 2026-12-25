import type { Phase, Taking } from '../exchange.ts';
import type { Hearer } from '../news/news.ts';
import type { Shock } from '../news/shock.ts';
import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import { Believers } from './believers.ts';
import type { Desk } from './desk.ts';
import { EarlyTraders, type EarlyTrade } from './early.ts';
import { Makers } from './makers.ts';
import { Noise } from './noise.ts';
import type { CrowdSettings } from './settings.ts';
import { Trend } from './trend.ts';
import { readingsOf, Value } from './value.ts';

/** Traders in each company. */
export const crowdSize = (s: CrowdSettings): number => s.makers.count + s.noise.count + s.believers.count + s.trend.count;

/** The four kinds of trader in one company. */
export class TickerCrowd implements Hearer {
  readonly value: Value;
  private readonly desk: Desk;
  private readonly listeners: number;
  private readonly auctions: CrowdSettings['auctions'];
  private readonly early: EarlyTraders;
  private readonly makers: Makers;
  private readonly noise: Noise;
  private readonly believers: Believers;
  private readonly trend: Trend;

  /** `first` is the first of this crowd's owner numbers, and `worth` what a share is worth at the open. */
  constructor(desk: Desk, first: number, settings: CrowdSettings, worth: number) {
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
  }

  heard(way: Way, qty: number): void { this.makers.heard(way, qty); }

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
  enter(phase: Phase): void { if (phase === 'trading') this.makers.open(); else this.makers.withdraw(); }

  act(tick: Tick, phase: Phase, taking: Taking): void {
    if (phase === 'trading') {
      this.makers.act();
      this.noise.act(tick);
      this.early.act(tick);
      this.believers.act(tick, 0);
      this.trend.act(tick);
    } else if (taking !== 'nothing') {
      const { noise, believers } = phase === 'closing' ? this.auctions.closing : this.auctions.opening;
      if (phase === 'closing' && taking === 'all') this.trend.leaveAll();
      this.noise.gather(tick, noise, taking === 'limits');
      this.believers.act(tick, believers);
    }
  }
}
