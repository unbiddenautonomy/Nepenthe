import { stream, type Stream } from '../random.ts';
import { DAY_TICKS, OPEN_PRICE } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

/** The hidden worth of a share, and what the crowd believes it is. News will move the two apart. */
export class Value {
  fair = OPEN_PRICE;
  private readonly draws: Stream;
  private readonly move: number;

  constructor(desk: Desk, settings: CrowdSettings) {
    this.draws = stream(desk.seed, 'value', desk.ticker);
    this.move = settings.value.dayMove * desk.volatility / Math.sqrt(DAY_TICKS);
  }

  get belief(): number { return this.fair; }

  act(): void { this.fair *= 1 + this.move * this.draws.normal(); }
}
