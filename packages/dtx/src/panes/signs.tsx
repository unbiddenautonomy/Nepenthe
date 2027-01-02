/** The six vital signs of a name: a line over its chart, a corner of its Peek card and a list on a phone. */
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, untrack, type Accessor, type JSX } from 'solid-js';
import type { Candle, Feed, Print } from '../contract/feed.ts';
import { usualBy } from '../desk/market.ts';
import { PressureGauge, type Pressure } from '../desk/pressure.ts';
import { clockOf, Past, pressed, rankOf, SIGNS, type Sign, type Vitals } from '../desk/vitals.ts';
import { useShell } from '../shell/state.ts';
import { brief, Name, rupees } from '../ui/figures.tsx';
import { createPast } from './past.ts';

const DAY = 86_400, MINUTE = 60;
/** Someone who steps down a list has a third of these milliseconds for each name, so nothing is read until they stop. */
const STOPS = 160;
/** The pressure is read again this often in milliseconds, and no oftener, because it is a reading and not a needle. */
const BEAT = 1000;
/** Names whose past is kept in hand. */
const KEPT = 60;

/** A name's past does not change while the day is on, so it is asked for once. */
const pasts = new WeakMap<Feed, Map<string, Promise<Past>>>();
function pastOf(feed: Feed, id: string): Promise<Past> {
  const { time } = feed.clock(), today = time - time % DAY, key = `${id} ${today}`, all = pasts.get(feed) ?? new Map<string, Promise<Past>>(), { tick } = feed.about.instruments.find((i) => i.id === id)!;
  pasts.set(feed, all);
  const mine = all.get(key) ?? Promise.all([feed.candles(id, '1d', 0, today), feed.candles(id, '1m', 0, today)]).then(([days, minutes]) => new Past(id, days, minutes, today, tick));
  all.delete(key);
  all.set(key, mine);
  if (all.size > KEPT) all.delete(all.keys().next().value!);
  return mine;
}

/** The signs of a name while someone looks at them. They are worked out again at each whole minute. */
export function createSigns(id: Accessor<string>, shown: Accessor<boolean>): Accessor<Vitals | undefined> {
  const at = useShell(), { feed } = at, quote = createMemo(() => at.quoteOf(id())), [past, setPast] = createSignal<Past>(), [pressure, setPressure] = createSignal<Pressure>(), [bars, setBars] = createSignal<readonly Candle[]>([]);
  // A scene has no record to read fifty companies from, and its one chart does not need them.
  const wide = at.scene ? undefined : createPast(), minute = createMemo(() => Math.floor(at.clock().time / MINUTE)), share = () => at.instrument(id()).kind === 'share', closes = feed.about.day.find((s) => s.phase === 'closing' || s.phase === 'after')?.from, ends = closes === undefined ? DAY : closes % DAY;
  createEffect(on([id, shown], ([name, seen]) => {
    setPast(undefined); setPressure(undefined); setBars([]);
    if (!seen || !share()) return;
    let gone = false, stop = () => {}, due: ReturnType<typeof setTimeout> | undefined;
    const begin = setTimeout(() => {
      const gauge = new PressureGauge();
      let book: { bids: Parameters<PressureGauge['hear']>[1]; asks: Parameters<PressureGauge['hear']>[2] } = { bids: [], asks: [] };
      stop = feed.subscribe({ ids: [name], depth: 20, trades: true }, (all) => {
        let trades: Print[] = [];
        for (const u of all) { if (u.kind === 'depth') book = u; else if (u.kind === 'trades') ({ trades } = u); }
        gauge.hear(feed.clock().time, book.bids, book.asks, trades);
        due ??= setTimeout(() => { due = undefined; setPressure(gauge.read()); }, untrack(pressure) ? BEAT : 0);
      });
      void pastOf(feed, name).then((p) => { if (!gone) setPast(p); });
    }, STOPS);
    onCleanup(() => { gone = true; clearTimeout(begin); clearTimeout(due); stop(); });
  }));
  // The minutes of today, once each has ended.
  createEffect(() => {
    minute();
    if (!past()) return;
    const { time } = feed.clock(), { name } = past()!;
    let gone = false;
    void feed.candles(name, '1m', time - time % DAY, Infinity).then((c) => { if (!gone) setBars(c); });
    onCleanup(() => { gone = true; });
  });
  const steady = createMemo(() => { const p = past(), all = bars(); if (!p || p.name !== id() || !all.length) return undefined; const q = untrack(quote()), { time } = feed.clock(); return p.read(all, time, ends, at.instrument(p.name).previousClose, q?.bid && q.ask ? q.ask - q.bid : undefined, { rupees, brief }, (by) => { const b = wide?.().get(p.name); return b && usualBy(b, by); }); });
  return createMemo(() => { const v = steady(); return v && pressed(v, pressure()); });
}

/** Where today stands among the days before: at the left end none had less of it, and at the right end all did. */
const Among = (p: { of: Sign | undefined }): JSX.Element => <i class="among" classList={{ none: p.of?.rank === undefined }} style={{ '--at': `${(p.of?.rank ?? 0) * 100}%` }} aria-hidden="true" />;
const wayOf = (s: Sign | undefined) => (s?.way ? (s.way > 0 ? 'up' : 'down') : '');

/** Six cells, each a word or two. Pressing them says all there is to say. */
export function SignCells(p: { of: Vitals | undefined; /** Those of a name, unless told otherwise. */ names?: readonly string[] }): JSX.Element {
  return <For each={p.names ?? SIGNS}>{(name, i) => { const sign = () => p.of?.signs[i()]; return <span class="sign"><small>{name}</small><b class={wayOf(sign())}>{sign()?.brief ?? '…'}<Show when={sign()?.since}>{(t) => <em> since {t()}</em>}</Show></b><Among of={sign()} /></span>; }}</For>;
}
/** Each sign in full, the numbers behind it, and where it ranks. */
export function SignList(p: { of: Vitals | undefined; names?: readonly string[]; /** What it says first, and what it says when there is nothing to read. */ lead: (v: Vitals) => JSX.Element; none: JSX.Element }): JSX.Element {
  return (
    <Show when={p.of} fallback={<p class="quiet">{p.none}</p>}>{(v) => <>
      <p class="quiet">{p.lead(v())}</p>
      <dl class="signlist"><For each={p.names ?? SIGNS}>{(name, i) => { const sign = () => v().signs[i()]!; return <div><dt>{name}</dt><dd><b class={wayOf(sign())}>{sign().says}</b><Among of={sign()} /><p><span>{rankOf(sign(), v().by)}</span> {sign().why}</p></dd></div>; }}</For></dl>
    </>}</Show>
  );
}
/** The signs of one name in full. */
export const NameSigns = (p: { of: Vitals | undefined; name: string }): JSX.Element => <SignList of={p.of} lead={(v) => <>How <Name of={p.name} /> is behaving, up to {clockOf(v.by)}. Each earlier day is counted to the same minute.</>} none={<><Name of={p.name} /> has no whole minute of trading yet today.</>} />;
