import type { Tick, Way } from '../units.ts';
import { Believers } from './believers.ts';
import type { Desk } from './desk.ts';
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
  private readonly makers: Makers;
  private readonly noise: Noise;
  private readonly believers: Believers;
  private readonly trend: Trend;

  /** `first` is the first of this crowd's owner numbers. */
  constructor(desk: Desk, first: number, settings: CrowdSettings = CROWD) {
    let next = first;
    const owners = (count: number) => Array.from({ length: count }, () => next++);
    this.value = new Value(desk, settings);
    this.makers = new Makers(desk, settings, owners(settings.makers.count));
    this.noise = new Noise(desk, settings, owners(settings.noise.count));
    this.believers = new Believers(desk, settings, this.value, owners(settings.believers.count));
    this.trend = new Trend(desk, settings, owners(settings.trend.count));
  }

  heard(way: Way, qty: number): void { this.makers.heard(way, qty); }

  act(tick: Tick): void {
    this.value.act();
    this.makers.act();
    this.noise.act(tick);
    this.believers.act(tick);
    this.trend.act(tick);
  }
}
