/** The whole market as one crowd: its six signs, how many rise through the day, and which companies move an index. */
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, type Accessor, type JSX } from 'solid-js';
import type { Crowd, Feed, Instrument, Paise } from '../contract/feed.ts';
import { MARKET_SIGNS, mostOf, pullsOn, readMarket, type Gauge, type Pull } from '../desk/crowd.ts';
import { timeText, type Rows } from '../desk/table.ts';
import type { Vitals } from '../desk/vitals.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Change, Name, Price, rupees, signed } from '../ui/figures.tsx';
import { Panel } from '../ui/menu.tsx';
import { named } from '../ui/mark.ts';
import { Spark } from '../ui/spark.tsx';
import { SignCells, SignList } from './signs.tsx';

const DAY = 86_400, MINUTE = 60;
/** The crowd is asked for this often at most, in milliseconds, however fast the market runs. */
const BEAT = 1000;

/** The crowd up to the last whole minute, while someone looks at it. */
function createCrowd(shown: Accessor<boolean>): Accessor<Crowd | undefined> {
  const { feed, clock } = useShell(), minute = createMemo(() => Math.floor(clock().time / MINUTE)), [crowd, setCrowd] = createSignal<Crowd>();
  let due: ReturnType<typeof setTimeout> | undefined, asked = -Infinity, gone = false;
  const ask = () => { due = undefined; asked = performance.now(); void feed.crowd().then((c) => { if (!gone) setCrowd(c); }); };
  createEffect(on([minute, shown], ([, seen]) => { if (seen) due ??= setTimeout(ask, Math.max(0, asked + BEAT - performance.now())); }));
  onCleanup(() => { gone = true; clearTimeout(due); });
  return crowd;
}

/** The index that stands for the market, and the gauge of its moves. A market of a few companies has neither. */
const mainOf = (at: Shell): Instrument | undefined => at.about.instruments.find((i) => i.members), gaugeIn = (at: Shell): Instrument | undefined => at.about.instruments.find((i) => i.gauge);
/** Where the gauge and the index closed before today does not change while the day is on, so it is asked for once. */
const years = new WeakMap<Feed, { today: number; closes: Promise<Pick<Gauge, 'closes' | 'indexCloses'>> }>();
function yearOf(feed: Feed, gauge: string, index: string): Promise<Pick<Gauge, 'closes' | 'indexCloses'>> {
  const { time } = feed.clock(), today = time - time % DAY, had = years.get(feed), closes = (id: string) => feed.candles(id, '1d', 0, today).then((all) => all.map((c) => c.close));
  if (had?.today === today) return had.closes;
  const now = Promise.all([closes(gauge), closes(index)]).then(([a, b]) => ({ closes: a, indexCloses: b }));
  years.set(feed, { today, closes: now });
  return now;
}
/** The market's six signs, in the same form as a name's own. */
export function createMarket(shown: Accessor<boolean>): { crowd: Accessor<Crowd | undefined>; signs: Accessor<Vitals | undefined> } {
  const at = useShell(), crowd = createCrowd(shown), gauge = gaugeIn(at), index = mainOf(at), [year, setYear] = createSignal<Pick<Gauge, 'closes' | 'indexCloses'>>();
  let gone = false;
  onCleanup(() => { gone = true; });
  if (!gauge || !index) return { crowd, signs: createMemo(() => { const c = crowd(); return c && readMarket(c, undefined); }) };
  const quote = at.quoteOf(gauge.id);
  createEffect(() => { if (shown() && !year()) void yearOf(at.feed, gauge.id, index.id).then((y) => { if (!gone) setYear(y); }); });
  return { crowd, signs: createMemo(() => { const c = crowd(), y = year(); return c && readMarket(c, y && { ...y, name: named(gauge.id), index: named(index.id), now: quote()?.last ?? gauge.previousClose }); }) };
}

const LEAD = (v: Vitals) => <>How the whole market is behaving, up to {timeText(v.by, 'clock').slice(0, 5)}. Each earlier day is read at the same minute.</>;
/** All six in full. */
export const MarketList = (p: { of: Vitals | undefined }): JSX.Element => <SignList of={p.of} names={MARKET_SIGNS} lead={LEAD} none="The market has no whole minute of trading yet today." />;
const spoken = (v: Vitals | undefined): string => v?.signs.map((s) => `${s.name}: ${s.says}`).join('. ') ?? 'Not read yet';
/** Six cells that open into the whole of it. */
export function MarketSigns(p: { of: Vitals | undefined; open?: () => void }): JSX.Element {
  const [all, setAll] = createSignal(false);
  let from!: HTMLButtonElement;
  return <>
    <button ref={from} class="signs market-signs" aria-label={`The market’s signs. ${spoken(p.of)}`} aria-haspopup="dialog" aria-expanded={all()} onClick={() => { if (p.open) p.open(); else setAll(!all()); }}><SignCells of={p.of} names={MARKET_SIGNS} /></button>
    <Show when={all()}><Panel from={from} label="The market’s signs" class="vital" close={() => setAll(false)}><div class="read" tabindex="-1" autofocus><MarketList of={p.of} /></div></Panel></Show>
  </>;
}

/** Room for the hours below and the counts beside, in pixels. */
const FOOT = 18, SIDE = 30, TOP = 10;
/** Two counts of the same companies on one scale: how many are up on the day, and how many stand above the average price paid for them. */
export function Risers(p: { of: Crowd }): JSX.Element {
  const at = useShell(), [size, setSize] = createSignal({ w: 0, h: 0 }), [spot, setSpot] = createSignal<number>();
  let box!: HTMLDivElement;
  onMount(() => { const see = new ResizeObserver(([e]) => { setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }); }); see.observe(box); onCleanup(() => see.disconnect()); });
  const stage = (phase: string) => at.about.day.find((s) => s.phase === phase)?.from, opens = stage('trading') ?? p.of.times[0]!, closes = stage('closing') ?? stage('after') ?? opens + DAY / 4, half = () => p.of.many / 2;
  const wide = () => Math.max(1, size().w - SIDE), tall = () => Math.max(1, size().h - TOP - FOOT), x = (t: number) => (t - opens) / (closes - opens) * wide(), y = (n: number) => TOP + (1 - n / p.of.many) * tall(), ended = (i: number) => p.of.times[i]! + MINUTE;
  const line = (of: 'up' | 'above') => p.of.minutes.map((m, i) => `${i ? 'L' : 'M'}${x(ended(i)).toFixed(1)} ${y(m[of]).toFixed(1)}`).join('');
  /** The ground between the line and the middle, which is cut in two there. */
  const ground = () => { const all = p.of.minutes; return all.length ? `M${x(ended(0)).toFixed(1)} ${y(half())}${line('up').replace(/^M/, 'L')}L${x(ended(all.length - 1)).toFixed(1)} ${y(half())}Z` : ''; };
  const hours = () => Array.from({ length: 6 }, (_, i) => Math.ceil(opens / 3600) * 3600 + i * 3600).filter((t) => t < closes && (wide() > 300 || (t / 3600) % 2 === 0)), now = () => spot() ?? p.of.minutes.length - 1, seen = () => p.of.minutes[now()];
  const look = (e: PointerEvent) => { const r = box.getBoundingClientRect(), i = Math.round((opens + (e.clientX - r.left) / wide() * (closes - opens) - p.of.times[0]!) / MINUTE) - 1; setSpot(Math.max(0, Math.min(p.of.minutes.length - 1, i))); };
  const key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); setSpot(Math.max(0, Math.min(p.of.minutes.length - 1, now() + by))); };
  const says = () => { const m = seen(); return m ? `${timeText(ended(now()), 'clock').slice(0, 5)}. ${m.up} up, ${m.down} down, ${m.above} above their average price` : ''; }, cut = `risers-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <figure class="risers">
      <figcaption><span><i class="of-up" />Up on the day <b class="num">{seen()?.up}</b></span><span><i class="of-above" />Above their average price <b class="num">{seen()?.above}</b></span></figcaption>
      <div ref={box} class="rise" role="slider" tabindex="0" aria-label={`Companies of ${p.of.many} that rise through the day`} aria-valuemin={0} aria-valuemax={p.of.minutes.length - 1} aria-valuenow={now()} aria-valuetext={says()} onPointerDown={look} onPointerMove={look} onPointerLeave={() => setSpot(undefined)} onBlur={() => setSpot(undefined)} onKeyDown={key}>
        <Show when={size().w}>
          <svg width={size().w} height={size().h} aria-hidden="true">
            <clipPath id={`${cut}-over`}><rect x="0" y="0" width={wide()} height={y(half())} /></clipPath><clipPath id={`${cut}-under`}><rect x="0" y={y(half())} width={wide()} height={tall()} /></clipPath>
            <path class="over" d={ground()} clip-path={`url(#${cut}-over)`} /><path class="under" d={ground()} clip-path={`url(#${cut}-under)`} />
            <For each={[p.of.many, half(), 0]}>{(n) => <><path class="grid" classList={{ middle: n === half() }} d={`M0 ${y(n)}H${wide()}`} /><text class="axis" x={wide() + 6} y={y(n) + 4}>{n}</text></>}</For>
            <For each={hours()}>{(t) => <text class="axis hour" x={x(t)} y={size().h - 4}>{timeText(t, 'clock').slice(0, 5)}</text>}</For>
            <path class="of-above" d={line('above')} /><path class="of-up" d={line('up')} />
            <Show when={spot() !== undefined && seen()}>{(m) => <><path class="cross" d={`M${x(ended(now()))} ${TOP + 8}V${TOP + tall()}`} /><text class="axis hour at" x={Math.max(18, Math.min(wide() - 18, x(ended(now()))))} y={TOP + 4}>{timeText(ended(now()), 'clock').slice(0, 5)}</text><circle class="on-above" cx={x(ended(now()))} cy={y(m().above)} r="4" /><circle class="on-up" cx={x(ended(now()))} cy={y(m().up)} r="4" /></>}</Show>
          </svg>
        </Show>
      </div>
    </figure>
  );
}

/** Companies shown on each side of an index. */
const EACH = 5;
const points = (n: number): string => signed(n, (x) => x.toFixed(1));
/** What its members did to an index, in points of it, as they stand now. */
export function createPulls(id: Accessor<string>): { index: Accessor<Instrument | undefined>; pulls: Accessor<Pull[]> } {
  const at = useShell(), index = createMemo(() => { const i = at.has(id()) ? at.instrument(id()) : undefined; return i?.members ? i : mainOf(at); });
  const quotes = createMemo(() => new Map((index()?.members ?? []).map((m) => [m.id, at.quoteOf(m.id)]))), before = (x: string): Paise => at.instrument(x).previousClose;
  return { index, pulls: createMemo(() => { const i = index(), all = quotes(); return i ? pullsOn(i, (x) => all.get(x)?.()?.last, before) : []; }) };
}
/** The few that lift it and the few that hold it back, as bars from one middle. They add up to what the index moved. */
export function Pulls(p: { index: Instrument; of: readonly Pull[]; /** Left out on a card that cannot be pressed. */ pick?: (name: string) => void; each?: number }): JSX.Element {
  const most = createMemo(() => mostOf(p.of, p.each ?? EACH)), all = () => p.of.reduce((a, x) => a + x.points, 0), did = createMemo(() => new Map(p.of.map((x) => [x.id, x.points]))), far = () => Math.max(1e-9, ...[...most().lifts, ...most().drags].map((x) => Math.abs(x.points)));
  // A row stays the same row while its number changes, and while it moves past another.
  const names = (of: 'lifts' | 'drags') => createMemo((): readonly string[] => most()[of].map((x) => x.id), [], { equals: (a, b) => a.join() === b.join() }), lifts = names('lifts'), drags = names('drags');
  const row = (id: string) => { const n = () => did().get(id) ?? 0, inside = <><Name of={id} /><i classList={{ up: n() > 0, down: n() < 0 }} style={{ '--far': `${Math.abs(n()) / far() * 50}%` }} aria-hidden="true" /><span class="num">{points(n())}</span></>; return <li><Show when={p.pick} fallback={<div class="pull">{inside}</div>}><button class="pull" data-pull={id} onClick={() => p.pick!(id)}>{inside}</button></Show></li>; };
  return (
    <section class="pulls" aria-label={`What moves ${named(p.index.id)}`}>
      <h4><span>What moves <Name of={p.index.id} /></span><Change of={all()} show={(n) => rupees(n)} /></h4>
      <ul><For each={lifts()}>{row}</For><Show when={most().rest.many}><li class="pull remains"><span>{most().rest.many} others</span><span class="num">{points(most().rest.points)}</span></li></Show><For each={drags()}>{row}</For></ul>
    </section>
  );
}

const rowsOf = (index: Instrument | undefined, pulls: readonly Pull[]): Rows => ({
  title: 'pull', ...(index ? { of: index.id } : {}), heads: [{ name: 'Name', as: 'name' }, { name: 'Points', as: 'number' }, { name: 'Share of it %', as: 'number' }, { name: 'Change %', as: 'percent' }],
  rows: pulls.map(({ id, points: n }) => { const part = index!.members!.find((m) => m.id === id)!.part; return [id, n, part * 100, n / (index!.previousClose / 100 * part) * 100]; }),
});

export function BreadthPane(p: { at: PaneUse }): JSX.Element {
  const { crowd, signs } = createMarket(p.at.shown), { index, pulls } = createPulls(p.at.name);
  p.at.tell(() => rowsOf(index(), pulls()));
  return (
    <div class="crowd">
      <MarketSigns of={signs()} />
      <div class="crowd-body">
        <Show when={crowd()?.minutes.length ? crowd() : undefined} fallback={<p class="empty">{crowd() ? 'Counting starts with the first whole minute of trading.' : 'Counting the market'}</p>}>{(c) => <Risers of={c()} />}</Show>
        <Show when={index()}>{(i) => <Pulls index={i()} of={pulls()} pick={p.at.pick} />}</Show>
      </div>
    </div>
  );
}

/** One index: how many of its members are up, its day, and where it stands. */
function IndexRow(p: { of: Instrument; on: boolean; pick: () => void }): JSX.Element {
  const at = useShell(), { id, members, previousClose } = p.of, quote = at.quoteOf(id), last = () => quote()?.last ?? previousClose, change = () => (last() / previousClose - 1) * 100;
  const quotes = (members ?? []).map((m) => [at.quoteOf(m.id), at.instrument(m.id).previousClose] as const), up = createMemo(() => quotes.filter(([q, before]) => (q()?.last ?? before) > before).length);
  return (
    <li><button class="index-row" data-index={id} aria-pressed={p.on} onClick={() => p.pick()}>
      <span class="who"><Name of={id} /><small>{members ? `${up()} of ${members.length} up` : 'Expected moves'}</small></span>
      <Spark of={at.sparkOf(id)()} way={members ? change() : 0} w={52} h={22} />
      <span class="tally"><Price of={last() / 100} /><Show when={members} fallback={<span class="num">{signed(change())}%</span>}><Change of={change()} after="%" /></Show></span>
    </button></li>
  );
}
const indexRows = (at: Shell, all: readonly Instrument[]): Rows => ({
  title: 'Indices', heads: [{ name: 'Index', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Change %', as: 'percent' }, { name: 'Members', as: 'count' }],
  rows: all.map((i) => { const last = at.quoteOf(i.id)()?.last ?? i.previousClose; return [i.id, last, (last / i.previousClose - 1) * 100, i.members?.length ?? 0]; }),
});
export function IndicesPane(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), all = at.about.instruments.filter((i) => i.kind === 'index');
  p.at.tell(() => indexRows(at, all));
  return <Show when={all.length} fallback={<p class="empty">A day with only some of the companies has no index.</p>}><ul class="indices-list scroll" aria-label="Indices"><For each={all}>{(i) => <IndexRow of={i} on={p.at.name() === i.id} pick={() => p.at.pick(i.id)} />}</For></ul></Show>;
}
