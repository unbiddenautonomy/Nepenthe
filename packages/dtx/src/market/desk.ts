import { DAY_TICKS, openDay, Pace, RULESET, type DaySettings, type Market } from '@nepenthe/market-core';
import type { Cares, Clock, Paise, Update, Watch } from '../contract/feed.ts';
import type { Channel, Frame, FromMarket, Question, ToMarket } from '../contract/messages.ts';
import { SimBroker } from './broker.ts';
import { Director, TEMPO } from './director.ts';
import { SimFeed } from './feed.ts';

export type Session = Pick<DaySettings, 'seed' | 'date' | 'wire'>;
/** Rupees the paper account begins with, unless a setting says otherwise. */
export const START: Paise = 1_000_000_00;

const READS = new Set<Question['kind']>(['candles', 'margin', 'note', 'prints', 'traded']);
/** Market seconds that pass between two looks of the director's, and those of a skip that are run at a time. */
const LOOKS = 5, STRIDE = 60;
/** Above this many times real speed nobody can read each change, so the windows hear of them together, once in so many real milliseconds. Ten times a second still looks like a market that moves, and leaves the computer its breath. */
const READABLE = 10, TOGETHER = 100;
/** What the clock shows while it skips. */
const SKIPPING = Math.max(...Object.values(TEMPO));

/** What one pane was last told, so that it is told only what has changed. */
class Watcher {
  private readonly what: Watch;
  private readonly told = new Map<string, string>();
  /** When the last bar it heard of each name starts. */
  private readonly bar = new Map<string, number>();
  /** Trades before this tick have been sent. */
  private seen: number;

  constructor(what: Watch, tick: number) { this.what = what; this.seen = Math.max(0, tick - RECENT); }

  updates(feed: SimFeed, tick: number): Update[] {
    const { ids, quote, depth, trades, bars } = this.what, out: Update[] = [];
    const tell = (update: Update) => { const key = `${update.kind} ${update.id}`, now = JSON.stringify(update); if (this.told.get(key) !== now) { this.told.set(key, now); out.push(update); } };
    for (const id of ids) {
      if (quote) tell({ kind: 'quote', id, quote: feed.quote(id) });
      if (depth) tell({ kind: 'depth', id, bids: feed.depth(id, 'bids', depth), asks: feed.depth(id, 'asks', depth), all: feed.all(id) });
      if (trades) { const prints = feed.prints(id, this.seen); if (prints.length) out.push({ kind: 'trades', id, trades: prints }); }
      // A bar that ended since the last word is told once more as it closed, before the ones that came after it.
      if (bars) for (const bar of feed.forming(id, bars, this.bar.get(id))) { this.bar.set(id, bar.time); tell({ kind: 'bar', id, interval: bars, bar }); }
    }
    this.seen = tick;
    return out;
  }
}
/** A pane that opens on the tape is given the last few minutes of it. */
const RECENT = 300;

interface Window { post(message: FromMarket): void; watchers: Map<number, Watcher>; clock: string; account: string; /** Lines of the wire it has been told. */ told: number; cares?: Cares }

/** One running market, with its feed and its broker, and every window that looks at it. */
export class SimDesk {
  readonly market: Market;
  readonly feed: SimFeed;
  readonly broker: SimBroker;
  readonly director: Director;
  private readonly pace = new Pace(1);
  private directed = false;
  private skipping = false;
  /** Real milliseconds since the windows last heard. */
  private unsaid = 0;
  private readonly windows = new Set<Window>();

  /** `market` is the session's own, unless a test brings a smaller one. */
  constructor(session: Session, start: Paise = START, market: Market = openDay({ ruleset: RULESET, ...session })) {
    this.market = market;
    this.feed = new SimFeed(market, session.seed);
    this.broker = new SimBroker(this.market, this.feed.about.instruments, start);
    this.director = new Director(this.market, this.feed, this.broker);
  }

  /** Runs the market on, and stops at every tick on which the broker has something to do. How a stretch is divided changes nothing. */
  run(ticks: number): void {
    const { market: { view }, broker } = this;
    for (const end = Math.min(DAY_TICKS, view.tick + ticks); view.tick < end;) {
      broker.act();
      this.market.step(Math.min(end, broker.acts()) - view.tick);
      broker.follow();
    }
  }

  /** Passes some real time, and tells every window what came of it. Most calls are too soon for a whole tick, and nothing changes between ticks. */
  pass(milliseconds: number): void {
    const due = this.skipping ? STRIDE : this.pace.pass(milliseconds), { view } = this.market;
    let news = false;
    this.unsaid += milliseconds;
    if (due <= 0 || view.tick >= DAY_TICKS) { this.skipping = false; return; }
    for (const end = view.tick + due; view.tick < Math.min(end, DAY_TICKS);) {
      this.run(Math.min(LOOKS, end - view.tick));
      // What is left of a stretch belongs to the pace before, and is let go when something begins.
      if (this.director.look()) { news = true; if (this.directed || this.skipping) { this.skipping = false; break; } }
    }
    this.drive();
    if (news || this.unsaid >= TOGETHER || view.tick >= DAY_TICKS || (!this.skipping && this.pace.speed <= READABLE)) this.tell();
  }

  /** Gives the clock the pace the director wants, no faster than any window can follow. */
  private drive(): void {
    if (this.directed) this.pace.speed = TEMPO[this.director.tempo()];
    this.pace.speed = Math.min(this.pace.speed, ...[...this.windows].map((w) => w.cares?.most ?? Infinity));
  }

  /** Opens the desk to a window. */
  serve(channel: Channel<FromMarket, ToMarket>): void {
    const window: Window = { post: (m) => { channel.post(m); }, watchers: new Map(), clock: '', account: '', told: 0 };
    channel.listen((m) => {
      switch (m.kind) {
        case 'hello': {
          const clock = this.clock(), account = this.broker.account(), news = this.feed.news(0);
          Object.assign(window, { clock: JSON.stringify(clock), account: JSON.stringify(account), told: news.length });
          window.post({ kind: 'about', about: this.feed.about, clock, account, news, squareOff: this.broker.squareOff });
          this.windows.add(window);
          return;
        }
        case 'watch': window.watchers.set(m.watch, new Watcher({ ...m.what, ids: m.what.ids.filter((id) => this.feed.about.instruments.some((i) => i.id === id)) }, this.market.view.tick)); break;
        case 'unwatch': window.watchers.delete(m.watch); return;
        case 'speed': this.skipping = false; if (m.speed > 0) { this.pace.speed = m.speed; this.directed = false; } this.pace.paused = m.speed <= 0; this.drive(); break;
        case 'direct': this.directed = true; this.pace.paused = false; this.drive(); break;
        case 'step': this.run(m.seconds); this.director.look(); this.drive(); break;
        case 'skip': this.director.goOn(); this.skipping = true; break;
        case 'care': window.cares = m.cares; this.director.care(this.cares()); this.drive(); break;
        case 'ask': {
          let reply: FromMarket;
          try { reply = { kind: 'answer', ask: m.ask, value: this.answer(m.question) }; } catch (e) { reply = { kind: 'fault', ask: m.ask, says: e instanceof Error ? e.message : String(e) }; }
          // The account goes out first, so an order is on the blotter when its answer comes. A question that only reads changes nothing.
          if (!READS.has(m.question.kind)) this.tell();
          window.post(reply);
          return;
        }
      }
      this.tell();
    });
  }

  private answer(q: Question): unknown {
    switch (q.kind) {
      case 'place': return this.broker.place(q.order);
      case 'change': return this.broker.change(q.id, q.change);
      case 'cancel': return this.broker.cancel(q.id);
      case 'margin': return this.broker.margin(q.orders);
      case 'protect': return this.broker.protect(q.instrument, q.product, q.exits);
      case 'convert': return this.broker.convert(q.instrument, q.from, q.qty);
      case 'note': return this.broker.note();
      case 'traded': return this.feed.traded(q.id);
      case 'prints': return this.feed.between(q.id, q.from, q.to);
      case 'candles': return this.feed.candles(q.id, q.interval, q.from, q.to);
    }
  }

  private clock(): Clock {
    const { cause } = this.director;
    return { ...this.feed.clock(this.skipping ? SKIPPING : this.pace.paused ? 0 : this.pace.speed), ...(this.directed ? { tempo: this.skipping ? 'quiet' : this.director.tempo() } : {}), ...(cause ? { cause } : {}) };
  }

  /** What every window cares about, taken together. The name in front in the first of them comes first. */
  private cares(): Cares {
    const all = [...this.windows].flatMap((w) => w.cares ?? []), writing = all.find((c) => c.writing !== undefined)?.writing, known = (id: string) => this.feed.about.instruments.some((i) => i.id === id);
    return { names: [...new Set(all.flatMap((c) => c.names))].filter(known), levels: all.flatMap((c) => c.levels).filter((l) => known(l.id)), ...(writing !== undefined && known(writing) ? { writing } : {}) };
  }

  /** Sends every window what has changed since it last heard, as one message. */
  private tell(): void {
    this.unsaid = 0;
    const clock = this.clock(), account = this.broker.account(), printed = this.market.view.headlines(0).length, now = { clock: JSON.stringify(clock), account: JSON.stringify(account) };
    for (const w of this.windows) {
      const frame: Frame = { kind: 'frame', updates: [] };
      if (w.clock !== now.clock) { frame.clock = clock; w.clock = now.clock; }
      if (w.account !== now.account) { frame.account = account; w.account = now.account; }
      if (w.told < printed) { frame.news = this.feed.news(0).slice(w.told); w.told = printed; }
      for (const [watch, watcher] of w.watchers) { const updates = watcher.updates(this.feed, this.market.view.tick); if (updates.length) frame.updates.push({ watch, updates }); }
      if (frame.clock || frame.account || frame.news || frame.updates.length) w.post(frame);
    }
  }
}
