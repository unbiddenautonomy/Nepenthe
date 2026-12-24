import type { Shock } from '../news/shock.ts';
import { stream } from '../random.ts';
import type { Tick, Way } from '../units.ts';
import { Believers } from './believers.ts';
import type { Desk } from './desk.ts';
import { EarlyTraders, type EarlyTrade } from './early.ts';
import { Makers } from './makers.ts';
import { Noise } from './noise.ts';
import { CROWD, type CrowdSettings } from './settings.ts';
import { Trend } from './trend.ts';
import { Value } from './value.ts';

/** Traders on each ticker. */
export const crowdSize = (s: CrowdSettings = CROWD): number => s.makers.count + s.noise.count + s.believers.count + s.trend.count;

/** The four kinds of trader on one ticker. */
export class TickerCrowd {
  readonly value: Value;
  private readonly desk: Desk;
  private readonly early: EarlyTraders;
  private readonly makers: Makers;
  private readonly noise: Noise;
  private readonly believers: Believers;
  private readonly trend: Trend;

  /** `first` is the first of this crowd's owner numbers. */
  constructor(desk: Desk, first: number, settings: CrowdSettings = CROWD) {
    let next = first;
    const owners = (count: number) => Array.from({ length: count }, () => next++);
    this.desk = desk;
    this.value = new Value(desk, settings);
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

  /** Each kind of trader takes the news in its own way. Trend followers only ever see the price. */
  shock(shock: Shock, tick: Tick): void {
    const { seed, ticker } = this.desk;
    this.value.hear(shock, tick, stream(seed, 'hearing', shock.key, ticker));
    this.makers.startle(shock.stir);
    this.noise.stir(stream(seed, 'burst', shock.key, ticker), tick, shock.stir, shock.way);
  }

  act(tick: Tick): void {
    this.value.act();
    this.makers.act();
    this.noise.act(tick);
    this.early.act(tick);
    this.believers.act(tick);
    this.trend.act(tick);
  }
}
