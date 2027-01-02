/** Every company side by side: the map of the market, the lists of movers, the sectors, and what institutions did by evening. */
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show, type Accessor, type JSX } from 'solid-js';
import type { Instrument, Papers } from '../contract/feed.ts';
import { beside, edgeOf, HEADING, heatAt, HEATS, linesOn, MOVERS, moversOn, NOBODY, patches, quarterOf, roundOf, standOf, strengthOf, type HeatLens, type Mover, type Place, type Stand } from '../desk/market.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { dateText } from '../shell/strip.tsx';
import { brief, Change, count, Name, Price, Real, signed } from '../ui/figures.tsx';
import { Panel } from '../ui/menu.tsx';
import { Icon } from '../ui/icons.tsx';
import { called, named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { createPast } from './past.ts';

const CRORE = 1e9, HUNDRED = 100;
/** Every company is read again this often at most, in milliseconds. Faster than that nobody can follow fifty of them. */
const BEAT = 500;

const sharesIn = (at: Shell): Instrument[] => at.about.instruments.filter((i) => i.kind === 'share');
/** How every company stands, read again on a steady beat while someone looks. */
export function createStands(shown: Accessor<boolean>): Accessor<readonly Stand[]> {
  const at = useShell(), shares = sharesIn(at), quotes = shares.map((i) => at.quoteOf(i.id)), past = createPast(), read = () => { const { time } = at.feed.clock(), lines = linesOn(at.feed.news()); return shares.map((i, k) => standOf(i, quotes[k]!(), past().get(i.id), time, lines.get(i.id) ?? 0)); };
  const [all, setAll] = createSignal(read());
  let due: ReturnType<typeof setTimeout> | undefined;
  createEffect(on([at.clock, shown, past], ([, seen]) => { if (seen) due ??= setTimeout(() => { due = undefined; setAll(read()); }, BEAT); }));
  createEffect(on([past, shown], ([, seen]) => { if (seen) setAll(read()); }));
  onCleanup(() => clearTimeout(due));
  return all;
}

const percent = (n: number): string => `${signed(n)}%`, crores = (paise: number): string => `₹${count(Math.round(paise / CRORE))} cr`, times = (n: number | undefined): string => (n === undefined ? '…' : `${n.toFixed(1)}×`);
/** What a lens says of a company, in a few letters. */
function saysOf(lens: HeatLens, s: Stand): string {
  const n = lens.of(s);
  switch (lens.name) {
    case 'Busy': return times(n);
    case 'Traded': return crores(n ?? 0);
    case 'News': return n ? `${n} line${n === 1 ? '' : 's'}` : '';
    default: return n === undefined ? '…' : percent(n);
  }
}
/** The ends of a lens's scale, in the same words. */
const endsOf = ({ name, full, way }: HeatLens): [string, string] => (way === 'both' ? [`−${full}%`, `+${full}%`] : name === 'Busy' ? ['0×', `${full}×`] : name === 'Traded' ? ['₹0', `₹${count(full / CRORE)} cr`] : ['No lines', `${full} lines`]);

/** The sizes that a name may be written in, and how wide a letter is against its size. The mark takes as much as one more, and a figure such as −0.25% as much as the last of these. */
const SIZES = [13, 11, 10] as const, LETTER = 0.67, BROAD = 0.92, THIN = 0.34, FIGURE = 3.6;
const wideOf = (text: string): number => [...text].reduce((a, c) => a + ('MW&'.includes(c) ? BROAD : 'I-'.includes(c) ? THIN : LETTER), LETTER);
/** The least room for a name that is cut short, and the height from which what the lens says fits below it. */
const CUT = 42, LINE = 15, TWO = 30;
/** How large a name is written in a box. One that only fits cut short is small, and one with no room at all is left to the line below the map. */
const writes = (id: string, { w, h }: { w: number; h: number }): number => (h < LINE || w < CUT - 8 ? 0 : (SIZES.find((s) => (h >= 52 || s < SIZES[0]) && Math.max(wideOf(called(id)), h < TWO ? 0 : FIGURE) * s <= w - 6) ?? (w >= CUT ? SIZES[2] : 0)));
/** The map. It is one thing under a finger or the keys, and the company that is pointed at is told below it. */
export function HeatMap(p: { all: readonly Stand[]; lens: HeatLens; on: string; /** What a press on a company does. */ pick: (name: string) => void; children?: (name: string) => JSX.Element }): JSX.Element {
  const at = useShell(), shares = sharesIn(at), [size, setSize] = createSignal({ w: 0, h: 0 }), [spot, setSpot] = createSignal<string>(), map = createMemo(() => (size().w && size().h ? patches(shares, size().w, size().h) : [])), tiles = createMemo(() => map().flatMap((g) => g.tiles));
  const stands = createMemo(() => new Map(p.all.map((s) => [s.id, s]))), now = () => spot() ?? (shares.some((i) => i.id === p.on) ? p.on : shares[0]!.id), id = `map-${Math.random().toString(36).slice(2, 8)}`;
  let box!: HTMLDivElement;
  onMount(() => { const see = new ResizeObserver(([e]) => { setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }); }); see.observe(box); onCleanup(() => see.disconnect()); });
  const under = (e: MouseEvent) => { const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return tiles().find((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h)?.id; };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); p.pick(now()); return; }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) || e.shiftKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    setSpot(beside(tiles(), now(), e.key as 'ArrowLeft') ?? now());
  };
  const told = () => stands().get(now()), about = (x: string) => at.instrument(x), ends = () => endsOf(p.lens);
  return (
    <div class="heat">
      <div ref={box} class="map" role="listbox" tabindex="0" aria-label={`The fifty companies, each as large as its part of the index. ${p.lens.title}`} aria-activedescendant={`${id}-${now()}`} onPointerMove={(e) => { if (e.pointerType === 'mouse') setSpot(under(e)); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setSpot(undefined); }} onBlur={() => setSpot(undefined)} onClick={(e) => { const name = under(e); if (name) { setSpot(name); p.pick(name); } }} onKeyDown={key}>
        <For each={map()}>{(g) => <>
          <Show when={g.headed}><h5 style={{ left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${HEADING}px` }}><Real name={g.name} /></h5></Show>
          <For each={g.tiles}>{(t) => {
            const s = () => stands().get(t.id), n = () => { const x = s(); return x && p.lens.of(x); }, large = writes(t.id, t);
            return (
              <div id={`${id}-${t.id}`} class="parcel" data-tile={t.id} role="option" aria-selected={p.on === t.id} aria-label={`${named(t.id)}, ${s() ? saysOf(p.lens, s()!) : ''}`} classList={{ up: p.lens.way === 'both' && (n() ?? 0) > 0, down: p.lens.way === 'both' && (n() ?? 0) < 0, more: p.lens.way === 'one', spot: spot() === t.id }}
                style={{ left: `${t.x}px`, top: `${t.y}px`, width: `${t.w}px`, height: `${t.h}px`, '--much': strengthOf(p.lens, n()).toFixed(3), 'font-size': `${large || SIZES[2]}px` }}>
                <Show when={large}><Name of={t.id} /></Show><Show when={large && t.h >= TWO ? s() : undefined}>{(x) => <span class="num">{saysOf(p.lens, x())}</span>}</Show>
              </div>
            );
          }}</For>
        </>}</For>
      </div>
      <div class="told">
        <Show when={told()} keyed={false}>{(s) => <p><Name of={s().id} /><small><Real name={about(s().id).industry} /></small><Price of={s().last / HUNDRED} /><Change of={s().change} after="%" /><Show when={p.lens.name !== 'Today'}><b class="num">{saysOf(p.lens, s()) || 'No lines'}</b></Show></p>}</Show>
        {p.children?.(now())}
        <span class="scale" classList={{ more: p.lens.way === 'one' }} role="img" aria-label={`The colour goes from ${ends()[0]} to ${ends()[1]}`}><small>{ends()[0]}</small><i /><small>{ends()[1]}</small></span>
      </div>
    </div>
  );
}
const heatRows = (lens: HeatLens, all: readonly Stand[]): Rows => ({
  title: 'Heat map', heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Today %', as: 'percent' }, { name: 'Week %', as: 'percent' }, { name: 'Month %', as: 'percent' }, { name: 'Times usual trade', as: 'number' }, { name: 'Traded, crore', as: 'number' }, { name: 'Lines', as: 'count' }],
  rows: [...all].sort((a, b) => (lens.of(b) ?? -Infinity) - (lens.of(a) ?? -Infinity)).map((s) => [s.id, s.last, s.change, s.week ?? '', s.month ?? '', s.busy ?? '', s.value / CRORE, s.lines]),
});
export function HeatPane(p: { at: PaneUse }): JSX.Element {
  const all = createStands(p.at.shown), lens = createMemo(() => heatAt(p.at.choice()));
  p.at.tell(() => heatRows(lens(), all()));
  return <HeatMap all={all()} lens={lens()} on={p.at.name()} pick={p.at.pick} />;
}
/** The lens that the map is on, in its header. */
export function HeatTools(p: { at: PaneUse }): JSX.Element {
  const lens = createMemo(() => heatAt(p.at.choice())), [open, setOpen] = createSignal(false);
  let from!: HTMLButtonElement;
  return <div class="heat-tools">
    <Choice label="What the colours say" of={HEATS.map((h) => h.name)} at={lens().name} pick={p.at.choose} class="quiet" />
    <button ref={from} class="tool words" aria-haspopup="menu" aria-expanded={open()} aria-label={`What the colours say. Now ${lens().name}`} onClick={() => setOpen(!open())}><b>{lens().name}</b><Icon of="down" /></button>
    <Show when={open()}><Panel from={from} label="What the colours say" menu close={() => setOpen(false)}><div class="listmenu"><For each={HEATS}>{(h) => <button class="pick" role="menuitemradio" aria-checked={lens() === h} onClick={() => { p.at.choose(h.name); setOpen(false); }}><span>{h.name}<small>{h.title}</small></span></button>}</For></div></Panel></Show>
  </div>;
}

/* The movers. */

/** What a list says of each of its names beside its price and its change. */
function pointOf(list: Mover, s: Stand): JSX.Element {
  switch (list) {
    case 'Gainers': case 'Losers': case 'Busy': return <span class="num" classList={{ strong: list === 'Busy' }}>{times(s.busy)}</span>;
    case 'Most traded': return <span class="num strong">{crores(s.value)}</span>;
    case 'Breakouts': return <span class="strong">{s.beyond!.of === 'year' ? 'Year’s' : 'Month’s'} {s.beyond!.way > 0 ? 'high' : 'low'}</span>;
    case 'At the edge': { const e = edgeOf(s)!; return <span class="strong">{e.off < 0.005 ? 'At' : `${e.off.toFixed(2)}% off`} {e.way > 0 ? 'high' : 'low'}</span>; }
  }
}
const HEADS: Record<Mover, string> = { 'Gainers': 'Busy', 'Losers': 'Busy', 'Most traded': 'Traded', 'Busy': 'Busy', 'Breakouts': 'Beyond its', 'At the edge': 'Of its day' };
const ABOUT: Record<Mover, string> = {
  'Gainers': 'Up most since yesterday’s close', 'Losers': 'Down most since yesterday’s close', 'Most traded': 'Most rupees changed hands', 'Busy': 'Most trade against what is usual by now',
  'Breakouts': 'Beyond the range of twenty sessions, or of the year', 'At the edge': 'Close to the high or the low of the day',
};
export const moverAt = (kept: string | undefined): Mover => MOVERS.find((m) => m === kept) ?? 'Gainers';
export function MoversPane(p: { at: PaneUse }): JSX.Element {
  const all = createStands(p.at.shown), list = createMemo(() => moverAt(p.at.choice())), on = createMemo(() => moversOn(list(), all())), ids = createMemo(() => on().map((s) => s.id), [] as string[], { equals: (a, b) => a.join() === b.join() }), by = createMemo(() => new Map(on().map((s) => [s.id, s])));
  p.at.tell((): Rows => ({ title: list(), heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Change %', as: 'percent' }, { name: 'Times usual trade', as: 'number' }, { name: 'Traded, crore', as: 'number' }], rows: on().map((s) => [s.id, s.last, s.change, s.busy ?? '', s.value / CRORE]) }));
  return (
    <div class="movers">
      <div class="which-movers" role="radiogroup" aria-label="Which movers"><For each={MOVERS}>{(m) => <button role="radio" aria-checked={list() === m} title={ABOUT[m]} onClick={() => p.at.choose(m)}>{m}</button>}</For></div>
      <div class="scroll">
        <p class="heads"><span>{ABOUT[list()]}</span><span>{HEADS[list()]}</span></p>
        <Show when={ids().length} fallback={<p class="empty">{NOBODY[list()]}</p>}>
          <ul aria-label={list()} classList={{ briefly: list() === 'Breakouts' || list() === 'At the edge' }} style={{ '--point': list() === 'Most traded' ? '64px' : '40px' }}><For each={ids()}>{(id) => <li><button class="mover" data-mover={id} aria-pressed={p.at.name() === id} onClick={() => p.at.pick(id)}><Name of={id} /><Show when={by().get(id)}>{(s) => <><Price of={s().last / HUNDRED} /><Change of={s().change} after="%" /><span class="point">{pointOf(list(), s())}</span></>}</Show></button></li>}</For></ul>
        </Show>
      </div>
    </div>
  );
}

/* The sectors. */

const sectorsIn = (at: Shell): Instrument[] => at.about.instruments.filter((i) => i.members).slice(1);
/** A sector's own word, without the family name that all of them share. */
const shortly = (id: string): string => called(id).replace(/^NIFTY /, '');
interface Sector { of: Instrument; stand: Stand; up: number; places: Place[] | undefined }
export function createSectors(shown: Accessor<boolean>): Accessor<readonly Sector[]> {
  const at = useShell(), past = createPast(), main = at.about.instruments.find((i) => i.members), stands = createStands(shown), quote = main ? at.quoteOf(main.id) : () => undefined, all = sectorsIn(at), quotes = all.map((i) => at.quoteOf(i.id));
  return createMemo(on([stands, past], ([each, before]) => {
    const by = new Map(each.map((s) => [s.id, s])), market = main && before.get(main.id), now = quote()?.last ?? main?.previousClose ?? 0;
    return all.map((i, k): Sector => { const mine = before.get(i.id), last = quotes[k]!()?.last ?? i.previousClose; return { of: i, stand: standOf(i, quotes[k]!(), mine, 0, 0), up: i.members!.filter((m) => (by.get(m.id)?.change ?? 0) > 0).length, places: mine && market ? roundOf(mine.closes, last, market.closes, now) : undefined }; });
  }));
}

const PAD = { left: 10, right: 10, top: 20, foot: 20 }, TALL = 14;
/** Moves labels up or down until none lies on another. Each keeps as close to its point as it can. */
function apart(all: { x: number; y: number; w: number }[], least: number, most: number): number[] {
  const ys = all.map((l) => l.y);
  for (let n = 0; n < 60; n++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i]!, b = all[j]!, gap = TALL - Math.abs(ys[i]! - ys[j]!);
    if (gap <= 0 || a.x + a.w < b.x || b.x + b.w < a.x) continue;
    const [up, down] = ys[i]! <= ys[j]! ? [i, j] : [j, i];
    ys[up] = Math.max(least, ys[up]! - gap / 2); ys[down] = Math.min(most, ys[down]! + gap / 2);
  }
  return ys;
}
/** How the sectors turn around the market. Right is ahead of it over twelve weeks, and up is gaining on it this week. */
function Round(p: { of: readonly Sector[]; on: string; pick: (name: string) => void }): JSX.Element {
  const [size, setSize] = createSignal({ w: 0, h: 0 }), [over, setOver] = createSignal<string>();
  let box!: HTMLDivElement;
  onMount(() => { const see = new ResizeObserver(([e]) => { setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }); }); see.observe(box); onCleanup(() => see.disconnect()); });
  const known = createMemo(() => p.of.flatMap((s) => (s.places ? [{ id: s.of.id, places: s.places }] : []))), most = (of: keyof Place) => Math.max(1, ...known().flatMap((s) => s.places.map((x) => Math.abs(x[of])))) * 1.12;
  const wide = () => size().w - PAD.left - PAD.right, tall = () => size().h - PAD.top - PAD.foot, mx = createMemo(() => most('ahead')), my = createMemo(() => most('gains')), x = (n: number) => PAD.left + (n / mx() + 1) / 2 * wide(), y = (n: number) => PAD.top + (1 - n / my()) / 2 * tall();
  const labels = createMemo(() => { const all = known().map((s) => { const end = s.places.at(-1)!, w = shortly(s.id).length * 7.2 + 8, px = x(end.ahead), right = px + 9 + w < size().w; return { id: s.id, x: right ? px + 9 : px - 9 - w, y: y(end.gains), w, right }; }), ys = apart(all, PAD.top + 6, size().h - PAD.foot - 6); return new Map(all.map((l, i) => [l.id, { ...l, y: ys[i]! }])); });
  const heads = () => known().map((s) => ({ id: s.id, x: x(s.places.at(-1)!.ahead), y: y(s.places.at(-1)!.gains) })), near = (e: PointerEvent | MouseEvent) => { const r = box.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, best = heads().map((h) => [h.id, Math.hypot(h.x - px, h.y - py)] as const).sort((a, b) => a[1] - b[1])[0]; return best && best[1] < 60 ? best[0] : undefined; };
  const lit = (id: string) => (over() ?? p.on) === id;
  return (
    <div class="round" ref={box} role="img" aria-label={known().map((s) => `${named(s.id)}: ${quarterOf(s.places.at(-1)!).toLowerCase()}`).join('. ')} onPointerMove={(e) => setOver(near(e))} onPointerLeave={() => setOver(undefined)} onClick={(e) => { const id = near(e); if (id) p.pick(id); }}>
      <Show when={size().w && known().length}>
        <svg width={size().w} height={size().h} aria-hidden="true">
          <path class="grid" d={`M${x(0)} ${PAD.top}V${size().h - PAD.foot}M${PAD.left} ${y(0)}H${size().w - PAD.right}`} />
          <text class="quarter" x={size().w - PAD.right} y={12} text-anchor="end">Leading</text><text class="quarter" x={size().w - PAD.right} y={size().h - 6} text-anchor="end">Weakening</text><text class="quarter" x={PAD.left} y={size().h - 6}>Lagging</text><text class="quarter" x={PAD.left} y={12}>Improving</text>
          <text class="axis" x={size().w - PAD.right} y={y(0) - 5} text-anchor="end">+{mx().toFixed(1)}%</text><text class="axis" x={x(0) + 5} y={PAD.top + 9}>+{my().toFixed(1)}%</text>
          <For each={known()}>{(s) => <g class="sector" classList={{ lit: lit(s.id) }} data-sector={s.id}><path d={s.places.map((q, i) => `${i ? 'L' : 'M'}${x(q.ahead).toFixed(1)} ${y(q.gains).toFixed(1)}`).join('')} /><circle cx={x(s.places.at(-1)!.ahead)} cy={y(s.places.at(-1)!.gains)} r="4.5" /></g>}</For>
        </svg>
        <For each={known()}>{(s) => <span class="sector-name" classList={{ lit: lit(s.id) }} style={{ left: `${labels().get(s.id)!.x}px`, top: `${labels().get(s.id)!.y}px` }}><Real name={shortly(s.id)} /></span>}</For>
      </Show>
    </div>
  );
}
export function Sectors(p: { all: readonly Sector[]; on: string; pick: (name: string) => void; /** A phone has no room for the word that every one of them begins with. */ short?: boolean }): JSX.Element {
  const at = useShell(), main = at.about.instruments.find((i) => i.members), by = createMemo(() => new Map(p.all.map((s) => [s.of.id, s]))), after = (n: number | undefined) => <Show when={n !== undefined} fallback={<span class="num">…</span>}><Change of={n!} after="%" /></Show>;
  return (
    <Show when={main && p.all.length} fallback={<p class="empty">A day with only some of the companies has no sectors to compare.</p>}>
      <div class="by-width"><div class="sectors">
        <div class="sector-rows" role="table" aria-label="Sectors">
          <p role="row" class="heads"><span role="columnheader">Sector</span><span role="columnheader">Today</span><span role="columnheader">Week</span><span role="columnheader">Month</span></p>
          <For each={sectorsIn(at)}>{({ id, members }) => <Show when={by().get(id)}>{(s) => <button role="row" class="sector-row" data-sector-row={id} aria-pressed={p.on === id} onClick={() => p.pick(id)}>
            <span role="cell" class="who">{p.short ? <span class="name"><Real name={shortly(id)} /></span> : <Name of={id} />}<i class="share" style={{ '--share': `${s().up / members!.length * 100}%` }} role="img" aria-label={`${s().up} of ${members!.length} up`} title={`${s().up} of ${members!.length} up`} /></span><span role="cell">{after(s().stand.change)}</span><span role="cell">{after(s().stand.week)}</span><span role="cell">{after(s().stand.month)}</span>
          </button>}</Show>}</For>
        </div>
        <figure class="round-trip"><figcaption>Against <Name of={main!.id} />. Right is ahead over twelve weeks, up is gaining this week, and each trail is five days long</figcaption><Show when={p.all.some((s) => s.places)} fallback={<p class="empty">It takes fifteen weeks of earlier days.</p>}><Round of={p.all} on={p.on} pick={p.pick} /></Show></figure>
      </div></div>
    </Show>
  );
}
export function SectorsPane(p: { at: PaneUse }): JSX.Element {
  const all = createSectors(p.at.shown);
  p.at.tell((): Rows => ({ title: 'Sectors', heads: [{ name: 'Sector', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Today %', as: 'percent' }, { name: 'Week %', as: 'percent' }, { name: 'Month %', as: 'percent' }, { name: 'Up', as: 'count' }, { name: 'Members', as: 'count' }, { name: 'Ahead of the market %', as: 'percent' }, { name: 'Gained this week %', as: 'percent' }], rows: all().map(({ of, stand, up, places }) => [of.id, stand.last, stand.change, stand.week ?? '', stand.month ?? '', up, of.members!.length, places?.at(-1)?.ahead ?? '', places?.at(-1)?.gains ?? '']) }));
  return <Sectors all={all()} on={p.at.name()} pick={p.at.pick} />;
}

/* The evening's flows. */

/** Sessions of flows on the board, and of blocks below it. */
const EVENINGS = 20, BLOCKS = 5, HOME = 5;
const netOf = (p: Papers, who: 'foreign' | 'domestic'): number => (p.flows[who].bought - p.flows[who].sold) / CRORE;
export function createFlows(): Accessor<readonly Papers[] | undefined> {
  const at = useShell(), phase = createMemo(() => at.clock().phase), [all] = createResource(phase, () => at.feed.papers(EVENINGS));
  return () => all.latest;
}
function FlowBars(p: { of: readonly Papers[] }): JSX.Element {
  const [size, setSize] = createSignal({ w: 0, h: 0 }), [spot, setSpot] = createSignal<number>();
  let box!: HTMLDivElement;
  onMount(() => { const see = new ResizeObserver(([e]) => { setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }); }); see.observe(box); onCleanup(() => see.disconnect()); });
  const SIDE = 50, top = 8, foot = 18, wide = () => Math.max(1, size().w - SIDE), tall = () => Math.max(1, size().h - top - foot), most = createMemo(() => { const far = Math.max(1, ...p.of.flatMap((d) => [Math.abs(netOf(d, 'foreign')), Math.abs(netOf(d, 'domestic'))])), step = 10 ** Math.floor(Math.log10(far)); return Math.ceil(far / step) * step; });
  const step = () => wide() / p.of.length, y = (n: number) => top + (1 - n / most()) / 2 * tall(), now = () => Math.min(spot() ?? Infinity, p.of.length - 1), day = () => p.of[now()]!, thick = () => Math.max(2, Math.min(14, step() * 0.34));
  const look = (e: PointerEvent) => { const r = box.getBoundingClientRect(); setSpot(Math.max(0, Math.min(p.of.length - 1, Math.floor((e.clientX - r.left) / step())))); }, key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); setSpot(Math.max(0, Math.min(p.of.length - 1, now() + by))); };
  const bar = (n: number, k: number, i: number, kind: string) => <rect class={kind} classList={{ dim: spot() !== undefined && spot() !== i }} x={step() * (i + 0.5) + (k ? 1 : -1 - thick())} width={thick()} y={Math.min(y(0), y(n))} height={Math.max(1, Math.abs(y(n) - y(0)))} rx="1.5" />;
  return (
    <figure class="flow-bars">
      <figcaption><time>{dateText(day().date)}</time><span><i class="of-foreign" />Foreign <b class="num">{signed(netOf(day(), 'foreign'), (n) => count(Math.round(n)))}</b></span><span><i class="of-domestic" />At home <b class="num">{signed(netOf(day(), 'domestic'), (n) => count(Math.round(n)))}</b></span></figcaption>
      <div ref={box} class="bars" role="slider" tabindex="0" aria-label="What institutions bought beyond what they sold, in crore, by evening" aria-valuemin={0} aria-valuemax={p.of.length - 1} aria-valuenow={now()} aria-valuetext={`${dateText(day().date)}: foreign ${signed(netOf(day(), 'foreign'), (n) => count(Math.round(n)))} crore, at home ${signed(netOf(day(), 'domestic'), (n) => count(Math.round(n)))} crore`} onPointerMove={look} onPointerDown={look} onPointerLeave={() => setSpot(undefined)} onBlur={() => setSpot(undefined)} onKeyDown={key}>
        <Show when={size().w}><svg width={size().w} height={size().h} aria-hidden="true">
          <For each={[most(), 0, -most()]}>{(n) => <><path class="grid" classList={{ middle: n === 0 }} d={`M0 ${y(n)}H${wide()}`} /><text class="axis" x={wide() + 6} y={y(n) + 4}>{n ? signed(n, count) : '0'}</text></>}</For>
          <For each={p.of}>{(d, i) => <>{bar(netOf(d, 'foreign'), 0, i(), 'of-foreign')}{bar(netOf(d, 'domestic'), 1, i(), 'of-domestic')}<Show when={i() % Math.ceil(p.of.length / Math.max(1, wide() / 70)) === 0}><text class="axis hour" x={Math.max(18, step() * (i() + 0.5))} y={size().h - 4}>{dateText(d.date).split(' ').slice(1, 3).join(' ')}</text></Show></>}</For>
        </svg></Show>
      </div>
    </figure>
  );
}
export function Flows(p: { of: readonly Papers[] | undefined; pick: (name: string) => void }): JSX.Element {
  const last = () => p.of?.at(-1), blocks = createMemo(() => (p.of ?? []).slice(-BLOCKS).flatMap((d) => d.blocks.map((b) => ({ ...b, date: d.date }))).reverse()), home = createMemo(() => [...last()?.delivered ?? []].sort((a, b) => b.share - a.share).slice(0, HOME));
  return (
    <Show when={p.of?.length ? p.of : undefined} fallback={<p class="empty">{p.of ? 'The days before this one have left no papers.' : 'Opening the papers'}</p>}>{(all) => (
      <div class="evenings scroll">
        <h4>Institutions, by evening <small>crore, bought less sold</small></h4>
        <FlowBars of={all()} />
        <h4>Blocks <small>agreed between two large holders, last {BLOCKS} sessions</small></h4>
        <Show when={blocks().length} fallback={<p class="quiet">None.</p>}><ul><For each={blocks()}>{(b) => <li><button class="block" onClick={() => p.pick(b.instrument)}><span class="who"><Name of={b.instrument} /><small>{dateText(b.date)}, {brief(b.qty)} shares</small></span><span class="tally"><Price of={b.px / HUNDRED} /><small class="num">{crores(b.px * b.qty)}</small></span></button></li>}</For></ul></Show>
        <h4>Most taken home <small>share of {dateText(last()!.date)}’s trade that was kept overnight</small></h4>
        <ul><For each={home()}>{(d) => <li><button class="home" onClick={() => p.pick(d.instrument)}><Name of={d.instrument} /><i style={{ '--share': `${d.share * 100}%` }} aria-hidden="true" /><span class="num">{Math.round(d.share * 100)}%</span></button></li>}</For></ul>
      </div>
    )}</Show>
  );
}
export function FlowsPane(p: { at: PaneUse }): JSX.Element {
  const all = createFlows();
  p.at.tell((): Rows => ({ title: 'Flows', heads: [{ name: 'Evening', as: 'text' }, { name: 'Foreign, crore', as: 'number' }, { name: 'At home, crore', as: 'number' }, { name: 'Blocks', as: 'count' }], rows: (all() ?? []).map((d) => [d.date, netOf(d, 'foreign'), netOf(d, 'domestic'), d.blocks.length]) }));
  return <Flows of={all()} pick={p.at.pick} />;
}
