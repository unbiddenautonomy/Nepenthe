/** The chart: its bars on any interval, the lens it looks through, what the visitor drew on it, and their orders. It keeps to the feed's numbers, and everything it says of them comes from the studies. */
import { createEffect, createMemo, createSignal, For, Index, on, onCleanup, onMount, Show, untrack, type JSX } from 'solid-js';
import type { Bar } from '../chart/bars.ts';
import { Board } from '../chart/board.ts';
import { readInks, type Inks } from '../chart/theme.ts';
import { ChartView, type OnChart, type Setting } from '../chart/view.ts';
import { INTERVALS, type Candle, type Interval } from '../contract/feed.ts';
import { AIDS, AT_HAND, lensBeside, lensNames, TOOL, TOOLS, type Aid, type Drawing } from '../desk/charts.ts';
import { MARKET_SIGNS } from '../desk/crowd.ts';
import { brieflyAt, type Cell, type Head, type Rows } from '../desk/table.ts';
import { Running } from '../study/study.ts';
import { studyOf } from '../study/studies.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { brief, Change, Name, rupees, signed } from '../ui/figures.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Panel } from '../ui/menu.tsx';
import { Choice } from '../ui/pane.tsx';
import { CompareMenu, LensMenu, StudiesMenu, TypeMenu } from './chart-menus.tsx';
import { AtPrice, rideOn } from './chart-orders.tsx';
import { chartAt, numbers, titleOf, type Menu } from './chart-use.ts';
import { LastOf } from './parts.tsx';
import { createMarket, MarketList } from './crowd.tsx';
import { createSigns, NameSigns, SignCells } from './signs.tsx';

const SHOWN = ['1m', '5m', '15m', '1h', '1d', '1w'] as const, NONE: readonly never[] = [];
export const ChartAbout = (p: { at: PaneUse }): JSX.Element => <><Name of={p.at.name()} /><LastOf id={p.at.name()} /></>;
const CALLED: Record<Interval, string> = { '1m': '1 minute', '3m': '3 minutes', '5m': '5 minutes', '10m': '10 minutes', '15m': '15 minutes', '30m': '30 minutes', '1h': '1 hour', '1d': '1 day', '1w': '1 week', '100t': '100 trades' };
/** Seconds from one bar to the next. A hundred trades take as long as they take. */
const STEP: Record<Interval, number> = { '1m': 60, '3m': 180, '5m': 300, '10m': 600, '15m': 900, '30m': 1800, '1h': 3600, '1d': 86_400, '1w': 604_800, '100t': 30 };
const TITLES: Record<Menu, string> = { interval: 'Interval', type: 'How the bars are drawn', compare: 'Compare', lens: 'Lens', studies: 'Studies', signs: 'Vital signs' };

/** The usual intervals in a row where there is room, and all of them behind one button. */
export function Intervals(p: { at: PaneUse; phone?: boolean }): JSX.Element {
  const chart = chartAt(p.at.id);
  let from!: HTMLButtonElement;
  return (
    <div class="intervals">
      <Show when={!p.phone}><Choice label="Interval" of={SHOWN} at={p.at.interval() as (typeof SHOWN)[number]} pick={(i) => p.at.setInterval(i)} class="quiet" /></Show>
      <button ref={from} class="tool words which" classList={{ rare: !SHOWN.some((i) => i === p.at.interval()) }} aria-label={`Every interval. Now ${CALLED[p.at.interval()]}`} aria-haspopup="menu" aria-expanded={chart.menu() === 'interval'} onClick={() => chart.setMenu(chart.menu() === 'interval' ? undefined : 'interval')}><b>{p.at.interval()}</b><Icon of="down" /></button>
      <Show when={chart.menu() === 'interval'}><Panel from={from} label="Interval" menu close={() => chart.setMenu(undefined)}><div class="listmenu"><For each={INTERVALS}>{(i) => <button class="pick" role="menuitemradio" aria-checked={p.at.interval() === i} onClick={() => { p.at.setInterval(i); chart.setMenu(undefined); }}>{CALLED[i]}</button>}</For></div></Panel></Show>
    </div>
  );
}

/** What stands in a chart's header on a wide screen. */
export function ChartTools(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), { id } = p.at, chart = chartAt(id), close = () => chart.setMenu(undefined), many = () => at.studiesOn(id).length, versus = () => at.holds(id).versus?.length ?? 0, tools = () => at.holds(id).tools ?? chart.wide();
  const from: Partial<Record<Menu, HTMLButtonElement>> = {}, MENUS = { type: TypeMenu, compare: CompareMenu, lens: LensMenu, studies: StudiesMenu };
  const button = (menu: Exclude<Menu, 'interval' | 'signs'>, label: () => string, inside: () => JSX.Element) => <>
    <button ref={(el) => { from[menu] = el; }} class="tool words" data-menu={menu} title={TITLES[menu]} aria-label={label()} aria-haspopup={menu === 'type' ? 'menu' : 'dialog'} aria-expanded={chart.menu() === menu} onClick={() => chart.setMenu(chart.menu() === menu ? undefined : menu)}>{inside()}</button>
    <Show when={chart.menu() === menu}><Panel from={from[menu]!} label={TITLES[menu]} class={menu} menu={menu === 'type'} close={close}>{MENUS[menu]({ at: p.at, done: close })}</Panel></Show>
  </>;
  return (
    <div class="charting-tools">
      <Intervals at={p.at} />
      {button('type', () => `How the bars are drawn. Now ${(at.holds(id).type ?? 'Candles').toLowerCase()}`, () => <Icon of="chart" />)}
      {button('compare', () => `Compare with other names${versus() ? `. ${versus()} now` : ''}`, () => <><Icon of="compare" /><Show when={versus()}>{(n) => <i>{n()}</i>}</Show></>)}
      <button class="tool" title="Drawing tools" aria-label="Drawing tools" aria-pressed={tools()} onClick={() => at.hold(id, { tools: !tools() })}><Icon of="pencil" /></button>
      {button('lens', () => `Lens. Now ${at.lensOf(id)}`, () => <><small>Lens</small><b>{at.lensOf(id)}</b><Icon of="down" /></>)}
      {button('studies', () => `Studies, ${many()} on this chart`, () => <><span>Studies</span><i>{many()}</i></>)}
    </div>
  );
}

const RAIL: [IconName, string][] = [['cursor', 'Crosshair'], ...TOOLS.map((t): [IconName, string] => [t, TOOL[t].name])], AID: Record<Aid, [IconName, string]> = { magnet: ['magnet', 'Snap to the bars’ own prices'], hidden: ['eye', 'Hide the drawings'], locked: ['lock', 'Lock every drawing'] };
/** Eight tools, three helpers that stay on, and a way to clear the name. */
function Tools(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), { id } = p.at, chart = chartAt(id), aids = () => at.holds(id).aids ?? NONE, flip = (a: Aid) => at.hold(id, { aids: aids().includes(a) ? aids().filter((x) => x !== a) : [...aids(), a] }), many = () => at.drawingsOn(p.at.name()).length;
  return (
    <div class="tools" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      <For each={RAIL}>{([icon, name], i) => { const tool = () => TOOLS[i() - 1]; return <button title={name} aria-label={name} aria-pressed={chart.tool() === tool()} onClick={() => chart.setTool(chart.tool() === tool() ? undefined : tool())}><Icon of={icon} /></button>; }}</For>
      <hr />
      <For each={AIDS}>{(a) => <button title={AID[a][1]} aria-label={AID[a][1]} aria-pressed={aids().includes(a)} onClick={() => flip(a)}><Icon of={AID[a][0]} /></button>}</For>
      <button title={`Take away every drawing on ${named(p.at.name())}`} aria-label={`Take away every drawing on ${named(p.at.name())}`} disabled={!many()} onClick={() => { const n = many(); at.draw(p.at.name(), 'took every drawing away', []); at.say(`Took ${n} drawing${n === 1 ? '' : 's'} away. Undo brings ${n === 1 ? 'it' : 'them'} back`); }}><Icon of="bin" /></button>
    </div>
  );
}

/** Keys that belong to the chart while it has the keyboard: they move or remove the drawing that is picked. */
export function chartKeys(use: PaneUse, at: Shell, e: KeyboardEvent): void {
  const chart = chartAt(use.id);
  if (e.key === 'Escape' && chart.tool()) { chart.setTool(undefined); at.say('Put the tool away'); } else if (!chart.board?.key(e)) return;
  e.preventDefault();
  e.stopPropagation();
}
export const turnLens = (at: Shell, id: string, step: 1 | -1): void => { at.hold(id, { lens: lensBeside(at.lensOf(id), at.arranged().lenses, step) }); };

const inRupees = (c: Candle): Bar => ({ time: c.time, open: c.open / 100, high: c.high / 100, low: c.low / 100, close: c.close / 100, volume: c.volume, bought: c.bought, sold: c.sold });
/** Words are written again this often in milliseconds while the last bar moves. */
const BEAT = 250;
/** How far a finger goes across the lens before it turns to the next, in pixels. */
const SWIPE = 36;
/** The room a chart needs before its drawing tools come out by themselves, and the least it needs for its vital signs, in pixels. */
const WIDE = 640, SIGNED = { wide: 480, tall: 340 };

export function Chart(p: { at: PaneUse; phone?: boolean }): JSX.Element {
  const shell = useShell(), { id } = p.at, chart = chartAt(id), [ready, setReady] = createSignal(false), [loaded, setLoaded] = createSignal(0), [under, setUnder] = createSignal<number>(), [tops, setTops] = createSignal<readonly number[]>([]), [inks, setInks] = createSignal<Inks>(), [picked, setPicked] = createSignal<string>(), [byHand, setByHand] = createSignal(false);
  let root!: HTMLDivElement, holder!: HTMLDivElement, strip: HTMLButtonElement | undefined, edge!: HTMLElement, view!: ChartView, board!: Board, inside = false, due: ReturnType<typeof setTimeout> | undefined, was: Interval | undefined;
  const holds = createMemo(() => shell.holds(id)), type = createMemo(() => holds().type ?? 'Candles'), lens = createMemo(() => shell.lensOf(id)), name = p.at.name, aids = createMemo(() => holds().aids ?? NONE);
  /** Nobody trades a gauge, so nothing that counts shares is drawn for it. */
  const gauge = () => shell.instrument(name()).gauge !== undefined, share = () => shell.instrument(name()).kind === 'share', tick = () => shell.instrument(name()).tick, same = (a: readonly string[], b: readonly string[]) => a.join() === b.join();
  const versus = createMemo((): readonly string[] => (holds().versus ?? NONE).filter((x) => x !== name() && shell.has(x)), NONE, { equals: same });
  const beat = () => { due ??= setTimeout(() => { due = undefined; chart.setBeat((n) => n + 1); }, BEAT); };
  const setting = (): Setting => { const i = shell.instrument(name()), interval = p.at.interval(); return { type: type(), tick: i.tick / 100, step: STEP[interval], before: i.previousClose / 100, quick: interval === '100t' }; };

  onMount(() => {
    const first = readInks(holder);
    view = new ChartView(holder, first, untrack(setting), {
      // Only what a hand does here is passed on. What came along the link is not sent back.
      see: (i, price, hand) => { setUnder(i); if (hand) shell.point(id, i === undefined || price === undefined ? undefined : { time: view.bars[i]!.time, price }); },
      range: (from, to) => { if (inside) shell.rangeTo(id, from, to); },
      framed: () => { setTops(view.tops()); chart.setWide(root.clientWidth >= WIDE); chart.setRoomy(root.clientWidth >= SIGNED.wide && root.clientHeight >= SIGNED.tall); holder.parentElement!.style.setProperty('--scale', `${view.chart.priceScale('right').width()}px`); chart.setBeat((n) => n + 1); },
      rupees, numbers,
    }, p.phone);
    board = new Board(view, first, {
      changed: (all, what, run) => { shell.draw(name(), what, all, run); }, picked: setPicked, drawn: () => { chart.setTool(undefined); },
      snap: (price) => Math.round(price / tick()) * tick(), rupees,
    });
    view.anchor.attachPrimitive(board);
    chart.view = view;
    chart.board = board;
    setInks(first);
    setReady(true);
    if (p.phone) swipes();
    onCleanup(() => { clearTimeout(due); shell.point(id, undefined); chart.setOn(NONE); delete chart.view; delete chart.board; view.remove(); });
  });
  createEffect(on(shell.dressed, () => { const now = readInks(holder); view.dress(now); board.inks = now; board.paint(); setInks(now); }, { defer: true }));
  createEffect(() => { if (ready()) rideOn(view, () => inks()!, name, share); });

  // The studies of the lens. One that was there already goes on as it was, and nothing else on the chart is touched.
  createEffect(() => {
    const want = shell.studiesOn(id, lens()).filter((s) => !gauge() || studyOf(s.of)!.family !== 'Volume'), seen = new Map<string, number>(), had = untrack(chart.on);
    if (!ready()) return;
    const now = want.map((s): OnChart => { const key = `${s.of} ${(s.with ?? []).join(' ')}`.trim(), n = seen.get(key) ?? 0, called = n ? `${key} again ${n}` : key; seen.set(key, n + 1); return had.find((r) => r.id === called) ?? { id: called, run: new Running(studyOf(s.of)!, s.with) }; });
    view.show(now);
    chart.setOn(now);
  });
  createEffect(() => { const to = type(); if (ready()) view.retype(to); });

  createEffect(() => {
    const it = name(), interval = p.at.interval();
    if (!ready() || !p.at.shown()) return;
    let gone = false, all: boolean | undefined;
    const heard: Candle[] = [], stop = shell.feed.subscribe({ ids: [it], bars: interval }, (updates) => { for (const u of updates) if (u.kind === 'bar') { if (all) view.hear(inRupees(u.bar)); else heard.push(u.bar); } if (all) beat(); });
    void shell.feed.candles(it, interval, 0, Infinity).then((c) => {
      if (gone) return;
      // A new name keeps the dates in view, and a new interval shows its own latest bars.
      const first = !view.bars.length || was !== interval;
      untrack(() => { view.set(c.map(inRupees), setting(), first); });
      was = interval;
      all = true;
      for (const b of heard) view.hear(inRupees(b));
      setUnder(undefined);
      setLoaded((n) => n + 1);
      chart.setBeat((n) => n + 1);
      board.paint();
    });
    onCleanup(() => { gone = true; stop(); });
  });
  createEffect(() => {
    const ids = versus(), interval = p.at.interval();
    if (!ready() || !p.at.shown()) return;
    if (!ids.length) { view.compare([]); beat(); return; }
    let gone = false, all = false;
    const stop = shell.feed.subscribe({ ids: [...ids], bars: interval }, (updates) => { if (all) for (const u of updates) if (u.kind === 'bar') view.hearOf(u.id, inRupees(u.bar)); });
    void Promise.all(ids.map(async (x) => ({ id: x, bars: (await shell.feed.candles(x, interval, 0, Infinity)).map(inRupees) }))).then((of) => { if (gone) return; view.compare(of); all = true; beat(); });
    onCleanup(() => { gone = true; stop(); });
  });

  createEffect(() => { const all = shell.drawingsOn(name()); if (ready()) board.set(all); });
  createEffect(() => { const now = aids(); if (ready()) { board.aids = now; board.paint(); } });
  createEffect(() => { const tool = chart.tool(); if (ready()) board.take(tool); });

  // The hand is on one chart at a time, and that one keeps its own crosshair.
  createEffect(() => { const c = shell.cross(id); if (!ready()) return; if (c) view.point(c.time, c.price); else if (!inside) view.point(undefined); });
  createEffect(() => { const r = shell.range(id); if (ready() && r) view.look(r.from, r.to); });

  // The timeline looks back at a moment on every chart at once. The bars that come meanwhile leave it where it is.
  createEffect(on([shell.past, loaded], ([time]) => { if (ready()) view.glance(time); }));

  /** On a phone a swipe across the lens turns to the next one. It is caught before the chart takes it for a pan. */
  function swipes(): void {
    let from: number | undefined;
    const low = (e: PointerEvent) => { const top = view.tops()[1]; return top !== undefined && e.clientY - holder.getBoundingClientRect().top > top + 2; }, off = new AbortController(), { signal } = off;
    holder.addEventListener('pointerdown', (e) => { from = low(e) ? e.clientX : undefined; if (from !== undefined) holder.setPointerCapture(e.pointerId); }, { signal, capture: true });
    for (const press of ['mousedown', 'touchstart'] as const) holder.addEventListener(press, (e) => { if (from !== undefined) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { signal, capture: true, passive: false });
    holder.addEventListener('pointerup', (e) => { const far = from === undefined ? 0 : e.clientX - from; from = undefined; if (Math.abs(far) > SWIPE) turnLens(shell, id, far < 0 ? 1 : -1); }, { signal });
    holder.addEventListener('pointercancel', () => { from = undefined; }, { signal });
    onCleanup(() => off.abort());
  }

  /* What it says */

  const bars = () => { loaded(); chart.beat(); return ready() ? view.bars : NONE as readonly Bar[]; }, over = () => { const i = under(); return i !== undefined && i < bars().length ? i : undefined; }, here = () => over() ?? bars().length - 1, bar = () => bars()[here()];
  const can = (run: Running) => run.study.needs !== 'sides' || shell.about.can.tradeSide;
  interface Reading { title: string; ink: string; value: string; says: string; pane: number; foot: boolean; others: { name: string; ink: string; value: string }[] }
  const readings = createMemo((): Reading[] => {
    chart.on();
    if (!bars().length) return [];
    const i = here();
    return view.drawn().map(({ on: { run }, pane, ink }) => {
      const { study } = run, write = numbers(study), at = (n: number) => { const v = run.lines[n]?.[i]; return v === undefined || v !== v ? '' : write(v); }, lead = Math.max(0, study.lines.findIndex((l) => l.ink === 'first'));
      return { title: titleOf(run), ink: ink(lead, i), value: at(0), says: can(run) ? run.says(rupees, i) : 'This feed does not say who arrived for each trade', pane, foot: study.place === 'foot', others: study.lines.length > 1 ? study.lines.map((l, n) => ({ name: l.name, ink: ink(n, i), value: at(n) })).slice(1).filter((l) => l.value) : [] };
    }).sort((a, b) => Number(a.foot) - Number(b.foot));
  });
  const beside = createMemo(() => { versus(); bars(); return ready() ? view.moved(here()) : []; }), drawing = createMemo(() => shell.drawingsOn(name()).find((d) => d.id === picked()));
  const called = (r: () => Reading) => <><i class="key" style={{ '--ink': r().ink }} />{r().title}</>;
  // On a phone the words are only words. The studies are behind More.
  const row = (r: () => Reading) => <p>{p.phone ? <span class="of">{called(r)}</span> : <button class="of" tabindex="-1" title="Change or take off" onClick={() => chart.setMenu('studies')}>{called(r)}</button>} <span class="num">{r().value}</span><Show when={over() !== undefined}><For each={r().others}>{(l) => <span class="num" style={{ color: l.ink }} title={l.name}>{l.value}</span>}</For></Show><em>{r().says}</em></p>;

  p.at.tell((): Rows => {
    const studies = chart.on().filter(({ run }) => run.study.key !== 'VOL').flatMap(({ run }) => run.study.lines.map((l, n): { head: Head; at: (i: number) => Cell } => {
      const { as } = run.study, column = run.lines[n] ?? [];
      return { head: { name: run.study.lines.length > 1 ? `${titleOf(run)} ${l.name}` : titleOf(run), as: as === 'price' ? 'price' : as === 'shares' ? 'count' : as === 'percent' ? 'percent' : 'number' }, at: (i) => { const v = column[i]; return v === undefined || v !== v ? '' : as === 'price' ? Math.round(v * 100) : v; } };
    })), all = bars(), last = all.length - 1;
    const paise = (n: number) => Math.round(n * 100);
    return {
      title: p.at.interval(), of: name(), heads: [{ name: 'Time', as: 'time' }, { name: 'Open', as: 'price' }, { name: 'High', as: 'price' }, { name: 'Low', as: 'price' }, { name: 'Close', as: 'price' }, { name: 'Volume', as: 'count' }, ...studies.map((s) => s.head)],
      rows: all.map((_, n): Cell[] => { const i = last - n, b = all[i]!; return [b.time, paise(b.open), paise(b.high), paise(b.low), paise(b.close), b.volume, ...studies.map((s) => s.at(i))]; }),
    };
  });
  // Where the pointer is on the candles, for the plus sign beside the scale. It holds still while its menu is open.
  const [aim, setAim] = createSignal<{ y: number; price: number }>(), [chosen, setChosen] = createSignal(false);
  const aimed = (e: PointerEvent) => { if (p.phone || e.pointerType !== 'mouse' || chosen() || e.buttons) return; const y = e.clientY - holder.getBoundingClientRect().top, price = y > 0 && y < (tops()[1] ?? holder.clientHeight - 26) ? view.anchor.coordinateToPrice(y) : null; setAim(price === null || !share() || chart.tool() || (e.target as Element).closest('.level') ? undefined : { y, price: Math.round(price * 100 / tick()) * tick() }); };
  const leave = () => { if (!chosen()) setAim(undefined); inside = false; setByHand(false); view.point(undefined); shell.point(id, undefined); }, railed = () => !p.phone && (holds().tools ?? chart.wide());
  const kept = () => holds().signs !== false, lined = () => !p.phone && kept() && chart.roomy(), read = () => p.at.shown() && !p.phone && (lined() || chart.menu() === 'signs'), own = createSigns(name, read), market = createMarket(() => read() && !share()), signs = () => (share() ? own() : market.signs()), shut = () => chart.setMenu(undefined);
  return (
    <div class="plot" ref={root} classList={{ railed: railed(), pocketed: !!p.phone, signed: lined() }} onPointerEnter={() => { inside = true; setByHand(true); }} onPointerLeave={leave}>
      <i class="edge" ref={edge} />
      <Show when={lined()}><button class="signs" ref={(el) => { strip = el; onCleanup(() => { strip = undefined; }); }} aria-label={`${share() ? `Vital signs of ${named(name())}` : 'The market’s signs'}. ${signs()?.signs.map((s) => `${s.name}: ${s.says}`).join('. ') ?? 'Not read yet'}`} aria-haspopup="dialog" aria-expanded={chart.menu() === 'signs'} onClick={() => chart.setMenu(chart.menu() === 'signs' ? undefined : 'signs')}><SignCells of={signs()} {...(share() ? {} : { names: MARKET_SIGNS })} /></button></Show>
      <Show when={chart.menu() === 'signs' && !p.phone}><Panel from={strip ?? edge} label={share() ? TITLES.signs : 'The market’s signs'} class="vital" close={shut}><div class="read" tabindex="-1" autofocus><Show when={share()} fallback={<MarketList of={signs()} />}><NameSigns of={signs()} name={name()} /></Show></div><button class="tool words back" onClick={() => { shell.hold(id, { signs: !kept() }); if (!kept()) shell.say('Took the signs off this chart. Typing VITAL brings them back'); shut(); }}>{kept() ? 'Take them off this chart' : 'Keep them over this chart'}</button></Panel></Show>
      <Show when={railed() || p.phone}><Tools at={p.at} /></Show>
      <div class="ground" onPointerMove={aimed} style={{ '--foot': tops()[1] === undefined ? '100%' : `${tops()[1]}px` }}>
        <div class="canvas" ref={holder} role="img" aria-label={`Chart of ${named(name())}, ${CALLED[p.at.interval()]}, through the ${lens()} lens. Its numbers are on the other face of this pane`} />
        <Show when={bar()} fallback={<Show when={!share() && p.at.interval() === '100t'} fallback={<div class="waits" aria-label="Loading" />}><p class="empty"><Name of={name()} /> has no trades of its own to count by the hundred. Pick bars of a minute or more.</p></Show>}>{(b) => <>
          <div class="legend" classList={{ over: over() !== undefined, hand: byHand() }}>
            <p class="num ohlc"><Show when={over() !== undefined}><b>{brieflyAt(b().time)}</b></Show><i>O</i>{rupees(b().open)}<i>H</i>{rupees(b().high)}<i>L</i>{rupees(b().low)}<i>C</i>{rupees(b().close)}<Show when={!gauge()}><i>V</i>{brief(b().volume)}</Show> <Change of={(b().close / b().open - 1) * 100} after="%" /></p>
            <Index each={readings().filter((r) => !r.pane)}>{(r) => row(r)}</Index>
            <Show when={beside().length}><p class="beside"><Index each={beside()}>{(v) => <span><i class="key" style={{ '--ink': v().ink || 'var(--fg)' }} /><Name of={v().id || name()} /> <span class="num">{v().percent === v().percent ? `${signed(v().percent, (n) => n.toFixed(2))}%` : 'no trades yet'}</span></span>}</Index></p></Show>
          </div>
          <Index each={readings().filter((r) => r.pane)}>{(r) => <div class="legend lower" classList={{ over: over() !== undefined }} style={{ top: `${(tops()[r().pane] ?? 0) + 6}px` }}>{row(r)}</div>}</Index>
          <Show when={p.phone}><i class="dots" aria-hidden="true" style={{ top: `${(tops()[1] ?? 0) + 12}px` }}><For each={lensNames(shell.arranged().lenses)}>{(l) => <i classList={{ on: l === lens() }} />}</For></i></Show>
        </>}</Show>
        <Show when={chart.tool()}>{(t) => <p class="hinted" role="status">{TOOL[t()].hint}. <Show when={!p.phone}><kbd>Esc</kbd> puts the tool away</Show></p>}</Show>
        <Show when={!p.phone && name()} keyed>{(it) => <AtPrice name={it} aim={aim()} open={(yes) => { setChosen(yes); if (!yes) setAim(undefined); }} />}</Show>
        <Show when={!chart.tool() && drawing()}>{(d) => <Picked of={d()} board={board} name={name()} />}</Show>
      </div>
    </div>
  );
}

/** What can be done with the drawing that is picked. */
function Picked(p: { of: Drawing; board: Board; name: string }): JSX.Element {
  const at = useShell(), { board } = p, note = () => p.of.of === 'note', tick = () => at.instrument(p.name).tick, snap = (n: number) => Math.round(n / tick()) * tick();
  /** A plan goes on the ticket as a limit with its stop and its target, in the size that the visitor's rule allows. Nothing is sent. */
  const write = () => { const [entry, stop, target] = p.of.at; at.write({ instrument: p.name, side: entry!.price > stop!.price ? 'buy' : 'sell', type: 'limit', price: snap(entry!.price), exits: { stop: snap(stop!.price), target: snap(target!.price) }, risk: at.arranged().rules.risk }); };
  return (
    <div class="picked" role="toolbar" aria-label={`${TOOL[p.of.of].name}, picked`}>
      <Show when={note()} fallback={<b>{TOOL[p.of.of].name}</b>}><input aria-label="What the note says" placeholder="What it says" maxlength="200" value={p.of.words ?? ''} ref={(el) => { if (!p.of.words) queueMicrotask(() => { el.focus(); }); }} onChange={(e) => { board.change(p.of.id, { words: e.currentTarget.value.trim() }, 'wrote a note'); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.currentTarget.blur(); board.choose(undefined); } if (e.key === 'Escape') e.currentTarget.blur(); }} /></Show>
      <Show when={p.of.of === 'plan'}><button class="tool words" onClick={write}>Write the order</button></Show>
      <button class="tool" aria-label="Lock it where it is" title="Lock it where it is" aria-pressed={!!p.of.locked} onClick={() => { board.change(p.of.id, { locked: !p.of.locked }, p.of.locked ? 'let a drawing move' : 'locked a drawing'); }}><Icon of="lock" /></button>
      <button class="tool" aria-label="Take it away" title="Take it away" onClick={() => board.remove(p.of.id)}><Icon of="bin" /></button>
    </div>
  );
}

/** The lenses at hand on a phone, and the way to the rest. */
export function LensChips(p: { at: PaneUse; more: () => void }): JSX.Element {
  const at = useShell(), now = () => at.lensOf(p.at.id), other = () => !AT_HAND.includes(now());
  return <div class="lenses" role="radiogroup" aria-label="Lens"><For each={AT_HAND}>{(l) => <button role="radio" aria-checked={now() === l} onClick={() => at.hold(p.at.id, { lens: l })}><span>{l}</span></button>}</For><button class="more" classList={{ on: other() }} aria-haspopup="dialog" onClick={() => p.more()}><span>{other() ? now() : 'More'}<Icon of="down" /></span></button></div>;
}
