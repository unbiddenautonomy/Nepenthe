import { DAY_TICKS, openDay, Pace, RULESET, type DaySettings, type Market } from '@nepenthe/market-core';
import type { Paise, Update, Watch } from '../contract/feed.ts';
import type { Channel, Frame, FromMarket, Question, ToMarket } from '../contract/messages.ts';
import { SimBroker } from './broker.ts';
import { SimFeed } from './feed.ts';

export type Session = Pick<DaySettings, 'seed' | 'date' | 'wire'>;
/** Rupees the paper account begins with, unless a setting says otherwise. */
export const START: Paise = 1_000_000_00;

const READS = new Set<Question['kind']>(['candles', 'margin', 'note', 'traded']);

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

interface Window { post(message: FromMarket): void; watchers: Map<number, Watcher>; clock: string; account: string }

/** One running market, with its feed and its broker, and every window that looks at it. */
export class SimDesk {
  readonly market: Market;
  readonly feed: SimFeed;
  readonly broker: SimBroker;
  private readonly pace = new Pace(1);
  private readonly windows = new Set<Window>();

  /** `market` is the session's own, unless a test brings a smaller one. */
  constructor(session: Session, start: Paise = START, market: Market = openDay({ ruleset: RULESET, ...session })) {
    this.market = market;
    this.feed = new SimFeed(market, session.seed);
    this.broker = new SimBroker(this.market, this.feed.about.instruments, start);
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
  pass(milliseconds: number): void { const due = this.pace.pass(milliseconds); if (due > 0) { this.run(due); this.tell(); } }

  /** Opens the desk to a window. */
  serve(channel: Channel<FromMarket, ToMarket>): void {
    const window: Window = { post: (m) => { channel.post(m); }, watchers: new Map(), clock: '', account: '' };
    channel.listen((m) => {
      switch (m.kind) {
        case 'hello': {
          const clock = this.clock(), account = this.broker.account();
          Object.assign(window, { clock: JSON.stringify(clock), account: JSON.stringify(account) });
          window.post({ kind: 'about', about: this.feed.about, clock, account, squareOff: this.broker.squareOff });
          this.windows.add(window);
          return;
        }
        case 'watch': window.watchers.set(m.watch, new Watcher({ ...m.what, ids: m.what.ids.filter((id) => this.feed.about.instruments.some((i) => i.id === id)) }, this.market.view.tick)); break;
        case 'unwatch': window.watchers.delete(m.watch); return;
        case 'speed': if (m.speed > 0) this.pace.speed = m.speed; this.pace.paused = m.speed <= 0; break;
        case 'step': this.run(m.seconds); break;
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
      case 'candles': return this.feed.candles(q.id, q.interval, q.from, q.to);
    }
  }

  private clock() { return this.feed.clock(this.pace.paused ? 0 : this.pace.speed); }

  /** Sends every window what has changed since it last heard, as one message. */
  private tell(): void {
    const clock = this.clock(), account = this.broker.account(), now = { clock: JSON.stringify(clock), account: JSON.stringify(account) };
    for (const w of this.windows) {
      const frame: Frame = { kind: 'frame', updates: [] };
      if (w.clock !== now.clock) { frame.clock = clock; w.clock = now.clock; }
      if (w.account !== now.account) { frame.account = account; w.account = now.account; }
      for (const [watch, watcher] of w.watchers) { const updates = watcher.updates(this.feed, this.market.view.tick); if (updates.length) frame.updates.push({ watch, updates }); }
      if (frame.clock || frame.account || frame.updates.length) w.post(frame);
    }
  }
}
