import { DAY_TICKS, HOURS, openDay, Pace, RULESET, tradingDay, type Day, type DaySettings, type Market, type Tick } from '@nepenthe/market-core';
import type { Book, Done, Passbook } from '../contract/broker.ts';
import type { Cares, Clock, Paise, Update, Watch } from '../contract/feed.ts';
import type { Away, SessionState, Standing } from '../contract/play.ts';
import type { Channel, Frame, FromMarket, Question, ToMarket } from '../contract/messages.ts';
import { SimBroker } from './broker.ts';
import { Director, TEMPO } from './director.ts';
import { SimFeed } from './feed.ts';
import { START } from './passbook.ts';
import type { Archive } from './record.ts';
import { briefOf, dayFor, stagedBy } from './scene.ts';
import { SCENES, taken } from './scenes.ts';
import { Session } from './stage.ts';
import { timeOf } from './time.ts';
import { Truth, type Part } from './xray.ts';

/** A market to open: an ordinary day, or one of the days a scene is dealt from. */
export type Opening = Pick<DaySettings, 'seed' | 'date' | 'wire' | 'closes'> | { scene: string; take: number };
/** What a day of free play goes on from: the days before it as they were traded, and the last session of its account. */
export interface Before { archive?: Archive; from?: Day }
/** Something the visitor asked for that may change the account, and the tick on which they did. With the opening, all a replay needs. */
export interface Asked { tick: Tick; question: Question }
export { START };

const READS = new Set<Question['kind']>(['before', 'candles', 'crowd', 'margin', 'note', 'papers', 'passbook', 'prints', 'traded', 'questions', 'xray', 'traced']);
/** What only a session that is over may be asked. */
const HIDDEN = new Set<Question['kind']>(['questions', 'xray', 'traced']);
const SHUT: Record<Exclude<SessionState, 'on'>, string> = { setting: 'The scene has not begun yet.', ready: 'The scene begins when you press Start.', over: 'The session has ended, and its account is closed.' };
/** Market seconds that pass between two looks of the director's, and those of a skip that are run at a time. */
const LOOKS = 5, STRIDE = 60;
/** Market seconds played at a time on the way to a scene's beginning. */
const SETTING = 120;
/** Above this many times real speed nobody can read each change, so the windows hear of them together, once in so many real milliseconds. Ten times a second still looks like a market that moves, and leaves the computer its breath. */
const READABLE = 10, TOGETHER = 100;
/** Market seconds of the day without the visitor that are run at a time, once the session is over. */
const MEASURING = 60;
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

interface Window { post(message: FromMarket): void; watchers: Map<number, Watcher>; clock: string; account: string; standing: string; world: string; /** Lines of the wire it has been told. */ told: number; cares?: Cares }

/** One running market, with its feed and its broker, and every window that looks at it. */
export class SimDesk {
  readonly market: Market;
  readonly feed: SimFeed;
  readonly broker: SimBroker;
  readonly director: Director;
  readonly session: Session;
  /** Everything the visitor asked for since the session began. */
  readonly asked: Asked[] = [];
  private readonly morning: Book;
  private readonly from: Day | undefined;
  private readonly pace = new Pace(1);
  private directed = false;
  /** The speed the visitor holds. */
  private held = 1;
  private skipping = false;
  /** Real milliseconds since the windows last heard. */
  private unsaid = 0;
  /** Known only here, and told only once the session is over. */
  readonly #truth: Truth;
  #part: Part | undefined;
  private measured = 0;
  /** Who waits for an X-ray that is still being measured. */
  private waiting: (() => void)[] = [];
  private readonly windows = new Set<Window>();

  /** The account begins with so much money, or goes on from a book. `market` is the opening's own, unless a test brings a smaller one. */
  constructor(opening: Opening, start: Paise | Book = START, market?: Market, { archive, from }: Before = {}) {
    const staged = 'scene' in opening ? taken(opening.scene, opening.take) : undefined, day = staged ? dayFor(staged.take) : opening as Exclude<Opening, { scene: string }>;
    this.market = market ?? openDay({ ruleset: RULESET, ...day });
    this.from = from;
    this.morning = typeof start === 'number' ? { cash: start, holds: [] } : start;
    this.feed = new SimFeed(this.market, day.seed, staged && stagedBy(staged.take), archive);
    this.broker = new SimBroker(this.market, this.feed.about.instruments, start);
    this.session = new Session(this.broker, this.broker.start, staged?.scene, staged?.take);
    this.director = new Director(this.market, this.feed, this.broker);
    this.#truth = new Truth(this.market, this.feed, this.broker);
  }

  /** Runs the market on, and stops at every tick on which the broker has something to do. How a stretch is divided changes nothing. */
  run(ticks: number): void {
    const { market: { view }, broker, session } = this;
    for (const end = Math.min(DAY_TICKS, view.tick + ticks); view.tick < Math.min(end, session.stops(view.tick));) {
      broker.act();
      this.market.step(Math.min(end, broker.acts(), session.stops(view.tick), session.looks(view.tick), this.#truth.looks(view.tick)) - view.tick);
      broker.follow();
      session.look(view.tick);
      this.#truth.look(view.tick);
    }
  }

  /** Passes some real time, and tells every window what came of it. Most calls are too soon for a whole tick, and nothing changes between ticks. */
  pass(milliseconds: number): void {
    if (this.session.state === 'over') { this.measure(MEASURING); return; }
    const { session } = this, due = session.state === 'setting' ? SETTING : this.skipping ? STRIDE : this.pace.pass(milliseconds), { view } = this.market;
    let news = false;
    this.unsaid += milliseconds;
    if (due <= 0 || view.tick >= Math.min(DAY_TICKS, session.stops(view.tick))) { this.skipping = false; return; }
    const { state } = session;
    for (const end = view.tick + due; view.tick < Math.min(end, DAY_TICKS) && session.state === state;) {
      this.run(Math.min(LOOKS, end - view.tick));
      // What is left of a stretch belongs to the pace before, and is let go when something begins.
      if (this.director.look()) { news = true; if (this.directed || this.skipping) { this.skipping = false; break; } }
    }
    this.drive();
    if (news || session.state !== state || this.unsaid >= TOGETHER || view.tick >= DAY_TICKS || (!this.skipping && this.pace.speed <= READABLE)) this.tell();
  }

  /** Works on the X-ray once the session is over, and tells how far it has come. */
  private measure(ticks: number): void {
    if (this.measured === 1) return;
    this.measured = this.#truth.measure(ticks);
    this.tell();
    if (this.measured === 1) for (const answer of this.waiting.splice(0)) answer();
  }

  /** The part of the day that the session was: a scene, or the trading day as far as it went. It is settled once, so that the answers belong to the questions whatever is picked between them. */
  private part(): Part {
    if (this.#part) return this.#part;
    const { scene, take, from } = this.session, { tick } = this.market.view, shares = this.market.view.instruments.map((i) => i.id), front = this.cares().names.find((id) => shares.includes(id)) ?? shares[0]!;
    return this.#part = { from: scene ? from : Math.min(HOURS.opens, tick), to: tick, names: take?.names ?? [front], only: scene !== undefined };
  }

  /** Gives the clock the pace the director wants, no faster than any window can follow. */
  private drive(): void {
    const { session, market: { view } } = this;
    // A scene has a pace of its own, and the director only slows it further, for what is happening to the visitor.
    const tempo = this.director.tempo(), slowed = tempo === 'moment' || tempo === 'hold';
    if (session.scene) this.pace.speed = Math.min(session.speed(view.tick), this.directed ? (slowed ? TEMPO[tempo] : Infinity) : this.held);
    else if (this.directed) this.pace.speed = TEMPO[tempo];
    this.pace.speed = Math.min(this.pace.speed, ...[...this.windows].map((w) => w.cares?.most ?? Infinity));
  }

  /** Opens the desk to a window. */
  serve(channel: Channel<FromMarket, ToMarket>): void {
    const window: Window = { post: (m) => { channel.post(m); }, watchers: new Map(), clock: '', account: '', standing: '', world: '', told: 0 };
    channel.listen((m) => {
      switch (m.kind) {
        case 'hello': {
          const clock = this.clock(), account = this.broker.account(), news = this.feed.news(0), world = this.feed.world();
          const standing = this.standing(), scene = this.session.now(timeOf(this.market.view.date)), away = this.away(), next = scene ? undefined : tradingDay(clock.date, 1);
          Object.assign(window, { clock: JSON.stringify(clock), account: JSON.stringify(account), standing: JSON.stringify(standing), world: JSON.stringify(world), told: news.length });
          window.post({ kind: 'about', about: this.feed.about, clock, account, news, world, squareOff: this.broker.squareOff, play: { scenes: SCENES.map(briefOf), ...(scene ? { scene } : {}), ...(away ? { away } : {}), ...(next ? { next } : {}), standing } });
          this.windows.add(window);
          return;
        }
        case 'watch': window.watchers.set(m.watch, new Watcher({ ...m.what, ids: m.what.ids.filter((id) => this.feed.about.instruments.some((i) => i.id === id)) }, this.market.view.tick)); break;
        case 'unwatch': window.watchers.delete(m.watch); return;
        case 'speed': this.skipping = false; if (m.speed > 0) { this.pace.speed = this.held = m.speed; this.directed = false; } this.pace.paused = m.speed <= 0; this.drive(); break;
        case 'direct': this.directed = true; this.pace.paused = false; this.drive(); break;
        case 'step': this.run(m.seconds); this.director.look(); this.drive(); break;
        // A scene is short, and what matters in it is in every minute of it.
        case 'skip': if (!this.session.scene) { this.director.goOn(); this.skipping = true; } break;
        case 'begin': this.session.begin(); break;
        case 'end': this.session.end('left'); break;
        case 'care': window.cares = m.cares; this.director.care(this.cares()); this.drive(); break;
        case 'ask': {
          // It answers when it knows, and not before.
          if (m.question.kind === 'xray' && this.session.state === 'over' && this.measured < 1) { this.waiting.push(() => { window.post({ kind: 'answer', ask: m.ask, value: this.answer(m.question) }); }); return; }
          const coming = m.question.kind === 'candles' ? this.feed.fetch(m.question.id, m.question.interval, m.question.from) : m.question.kind === 'before' ? this.feed.standing() : undefined, { question } = m;
          if (coming) { void coming.then(() => { window.post(this.reply(m.ask, question)); }); return; }
          const reply = this.reply(m.ask, m.question);
          // The account goes out first, so an order is on the blotter when its answer comes. A question that only reads changes nothing.
          if (!READS.has(m.question.kind)) this.tell();
          window.post(reply);
          return;
        }
      }
      this.tell();
    });
  }

  private reply(ask: number, question: Question): FromMarket { try { return { kind: 'answer', ask, value: this.answer(question) }; } catch (e) { return { kind: 'fault', ask, says: e instanceof Error ? e.message : String(e) }; } }

  /** What is kept of the account between visits. Once the day is over, what follows is another one. */
  private passbook(): Passbook { const { date, tick } = this.market.view; return { date, done: this.session.state === 'over' || tick >= DAY_TICKS, morning: this.morning, now: this.broker.book() }; }
  /** What has passed since the session this account goes on from. */
  private away(): Away | undefined {
    if (this.from === undefined) return undefined;
    const { date } = this.market.view, from = this.from, index = this.feed.about.instruments.find((i) => i.kind === 'index')?.id;
    let ago = 1;
    for (let day = tradingDay(date, -1); day > from; day = tradingDay(day, -1)) ago++;
    return { from, missed: ago - 1, ...(index ? { index: { instrument: index, was: this.feed.closed(index, ago) } } : {}), holds: this.morning.holds.map(({ instrument, qty }) => ({ instrument, qty, was: this.feed.closed(instrument, ago) })) };
  }

  /** Does what the visitor asks, or answers them. What may change the account is written down, and only a session that is on takes it. */
  answer(q: Question): unknown {
    if (!READS.has(q.kind)) {
      const { state } = this.session;
      if (state !== 'on') return { ok: false, refusal: { rule: 'scene', says: SHUT[state] } } satisfies Done;
      this.asked.push({ tick: this.market.view.tick, question: q });
    }
    if (HIDDEN.has(q.kind) && this.session.state !== 'over') throw new Error('The X-ray opens when the session has ended.');
    switch (q.kind) {
      case 'place': return this.broker.place(q.order);
      case 'change': return this.broker.change(q.id, q.change);
      case 'cancel': return this.broker.cancel(q.id);
      case 'margin': return this.broker.margin(q.orders);
      case 'protect': return this.broker.protect(q.instrument, q.product, q.exits);
      case 'convert': return this.broker.convert(q.instrument, q.from, q.qty);
      case 'note': return this.broker.note();
      case 'passbook': return this.passbook();
      case 'crowd': return this.feed.crowd();
      case 'before': return this.feed.before();
      case 'papers': return this.feed.papers(q.sessions);
      case 'traded': return this.feed.traded(q.id);
      case 'prints': return this.feed.between(q.id, q.from, q.to);
      case 'candles': return this.feed.candles(q.id, q.interval, q.from, q.to);
      case 'questions': return this.#truth.questions(this.part());
      case 'xray': return this.#truth.report(this.part());
      case 'traced': return this.#truth.traced(q.id, this.part());
    }
  }

  private standing(): Standing { const { session, measured } = this; return { ...session.standing(), ...(session.state === 'over' ? { measured: Math.floor(measured * 100) / 100 } : {}) }; }
  private clock(): Clock {
    const { cause } = this.director, { state } = this.session;
    return { ...this.feed.clock(this.skipping || state === 'setting' ? SKIPPING : this.pace.paused || state !== 'on' ? 0 : this.pace.speed), ...(this.directed ? { tempo: this.skipping ? 'quiet' : this.director.tempo() } : {}), ...(cause ? { cause } : {}) };
  }

  /** What every window cares about, taken together. The name in front in the first of them comes first. */
  private cares(): Cares {
    const all = [...this.windows].flatMap((w) => w.cares ?? []), writing = all.find((c) => c.writing !== undefined)?.writing, known = (id: string) => this.feed.about.instruments.some((i) => i.id === id);
    return { names: [...new Set(all.flatMap((c) => c.names))].filter(known), levels: all.flatMap((c) => c.levels).filter((l) => known(l.id)), ...(writing !== undefined && known(writing) ? { writing } : {}) };
  }

  /** Sends every window what has changed since it last heard, as one message. */
  private tell(): void {
    this.unsaid = 0;
    const clock = this.clock(), account = this.broker.account(), printed = this.market.view.headlines(0).length, standing = this.standing(), world = this.feed.world(), now = { clock: JSON.stringify(clock), account: JSON.stringify(account), standing: JSON.stringify(standing), world: JSON.stringify(world) };
    for (const w of this.windows) {
      const frame: Frame = { kind: 'frame', updates: [] };
      if (w.clock !== now.clock) { frame.clock = clock; w.clock = now.clock; }
      if (w.account !== now.account) { frame.account = account; w.account = now.account; }
      if (w.world !== now.world) { frame.world = world; w.world = now.world; }
      if (w.standing !== now.standing) { frame.standing = standing; w.standing = now.standing; }
      if (w.told < printed) { frame.news = this.feed.news(0).slice(w.told); w.told = printed; }
      for (const [watch, watcher] of w.watchers) { const updates = watcher.updates(this.feed, this.market.view.tick); if (updates.length) frame.updates.push({ watch, updates }); }
      if (frame.clock || frame.account || frame.news || frame.world || frame.standing || frame.updates.length) w.post(frame);
    }
  }
}

/** Plays a scene, or a day, from its opening and what was asked of it, up to the end of the session or to a tick. It comes out as it did the first time, in any engine. */
export function replay(opening: Opening, asked: readonly Asked[], until: Tick = DAY_TICKS, market?: Market): SimDesk {
  const desk = new SimDesk(opening, START, market), { session, market: { view } } = desk, runTo = (tick: Tick) => { while (view.tick < tick) { const from = view.tick; desk.run(tick - from); if (view.tick === from) return; } };
  if (session.state === 'setting') runTo(until);
  session.begin();
  for (const { tick, question } of asked) { runTo(tick); desk.answer(question); }
  runTo(until);
  return desk;
}
