/** The chart on a phone. The candles are drawn once, and a lens only ever adds and removes its own studies. */
import { CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type SeriesType, type UTCTimestamp } from 'lightweight-charts';
import { createEffect, createMemo, createSignal, on, onCleanup, Show, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { TimeLine, type Bar } from '../../src/chart/bars.ts';
import { Flag } from '../../src/chart/flag.ts';
import { Level } from '../../src/chart/level.ts';
import { candleLook, chartLook, readInks, type Inks } from '../../src/chart/theme.ts';
import { rupees } from '../../src/ui/figures.tsx';
import { NAME, minute } from '../trade/sample.ts';
import { lens, LENSES, type LensName } from './lenses.ts';
import type { Company } from './sample.ts';

export interface Mark { id: number; kind: 'held' | 'working' | 'draft'; side: 'B' | 'S'; price: number; tag: () => JSX.Element }
const at = (t: number) => t as UTCTimestamp, SWIPE = 36;

export function PhoneChart(p: { of: Company; lens: LensName; look: string; marks: Mark[]; calm: boolean; still?: boolean; turn: (by: 1 | -1) => void; move: (id: number, price: number) => void }): JSX.Element {
  let holder!: HTMLDivElement;
  const now = createMemo(() => lens(p.lens, p.of)), [under, setUnder] = createSignal<{ bar: Bar; value: number }>(), [foot, setFoot] = createSignal(80);
  const bars = () => p.of.bars;

  createEffect(on([() => p.look, () => p.of.id], () => {
    const inks = readInks(holder), all = bars(), chart = createChart(holder, { ...chartLook(inks), autoSize: true });
    const barSpacing = 4.4, moments = new TimeLine(all.map((b) => b.time), 60);
    chart.applyOptions({
      handleScroll: { vertTouchDrag: false }, crosshair: { horzLine: { labelVisible: false } }, timeScale: { barSpacing, rightOffset: 96 / barSpacing, borderVisible: false }, grid: { vertLines: { visible: false } },
      // The scale keeps one width, so a lens with longer figures cannot push the candles.
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.08 }, minimumWidth: 66 },
    });
    const main = chart.addSeries(CandlestickSeries, { ...candleLook(inks), priceFormat: { type: 'price', precision: 2, minMove: p.of.tick } });
    main.setData(all.map((b) => ({ ...b, time: at(b.time) })));
    if (p.of.id === NAME) createSeriesMarkers(main, [{ time: at(minute('10:46')), position: 'belowBar', shape: 'arrowUp', color: inks.up }]);
    chart.subscribeCrosshairMove(({ time }) => { const i = time === undefined ? -1 : all.findIndex((b) => b.time === time); setUnder(i < 0 ? undefined : { bar: all[i]!, value: now().pane.values[i]! }); });

    studies(chart, main, inks, moments);
    levels(main, inks);
    const watch = new ResizeObserver(() => rest(chart));
    watch.observe(holder);
    const off = swipes(chart);
    onCleanup(() => { watch.disconnect(); off.abort(); setUnder(undefined); chart.remove(); });
  }));

  /** Gives the lens its share of the height, once it has a pane to share. */
  function rest(chart: IChartApi): void {
    const pane = chart.panes()[1], high = Math.round(Math.max(64, Math.min(104, holder.clientHeight * 0.24)));
    pane?.setHeight(high);
    setFoot(pane ? high + chart.timeScale().height() : 0);
  }

  function studies(chart: IChartApi, main: ISeriesApi<'Candlestick'>, inks: Inks, moments: TimeLine): void {
    let drawn: ISeriesApi<SeriesType>[] = [], flag: Flag | undefined;
    createEffect(on([now, () => p.calm], ([l, calm]) => {
      const before = drawn, thin = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const, data = (v: number[]) => v.map((value, i) => (Number.isNaN(value) ? { time: at(bars()[i]!.time) } : { time: at(bars()[i]!.time), value }));
      // A study never moves the price scale, so the candles stand still when it comes and goes.
      drawn = l.over.map((v, i) => { const s = chart.addSeries(LineSeries, { ...thin, lineWidth: i ? 1 : 2, color: i ? inks.mute : inks.accent, autoscaleInfoProvider: () => null }); s.setData(data(v)); return s; });
      if (!calm) {
        // The lens says its value in words above it, so its scale stays bare.
        const { kind, values, guides = [], range } = l.pane, scale = range ? { autoscaleInfoProvider: () => ({ priceRange: { minValue: range[0], maxValue: range[1] } }) } : {}, priceFormat = { type: 'custom', formatter: () => '', minMove: 0.01 } as const;
        const s = kind === 'line' ? chart.addSeries(LineSeries, { ...thin, ...scale, priceFormat, lineWidth: 2, color: inks.accent }, 1) : chart.addSeries(HistogramSeries, { ...thin, priceFormat, base: 0 }, 1);
        s.setData(kind === 'line' ? data(values) : values.map((value, i) => ({ time: at(bars()[i]!.time), value, color: (kind === 'signed' ? value >= 0 : bars()[i]!.close >= bars()[i]!.open) ? (kind === 'signed' ? inks.up : inks.upWash) : (kind === 'signed' ? inks.down : inks.downWash) })));
        s.priceScale().applyOptions({ scaleMargins: { top: 0.34, bottom: 0.06 } });
        for (const price of guides) s.createPriceLine({ price, color: inks.line, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
        drawn.push(s);
      }
      if (flag) { main.detachPrimitive(flag); flag = undefined; }
      if (l.flagged) main.attachPrimitive(flag = new Flag(all().at(-21)!.time, 'Raises guidance', inks, moments));
      before.forEach((s) => chart.removeSeries(s));
      rest(chart);
    }));
    const all = bars;
  }

  function levels(main: ISeriesApi<'Candlestick'>, inks: Inks): void {
    const up = new Map<number, { level: Level; clear: () => void }>();
    const drop = (id: number) => { const m = up.get(id)!; up.delete(id); main.detachPrimitive(m.level); m.clear(); };
    createEffect(() => {
      const marks = p.marks;
      for (const id of [...up.keys()]) if (!marks.some((m) => m.id === id)) drop(id);
      for (const m of marks) {
        const look = { colour: m.kind === 'held' ? inks.soft : m.kind === 'draft' ? inks.accent : m.side === 'B' ? inks.up : inks.down, onColour: m.kind === 'draft' ? inks.onAccent : inks.panel, ...(m.kind === 'held' ? {} : { dash: [4, 4] }) }, known = up.get(m.id);
        if (known) { known.level.set(m.price, look); continue; }
        const el = document.createElement('div'), { id } = m;
        el.className = 'level';
        el.dataset['kind'] = m.kind;
        el.ariaLabel = m.kind === 'draft' ? 'The price of the order you are writing' : 'An order’s price';
        const clear = render(() => <>{p.marks.find((x) => x.id === id)?.tag()}</>, el);
        const level = new Level(m.price, look, el, p.of.tick, m.kind === 'held' || p.still ? undefined : (price) => p.move(id, price));
        main.attachPrimitive(level);
        up.set(id, { level, clear });
      }
    });
    onCleanup(() => up.forEach(({ clear }) => clear()));
  }

  /** A swipe across the lens turns to the next one. It is caught before the chart takes it for a pan. */
  function swipes(chart: IChartApi): AbortController {
    const off = new AbortController(), { signal } = off;
    let from: { x: number; y: number } | undefined;
    const inLens = (y: number) => y - holder.getBoundingClientRect().top > (chart.panes()[0]?.getHeight() ?? Infinity) + 4 && chart.panes().length > 1;
    holder.addEventListener('pointerdown', (e) => { from = inLens(e.clientY) ? { x: e.clientX, y: e.clientY } : undefined; if (from) holder.setPointerCapture(e.pointerId); }, { signal, capture: true });
    for (const press of ['mousedown', 'touchstart'] as const) holder.addEventListener(press, (e) => { if (from) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { signal, capture: true, passive: false });
    holder.addEventListener('pointerup', (e) => { const far = from ? e.clientX - from.x : 0; from = undefined; if (Math.abs(far) > SWIPE) p.turn(far < 0 ? 1 : -1); }, { signal });
    holder.addEventListener('pointercancel', () => { from = undefined; }, { signal });
    return off;
  }

  return (
    <div class="plot" classList={{ still: !!p.still }} style={{ '--foot': `${foot()}px` }}>
      <div class="canvas" ref={holder} />
      <Show when={under()}>{(u) => <p class="under num"><b>{new Date(u().bar.time * 1000).toISOString().slice(11, 16)}</b><Prices bar={u().bar} /></p>}</Show>
      <Show when={!p.calm}><div class="reading">
        <p><i>{now().pane.label}</i> <b class="num">{now().pane.show(under()?.value ?? now().pane.values.at(-1)!)}</b> <span>{now().says}</span></p>
        <span class="dots" aria-hidden="true">{LENSES.map((l) => <i classList={{ on: l === p.lens }} />)}</span>
      </div></Show>
    </div>
  );
}
const Prices = (p: { bar: Bar }): JSX.Element => <>{(['open', 'high', 'low', 'close'] as const).map((k) => <span><i>{k[0]!.toUpperCase()}</i>{rupees(p.bar[k])}</span>)}</>;
