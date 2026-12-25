import { exp } from '../maths.ts';
import type { Shock } from '../news/shock.ts';
import { NEWS } from '../news/settings.ts';
import { stream, type Stream } from '../random.ts';
import { HOURS } from '../rulebook.ts';
import type { Tick } from '../units.ts';
import type { Desk } from './desk.ts';
import type { CrowdSettings } from './settings.ts';

interface Hearing { believed: number; levels: number[]; heard: Tick[] }
interface Topic { fades: boolean; start: Tick; hearings: Hearing[] }

/** The hidden worth of a share, and what the crowd believes it is. News moves the two apart, and only the truth moves worth. */
export class Value {
  /** Worth without any news. Everyone sees this part. */
  private quiet: number;
  /** What true news has added so far, as a logarithm. */
  private news = 0;
  private worth = 1;
  private readonly topics = new Map<string, Topic>();
  private readonly draws: Stream;
  private readonly move: number;
  private readonly listeners: number;

  constructor(desk: Desk, settings: CrowdSettings) {
    this.listeners = settings.believers.count;
    this.draws = stream(desk.seed, 'value', desk.ticker);
    this.move = desk.dayMove / Math.sqrt(HOURS.closes - HOURS.opens);
    // It has moved overnight, and the first auction finds out how far.
    const { overnight } = settings.value;
    this.quiet = desk.close * exp(this.draws.normal() * desk.dayMove * Math.sqrt(overnight / (1 - overnight)));
  }

  get fair(): number { return this.quiet * this.worth; }

  /** What the crowd would believe if everyone had heard everything and read it alike. */
  belief(tick: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) sum += t.hearings[t.hearings.length - 1]!.believed * this.left(t, tick);
    return this.quiet * exp(sum);
  }

  /** What one value trader believes now. */
  beliefOf(listener: number, tick: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) {
      let i = t.hearings.length - 1;
      while (i >= 0 && t.hearings[i]!.heard[listener]! > tick) i--;
      if (i >= 0) sum += t.hearings[i]!.levels[listener]! * this.left(t, tick);
    }
    return sum === 0 ? this.quiet : this.quiet * exp(sum);
  }

  act(): void { this.quiet *= 1 + this.move * this.draws.normal(); }

  /** A true story changes what the share is worth, at once and for good. */
  learn(change: number): void { this.news += change; this.worth = exp(this.news); }

  hear(shock: Shock, tick: Tick, draws: Stream): void {
    const { delay, delayLimit } = NEWS.hearing, levels: number[] = [], heard: Tick[] = [];
    for (let i = 0; i < this.listeners; i++) {
      heard.push(tick + Math.min(delayLimit, Math.round(draws.exponential() * delay)));
      levels.push(shock.belief * (1 + shock.doubt * draws.normal()));
    }
    const topic = this.topics.get(shock.topic) ?? { fades: shock.fades, start: tick, hearings: [] };
    topic.hearings.push({ believed: shock.belief, levels, heard });
    this.topics.set(shock.topic, topic);
    // A rumour ten half-lives old is worth a thousandth of what it was.
    for (const [key, t] of this.topics) if (t.fades && tick - t.start > 10 * NEWS.rumourHalfLife) this.topics.delete(key);
  }

  private left(t: Topic, tick: Tick): number {
    return t.fades ? exp(-0.6931471805599453 * (tick - t.start) / NEWS.rumourHalfLife) : 1;
  }
}
