import { MINUTE, MINUTES } from '../bars.ts';
import { exp } from '../maths.ts';
import { stream } from '../random.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import { Bridge } from './bridge.ts';
import { INDUSTRIES, LOADS } from './loads.ts';
import { WORLD } from './settings.ts';

const STEP = Math.sqrt((1 - WORLD.overnight) / MINUTES);

/** What a day's prices follow, as the world settled it. The three moves run from the open to the close, in usual days of each. */
export interface Plan {
  /** Names the day's random streams. */
  readonly seed: string;
  readonly storm: number;
  readonly market: number;
  readonly industries: readonly number[];
  /** Each listed company: its place among the fifty, what it is worth at the open in paise, and its own move. */
  readonly companies: readonly { readonly at: number; readonly opens: number; readonly own: number }[];
}

/** A path through the minutes of a day. The live day and every chart of it draw the same one. */
export function minutesOf(plan: Pick<Plan, 'seed' | 'storm'>, name: string, move: number): Bridge {
  const path = new Bridge(stream(plan.seed, 'minutes', name), STEP * plan.storm);
  path.aim(move, MINUTES);
  return path;
}

/** One move of the day, a second at a time between the minutes it must pass through. */
class Tide {
  private readonly minutes: Bridge;
  private readonly seconds: Bridge;
  constructor(plan: Plan, name: string, move: number) {
    this.minutes = minutesOf(plan, name, move);
    this.seconds = new Bridge(stream(plan.seed, 'seconds', name), STEP * plan.storm / Math.sqrt(MINUTE));
  }
  act(starts: boolean): number {
    if (starts) this.seconds.aim(this.minutes.next(), MINUTE);
    return this.seconds.next();
  }
}

/** The hidden moves of a day as it is traded: the market's, each industry's and each company's own. They run by the clock, and a halt does not stop them. */
export class Tides {
  private readonly plan: Plan;
  private readonly market: Tide;
  private readonly industries: Tide[];
  private readonly own: Tide[];
  /** What each listed company is worth now without today's news, in paise. */
  readonly worth: number[];

  constructor(plan: Plan) {
    this.plan = plan;
    this.market = new Tide(plan, 'market', plan.market);
    this.industries = plan.industries.map((move, i) => new Tide(plan, INDUSTRIES[i]!, move));
    this.own = plan.companies.map(({ at, own }) => new Tide(plan, `company ${at}`, own));
    this.worth = plan.companies.map((c) => c.opens);
  }

  act(tick: Tick): void {
    if (tick < HOURS.opens || tick >= HOURS.closes) return;
    const starts = (tick - HOURS.opens) % MINUTE === 0, market = this.market.act(starts), industries = this.industries.map((t) => t.act(starts));
    this.plan.companies.forEach(({ at, opens }, i) => {
      const load = LOADS[at]!;
      this.worth[i] = opens * exp(load.market * market + load.shared * industries[load.industry]! + load.own * this.own[i]!.act(starts));
    });
  }
}
