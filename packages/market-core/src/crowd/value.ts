import { exp } from '../maths.ts';
import type { Shock } from '../news/shock.ts';
import { NEWS } from '../news/settings.ts';
import type { Stream } from '../random.ts';
import type { Tick } from '../units.ts';

/** When each value trader hears of a shock, and what each makes of it. */
export interface Readings { levels: number[]; heard: Tick[] }
interface Hearing { believed: number; doubt: number; /** What they make too much of, and since when. */ excites: number; since: Tick; levels: number[]; heard: Tick[] }
interface Topic { fades: boolean; start: Tick; hearings: Hearing[] }

/** The hidden worth of a share, and what the crowd believes it is. News moves the two apart, and only the truth moves worth. */
export class Value {
  /** Worth without today's news, in paise. The world moves it, and everyone sees this part. */
  quiet: number;
  /** What true news has added so far, as a logarithm. */
  private news = 0;
  private worth = 1;
  private readonly topics = new Map<string, Topic>();

  constructor(opens: number) { this.quiet = opens; }

  get fair(): number { return this.quiet * this.worth; }

  /** What the crowd would believe if everyone had heard everything and read it alike. */
  belief(tick: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) sum += this.now(t.hearings[t.hearings.length - 1]!, tick) * this.left(t, tick);
    return this.quiet * exp(sum);
  }

  /** How far apart traders are in what they make of the news, as a logarithm. */
  dispute(tick: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) { const h = t.hearings[t.hearings.length - 1]!, apart = h.believed * h.doubt * this.left(t, tick); sum += apart * apart; }
    return Math.sqrt(sum);
  }

  /** What one value trader believes now. */
  beliefOf(listener: number, tick: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) {
      let i = t.hearings.length - 1;
      while (i >= 0 && t.hearings[i]!.heard[listener]! > tick) i--;
      if (i >= 0) { const h = t.hearings[i]!; sum += h.levels[listener]! * (h.excites ? this.over(h, tick) : 1) * this.left(t, tick); }
    }
    return sum === 0 ? this.quiet : this.quiet * exp(sum);
  }

  /** Ticks since one value trader last heard something, or none if they have not. */
  heardAgo(listener: number, tick: Tick): number {
    let last = -Infinity;
    for (const t of this.topics.values()) for (const h of t.hearings) { const heard = h.heard[listener]!; if (heard <= tick && heard > last) last = heard; }
    return tick - last;
  }

  /** How much one value trader has just heard, as a logarithm of worth that wears off. */
  fresh(listener: number, tick: Tick, lasts: Tick): number {
    let sum = 0;
    for (const t of this.topics.values()) {
      let was = 0;
      for (const h of t.hearings) { const heard = h.heard[listener]!, level = h.levels[listener]!; if (heard <= tick && tick - heard < 8 * lasts) sum += Math.abs(level - was) * exp((heard - tick) / lasts); was = level; }
    }
    return sum;
  }

  /** A true story changes what the share is worth, at once and for good. */
  learn(change: number): void { this.news += change; this.worth = exp(this.news); }

  /** A chart of the past needs only what the crowd believes, so it leaves out the readings. */
  hear(shock: Shock, tick: Tick, { levels, heard }: Readings = { levels: [], heard: [] }): void {
    const topic = this.topics.get(shock.topic) ?? { fades: shock.fades, start: tick, hearings: [] };
    topic.hearings.push({ believed: shock.belief, doubt: shock.doubt, excites: shock.excites ?? 0, since: tick, levels, heard });
    this.topics.set(shock.topic, topic);
    // A rumour ten half-lives old is worth a thousandth of what it was.
    for (const [key, t] of this.topics) if (t.fades && tick - t.start > 10 * NEWS.rumourHalfLife) this.topics.delete(key);
  }

  private now(h: Hearing, tick: Tick): number { return h.believed * this.over(h, tick); }
  private over({ excites, since }: Hearing, tick: Tick): number { return excites ? 1 + excites * exp(-0.6931471805599453 * (tick - since) / NEWS.excites.halfLife) : 1; }
  private left(t: Topic, tick: Tick): number {
    return t.fades ? exp(-0.6931471805599453 * (tick - t.start) / NEWS.rumourHalfLife) : 1;
  }
}

/** Machines read a line within a second or two, people at a newswire within half a minute, and the rest hear of it over minutes. Talk takes longer to go round. */
export function readingsOf(shock: Shock, tick: Tick, count: number, draws: Stream): Readings {
  const levels: number[] = [], heard: Tick[] = [];
  let kind = 0, upTo = NEWS.hearing.speeds[0]!.share;
  for (let i = 0; i < count; i++) {
    while (kind < NEWS.hearing.speeds.length - 1 && (i + 0.5) / count > upTo) upTo += NEWS.hearing.speeds[++kind]!.share;
    const { least, usual, most } = NEWS.hearing.speeds[kind]!;
    heard.push(tick + Math.round(Math.min(most, least + draws.exponential() * usual) * (shock.pace ?? 1)));
    levels.push(shock.belief * (1 + shock.doubt * draws.normal()));
  }
  return { levels, heard };
}
