/** Readings of every name at once, for the scans and the alerts. Facts come from quotes, and studies from bars that are followed for as long as somebody asks for them. */
import { createEffect, createMemo, createSignal, on, onCleanup, untrack, type Accessor } from 'solid-js';
import type { Bar } from '../chart/bars.ts';
import type { Before, Candle, Clock, Feed, Instrument, Quote } from '../contract/feed.ts';
import { linesOn, standOf } from '../desk/market.ts';
import { everyOf, factOf, isStudy, SECONDS, type Condition, type Every, type Of, type StudyReading, type Value } from '../desk/screen.ts';
import { Running } from '../study/study.ts';
import { studyOf } from '../study/studies.ts';

const DAY = 86_400;
/** What each name did before today stays the same all day, so each feed is asked once. */
const pasts = new WeakMap<Feed, { today: number; all: Promise<ReadonlyMap<string, Before>> }>();
export function pastOf(feed: Feed): Promise<ReadonlyMap<string, Before>> {
  const { time } = feed.clock(), today = time - time % DAY, had = pasts.get(feed);
  if (had?.today === today) return had.all;
  const all = feed.before().then((every) => new Map(every.map((b) => [b.id, b])));
  pasts.set(feed, { today, all });
  return all;
}

/** Days before today that a study is given to settle in, by its bars. Minutes are heavy to fetch for fifty names, so a study on them has less behind it than on a chart. */
const BEHIND: Record<Every, number> = { '1m': 4, '5m': 7, '15m': 14, '1h': 42, '1d': Infinity };
/** Real milliseconds between two readings. Nobody can follow fifty names faster. */
const BEAT = 500;
const inRupees = (c: Candle): Bar => ({ time: c.time, open: c.open / 100, high: c.high / 100, low: c.low / 100, close: c.close / 100, volume: c.volume, bought: c.bought, sold: c.sold });
const inputsOf = ({ study, with: given }: StudyReading): string => `${study} ${given?.join() ?? ''}`;

/** The bars of one name, and the studies that run on them. */
class Bars {
  readonly every: Every;
  /** Nothing until the past has come, and what was heard meanwhile waits. */
  private all: Bar[] | undefined;
  private heard: Bar[] = [];
  private readonly runs = new Map<string, Running>();
  constructor(every: Every) { this.every = every; }
  get here(): boolean { return this.all !== undefined; }
  set(past: readonly Candle[]): void { this.all = past.map(inRupees); this.runs.clear(); for (const b of this.heard) this.hear(b); this.heard = []; }
  hear(bar: Bar): void {
    if (!this.all) { this.heard.push(bar); return; }
    const last = this.all.at(-1);
    if (last && bar.time < last.time) return;
    if (last?.time === bar.time) this.all[this.all.length - 1] = bar; else this.all.push(bar);
    for (const r of this.runs.values()) r.hear(bar);
  }
  /** The last bar that may be read. One inside a day counts once it has ended, so that a reading is the same at any speed, and a day counts as it stands. */
  private end({ time, phase }: Clock): number { const last = this.all!.at(-1); return this.all!.length - (last && this.every !== '1d' && phase !== 'after' && time < last.time + SECONDS[this.every] ? 2 : 1); }
  close(back: number, now: Clock): number | undefined { return this.all?.[this.end(now) - back]?.close; }
  read(r: StudyReading, back: number, now: Clock): number | undefined {
    if (!this.all) return undefined;
    const key = inputsOf(r), study = studyOf(r.study)!;
    let run = this.runs.get(key);
    if (!run) { run = new Running(study, r.with); run.set(this.all); this.runs.set(key, run); }
    return run.lines[r.line]?.[this.end(now) - back - (study.lines[r.line]!.shift ?? 0)];
  }
}

/** What somebody wants read, and of which names. */
export interface Wants { conditions: readonly Condition[]; ids: readonly string[] }
interface Desk { feed: Feed; instruments: readonly Instrument[]; clock: Accessor<Clock>; quoteOf(id: string): Accessor<Quote | undefined> }

export function createReadings({ feed, instruments, clock, quoteOf }: Desk) {
  const about = new Map(instruments.map((i) => [i.id, i])), main = instruments.find((i) => i.members), none: ReadonlyMap<string, Before> = new Map();
  const [beat, setBeat] = createSignal(0), [past, setPast] = createSignal(none);
  const held = new Map<string, { bars: Bars; users: number; group: { ids: Set<string>; stop: () => void } }>(), quotes = new Map<string, { at: Accessor<Quote | undefined>; users: number }>(), ofs = new Map<string, Of>();
  let followers = 0, due: ReturnType<typeof setTimeout> | undefined, asked = false, gone = false, lines: Map<string, number> | undefined;
  const tick = () => { clearTimeout(due); due = undefined; ofs.clear(); lines = undefined; setBeat((n) => n + 1); }, soon = () => { if (!gone) due ??= setTimeout(tick, BEAT); };
  createEffect(on(clock, () => { if (followers) soon(); }, { defer: true }));
  onCleanup(() => { gone = true; clearTimeout(due); for (const { group } of held.values()) group.stop(); });

  /** Brings bars for names that have none yet. Those that are asked for together are heard together. */
  function bring(every: Every, ids: readonly string[]): void {
    const missing = ids.filter((id) => !held.has(`${every} ${id}`));
    for (const id of ids) { const h = held.get(`${every} ${id}`); if (h) h.users++; }
    if (!missing.length) return;
    const { time } = feed.clock(), today = time - time % DAY, mine = new Map(missing.map((id) => [id, new Bars(every)]));
    // A day’s own bar is what the quote says of it, so only bars inside the day are listened to.
    const group = { ids: new Set(missing), stop: every === '1d' ? () => {} : feed.subscribe({ ids: missing, bars: every }, (updates) => { for (const u of updates) if (u.kind === 'bar') mine.get(u.id)?.hear(inRupees(u.bar)); }) };
    for (const [id, bars] of mine) { held.set(`${every} ${id}`, { bars, users: 1, group }); void feed.candles(id, every, every === '1d' ? 0 : today - BEHIND[every] * DAY, every === '1d' ? today : Infinity).then((all) => { bars.set(all); if (held.get(`${every} ${id}`)?.bars === bars) soon(); }); }
  }
  function leave(every: Every, ids: readonly string[]): void {
    for (const id of ids) { const key = `${every} ${id}`, h = held.get(key); if (!h || --h.users > 0) continue; held.delete(key); h.group.ids.delete(id); if (!h.group.ids.size) h.group.stop(); }
  }

  // Whoever reads is told by the beat, and not by every quote.
  const quote = (id: string): Quote | undefined => untrack(() => quotes.get(id)?.at());
  function ofName(id: string): Of {
    const known = ofs.get(id);
    if (known) return known;
    const i = about.get(id)!, { time, date } = feed.clock(), q = quote(id), before = untrack(past).get(id), now = main && quote(main.id)?.last;
    lines ??= linesOn(feed.news());
    const of: Of = { stand: standOf(i, q, before, time, lines.get(id) ?? 0), quote: q, previousClose: i.previousClose, before, date, ...(now && main ? { market: (now / main.previousClose - 1) * 100 } : {}) };
    ofs.set(id, of);
    return of;
  }
  /** Today as one bar, once it has traded. */
  const today = (id: string): Bar | undefined => { const q = quote(id), { time } = feed.clock(); return q?.open ? { time: time - time % DAY, open: q.open / 100, high: q.high / 100, low: q.low / 100, close: q.last / 100, volume: q.volume } : undefined; };
  const barsOf = (every: Every, id: string): Bars | undefined => { const h = held.get(`${every} ${id}`)?.bars; if (h?.here && every === '1d') { const t = today(id); if (t) h.hear(t); } return h; };
  const valueOf = (id: string): Value => (r, back, every) => {
    if (isStudy(r)) { const v = barsOf(r.every, id)?.read(r, back, feed.clock()); return v === v ? v : undefined; }
    // The price has no past of its own, and the bars of what it is held against lend it theirs.
    if (r.fact === 'price' && every && (back || every !== '1d')) return barsOf(every, id)?.close(back, feed.clock());
    return back ? undefined : factOf(r.fact).of(ofName(id));
  };
  const everys = (conditions: readonly Condition[]): Every[] => [...new Set(conditions.flatMap((c) => [c.left, c.right, ...(everyOf(c) ? [{ study: '', line: 0, every: everyOf(c)! }] : [])]).flatMap((r) => (isStudy(r) ? [r.every] : [])))];

  return {
    /** How often the readings have been taken. Whoever reads `valueOf` reads this first. */
    beat, valueOf,
    /** Keeps what is wanted coming for as long as the one who asks is there. */
    follow(wants: Accessor<Wants | undefined>): void {
      const need = createMemo(() => { const w = wants(); return w && { ids: [...w.ids].filter((id) => about.has(id)), every: everys(w.conditions) }; }, undefined, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
      createEffect(() => {
        const n = need();
        if (!n || !n.ids.length) return;
        if (!asked) { asked = true; void pastOf(feed).then((all) => { if (gone) return; setPast(all); tick(); }); }
        followers++;
        const names = [...new Set([...n.ids, ...(main ? [main.id] : [])])];
        // Each of them asks for the quotes, so that one who leaves takes nobody else's away.
        for (const id of names) { const at = quoteOf(id), q = quotes.get(id); if (q) { q.at = at; q.users++; } else quotes.set(id, { at, users: 1 }); }
        for (const e of n.every) bring(e, n.ids);
        untrack(tick);
        onCleanup(() => {
          followers--;
          for (const e of n.every) leave(e, n.ids);
          for (const id of names) { const q = quotes.get(id)!; if (--q.users === 0) quotes.delete(id); }
        });
      });
    },
    /** How many of some names still wait for their past. */
    coming({ conditions, ids }: Wants): number { beat(); if (past() === none) return ids.length; const every = everys(conditions); return ids.filter((id) => every.some((e) => !held.get(`${e} ${id}`)?.bars.here)).length; },
  };
}
export type Readings = ReturnType<typeof createReadings>;
