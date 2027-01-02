/** The alerts at work. They listen for as long as the desk is open, whatever it is showing. */
import { batch, createEffect, createMemo, createSignal, mapArray, on, onCleanup, untrack, type Accessor } from 'solid-js';
import type { Clock, Feed, Headline, Instrument } from '../contract/feed.ts';
import { Bell, type Alert, type Awaits, type Ring } from '../desk/alerts.ts';
import { foundBy, scanAt, scanOn, type Scan, type Write } from '../desk/screen.ts';
import type { Readings, Wants } from './readings.ts';

/** Rings that are kept for the day, how many call for attention at once, and the real milliseconds that each of them does. */
const KEPT = 200, CALLS = 3, STANDS = 12_000;
interface Desk {
  feed: Feed; instruments: readonly Instrument[]; clock: Accessor<Clock>; news: Accessor<readonly Headline[]>; readings: Readings; words: Write;
  alerts: Accessor<readonly Alert[]>; scans: Accessor<readonly Scan[]>;
  /** What has rung already, when the visitor comes back to this market. */
  rung: readonly Ring[];
  /** Hears of everything that rings. */
  rang(now: readonly Ring[], all: readonly Ring[]): void;
}

export function createAlerts({ feed, instruments, clock, news, readings, words, alerts, scans, rung, rang }: Desk) {
  const about = new Map(instruments.map((i) => [i.id, i])), shares = instruments.filter((i) => i.kind === 'share').map((i) => i.id), bell = new Bell();
  const [rings, setRings] = createSignal(rung), [calls, setCalls] = createSignal<readonly Ring[]>([]), timers = new Set<ReturnType<typeof setTimeout>>(), hush = (r: Ring) => setCalls((all) => all.filter((x) => x !== r));
  const awake = createMemo(() => alerts().filter(({ rests, on }) => !rests && (on.of === 'scan' || on.id === undefined || about.has(on.id))));
  const hear = (now: readonly Ring[]): void => {
    if (!now.length) return;
    batch(() => { setRings((all) => [...all, ...now].slice(-KEPT)); setCalls((all) => [...all, ...now].slice(-CALLS)); rang(now, untrack(rings)); });
    const timer = setTimeout(() => { timers.delete(timer); now.forEach(hush); }, STANDS);
    timers.add(timer);
  };
  onCleanup(() => { for (const t of timers) clearTimeout(t); });

  createEffect(() => { const all = awake(); untrack(() => { bell.set(all, feed.clock().time, news().at(-1)?.id ?? -1); }); });
  // Every trade of the names that wait for a price is heard, so that no touch of it is missed.
  const names = createMemo(() => [...new Set(awake().flatMap(({ on }) => (on.of === 'price' ? [on.id] : [])))], [], { equals: (a, b) => a.join() === b.join() });
  createEffect(() => {
    const ids = names();
    if (!ids.length) return;
    onCleanup(feed.subscribe({ ids, quote: true, trades: true }, (updates) => {
      for (const u of updates) if (u.kind === 'quote') { if (about.get(u.id)!.kind === 'index') hear(bell.trades(u.id, [{ time: feed.clock().time, px: u.quote.last }], words)); bell.stands(u.id, u.quote.last); }
      for (const u of updates) if (u.kind === 'trades') hear(bell.trades(u.id, u.trades, words));
    }));
  });
  createEffect(() => { const lines = news(); untrack(() => { hear(bell.news(lines)); }); });

  const scanOf = (kept: string): Scan | undefined => scanOn(scanAt(kept), scans()), wants = (on: Awaits): Wants | undefined => (on.of === 'reading' ? { conditions: [on.when], ids: [on.id] } : on.of === 'scan' ? { conditions: scanOf(on.scan)?.all ?? [], ids: shares } : undefined);
  const each = mapArray(createMemo(() => awake().filter(({ on }) => on.of === 'reading' || on.of === 'scan')), (a) => { readings.follow(() => wants(a.on)); });
  createEffect(() => { each(); });
  createEffect(on(readings.beat, () => { if (each().length) hear(bell.look(clock().time, readings.valueOf, (on) => !readings.coming(wants(on)!), (kept) => { const s = scanOf(kept); return s ? foundBy(s, shares, readings.valueOf).ids : []; }, words)); }, { defer: true }));
  return { rings, /** Those that call for attention just now. */ calls, hush, awake };
}
