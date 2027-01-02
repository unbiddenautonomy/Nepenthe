import { MINUTE, MINUTES } from '../bars.ts';
import { exp } from '../maths.ts';
import { stream } from '../random.ts';
import { CUES, HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import { Bridge } from './bridge.ts';
import { CAUSE_DAY, MARKET_LOADS, MARKET_OWN } from './causes.ts';
import { companyHours, marketHours, type Hours } from './hours.ts';
import { INDUSTRIES, LOADS } from './loads.ts';
import { WORLD } from './settings.ts';

const DAY = Math.sqrt(1 - WORLD.overnight.rest);

/** What a day's prices follow, as the world settled it. The moves run from the open to the close, in usual days of each. */
export interface Plan {
  /** Names the day's random streams. */
  readonly seed: string;
  /** How rough the day is, against a usual one of 1: for the market and the causes, and for what the industries do. */
  readonly storm: number; readonly mild: number;
  /** How closely shares follow the market. */
  readonly tight: number;
  /** The part of the market's move that no cause explains, and the causes' own. */
  readonly market: number;
  readonly causes: readonly number[];
  /** Where a cause jumps at the hour of an event. What that does to companies reaches them as news. */
  readonly jumps: readonly { readonly at: number; readonly by: number; readonly tick: Tick; readonly wild: boolean }[];
  readonly industries: readonly number[];
  /** Each listed company: its place among the fifty, what it is worth at the open in paise, its own move, and how rough that is. */
  readonly companies: readonly { readonly at: number; readonly opens: number; readonly own: number; readonly stir: number }[];
}

/** What a path is called, and how far it usually goes in a day, in its own usual days. */
export interface Path { readonly name: string; readonly goes: number }
export const MARKET_PATH: Path = { name: 'market', goes: WORLD.path * MARKET_OWN.day };
export const CAUSE_PATHS: readonly Path[] = CUES.map((c, k) => ({ name: `cause ${c.id}`, goes: WORLD.path * CAUSE_DAY[k]! }));
export const INDUSTRY_PATHS: readonly Path[] = INDUSTRIES.map((name) => ({ name, goes: DAY }));
export const ownPath = (company: number): Path => ({ name: `company ${company}`, goes: DAY });

/** A path through the minutes of a day, each as lively as its hour. The live day and every chart of it draw the same one. */
export function minutesOf(seed: string, { name, goes }: Path, move: number, { moves }: Hours, rough: number): Bridge {
  const path = new Bridge(stream(seed, 'minutes', name), goes * rough / Math.sqrt(MINUTES));
  path.aimThrough(move, moves);
  return path;
}

/** One move of the day, a second at a time between the minutes it must pass through. */
class Tide {
  private readonly minutes: Bridge;
  private readonly seconds: Bridge;
  private readonly hours: Hours;
  constructor(seed: string, path: Path, move: number, hours: Hours, rough: number) {
    this.hours = hours;
    this.minutes = minutesOf(seed, path, move, hours, rough);
    this.seconds = new Bridge(stream(seed, 'seconds', path.name), path.goes * rough / Math.sqrt(MINUTES * MINUTE));
  }
  get at(): number { return this.seconds.at; }
  /** `minute` is the one that starts now, or -1 in the middle of one. */
  act(minute: number): number {
    if (minute >= 0) this.seconds.aim(this.minutes.next(), MINUTE, this.hours.moves[minute]!);
    return this.seconds.next();
  }
}

/** The hidden moves of a day as it is traded: the market's, each cause's, each industry's and each company's own. They run by the clock, and a halt does not stop them. */
export class Tides {
  private readonly plan: Plan;
  private readonly market: Tide;
  private readonly causes: (Tide | undefined)[];
  private readonly industries: Tide[];
  private readonly own: Tide[];
  /** What each listed company is worth now without today's news, in paise. */
  readonly worth: number[];
  /** How far the market, its causes and its industry moved each listed company in the last second, as a logarithm. Everybody can see those, and only a company's own part has to be found out. */
  readonly seen: number[];
  private readonly common: number[];

  constructor(plan: Plan) {
    const { seed, storm, mild } = plan, all = marketHours(seed);
    this.plan = plan;
    this.market = new Tide(seed, MARKET_PATH, plan.market, all, storm);
    // US shares trade while India sleeps, and stand still all day.
    this.causes = CAUSE_PATHS.map((path, k) => (path.goes > 0 ? new Tide(seed, path, plan.causes[k]!, all, storm) : undefined));
    this.industries = plan.industries.map((move, i) => new Tide(seed, INDUSTRY_PATHS[i]!, move, all, mild));
    this.own = plan.companies.map(({ at, own, stir }) => new Tide(seed, ownPath(at), own, companyHours(seed, at), stir));
    this.worth = plan.companies.map((c) => c.opens);
    this.seen = plan.companies.map(() => 0);
    this.common = plan.companies.map(() => 0);
  }

  act(tick: Tick): void {
    if (tick < HOURS.opens || tick >= HOURS.closes) return;
    const into = tick - HOURS.opens, starts = into % MINUTE === 0 ? into / MINUTE : -1, causes = this.causes.map((t) => t?.act(starts) ?? 0), industries = this.industries.map((t) => t.act(starts)), { tight } = this.plan;
    const market = this.market.act(starts) + tight * causes.reduce((sum, c, k) => sum + MARKET_LOADS[k]! * c, 0);
    this.plan.companies.forEach(({ at, opens }, i) => {
      const load = LOADS[at]!;
      const industry = load.shared * industries[load.industry]!;
      let sum = load.market * market;
      for (let k = 0; k < causes.length; k++) sum += load.causes[k]! * causes[k]!;
      const own = load.own * this.own[i]!.act(starts), seen = sum + WORLD.seen.industry * industry + WORLD.seen.own * own;
      this.seen[i] = seen - this.common[i]!;
      this.common[i] = seen;
      this.worth[i] = opens * exp(sum + industry + own);
    });
  }

  /** How far a cause has come since the open, in its usual days, with the jumps up to now. */
  cause(k: number, tick: Tick): number { return this.plan.jumps.reduce((sum, j) => sum + (j.at === k && j.tick < tick ? j.by : 0), this.causes[k]?.at ?? 0); }
  /** How far everything has come since the open: the market's own part, each cause without its jumps, the industries, and each listed company's own. */
  moves(): { market: number; causes: number[]; industries: number[]; own: number[] } {
    return { market: this.market.at, causes: this.causes.map((c) => c?.at ?? 0), industries: this.industries.map((t) => t.at), own: this.own.map((t) => t.at) };
  }
}
