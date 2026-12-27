import { DAY_TICKS, tickAt, type Tick } from '@nepenthe/market-core';
import type { Paise } from '../contract/feed.ts';
import type { SceneNow, Standing } from '../contract/play.ts';
import type { SimBroker } from './broker.ts';
import { briefOf, cast, paceAt, type Scene, type Take } from './scene.ts';
import type { DayTime } from './time.ts';

/** Ticks between two looks at the account while it holds anything. They fall on the same ticks however the day is run, so a replay ends where the session did. */
const LOOKS = 5;

/** One session from its beginning to its end: a scene, or a day of free play that ends with the day, or when the visitor says so. It keeps the score, and never touches the market. */
export class Session {
  state: Standing['state'];
  readonly scene: Scene | undefined;
  readonly take: Take | undefined;
  private readonly broker: SimBroker;
  private readonly start: Paise;
  readonly from: Tick;
  private readonly to: Tick;
  private score: Paise = 0;
  private deepest: Paise = 0;
  private ended: Standing['ended'];

  constructor(broker: SimBroker, start: Paise, scene?: Scene, take?: Take) {
    this.broker = broker;
    this.start = start;
    this.scene = scene;
    this.take = take;
    this.from = scene ? tickAt(scene.from) : 0;
    this.to = scene ? tickAt(scene.to) : DAY_TICKS;
    this.state = scene ? 'setting' : 'on';
  }

  /** The tick the market may run to for now. */
  stops(tick: Tick): Tick { return this.state === 'setting' ? this.from : this.state === 'on' ? this.to : tick; }
  /** The next tick on which the account has to be looked at. */
  looks(tick: Tick): Tick { return this.state === 'on' && this.scene ? tick + LOOKS - (tick % LOOKS) : Infinity; }

  /** Told after every stretch the market has run. */
  look(tick: Tick): void {
    if (this.state === 'setting' && tick >= this.from) this.state = 'ready';
    if (this.state !== 'on' || (tick < this.to && (!this.scene || tick % LOOKS))) return;
    this.count();
    if (this.scene?.loss && this.score <= -this.scene.loss * 100) this.end('loss'); else if (tick >= this.to) this.end('time');
  }
  begin(): void { if (this.state === 'ready') this.state = 'on'; }
  end(why: NonNullable<Standing['ended']>): void { if (this.state !== 'on') return; this.count(); this.state = 'over'; this.ended = why; }
  private count(): void { this.score = this.broker.worth() - this.start; this.deepest = Math.min(this.deepest, this.score); }

  /** Asking changes nothing. The lowest point is taken only on the ticks that every run of the session looks at. */
  standing(): Standing {
    if (this.state === 'on') this.score = this.broker.worth() - this.start;
    const medals = this.take?.medals ?? [], medal = this.ended === 'loss' ? 0 : medals.filter((m) => this.score >= m * 100).length as Standing['medal'];
    return { state: this.state, score: this.score, deepest: this.deepest, medal, ...(this.ended ? { ended: this.ended, ...(this.take ? { reveal: this.take.reveal.map((t) => cast(t, this.take!)) } : {}) } : {}) };
  }

  /** Market seconds a second that the scene asks for now. */
  speed(tick: Tick): number { return this.scene ? paceAt(this.scene, tick) : Infinity; }
  /** What the page is told of the scene. */
  now(at: DayTime): SceneNow | undefined {
    const { scene, take } = this, told = (text: string) => cast(text, take!);
    return scene && take && {
      ...briefOf(scene), take: scene.takes.indexOf(take), story: scene.story.map(told), goal: told(scene.goal), tips: scene.tips.map(told), names: [...take.names], from: at(this.from), to: at(this.to), start: this.start,
      medals: take.medals.map((m) => m * 100) as [Paise, Paise, Paise], ...(scene.loss ? { loss: scene.loss * 100 } : {}),
    };
  }
}
