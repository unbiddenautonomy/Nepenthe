/** The first chart: candles and volume on any interval, live, with its crosshair and its dates linked to others. Studies, drawings and orders come next. */
import { CandlestickSeries, createChart, HistogramSeries, type IChartApi, type ISeriesApi, type Time, type UTCTimestamp } from 'lightweight-charts';
import { createEffect, createSignal, For, on, onCleanup, onMount, Show, untrack, type JSX } from 'solid-js';
import { candleLook, chartLook, readInks, type Inks } from '../chart/theme.ts';
import { INTERVALS, type Candle, type Interval } from '../contract/feed.ts';
import { brieflyAt, type Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { brief, Change, Name, rupees } from '../ui/figures.tsx';
import { named } from '../ui/mark.ts';
import { Icon } from '../ui/icons.tsx';
import { Panel } from '../ui/menu.tsx';
import { Choice } from '../ui/pane.tsx';
import { LastOf } from './parts.tsx';

const SHOWN = ['1m', '5m', '15m', '1h', '1d', '1w'] as const;
export const ChartAbout = (p: { at: PaneUse }): JSX.Element => <><Name of={p.at.name()} /><LastOf id={p.at.name()} /></>;
const CALLED: Record<Interval, string> = { '1m': '1 minute', '3m': '3 minutes', '5m': '5 minutes', '10m': '10 minutes', '15m': '15 minutes', '30m': '30 minutes', '1h': '1 hour', '1d': '1 day', '1w': '1 week' };
/** The usual intervals in a row where there is room, and all of them behind one button. */
export function Intervals(p: { at: PaneUse }): JSX.Element {
  const [open, setOpen] = createSignal(false);
  let from!: HTMLButtonElement;
  return (
    <div class="intervals">
      <Choice label="Interval" of={SHOWN} at={p.at.interval() as (typeof SHOWN)[number]} pick={(i) => p.at.setInterval(i)} class="quiet" />
      <button ref={from} class="tool words which" classList={{ rare: !SHOWN.some((i) => i === p.at.interval()) }} aria-label={`Every interval. Now ${CALLED[p.at.interval()]}`} aria-haspopup="menu" aria-expanded={open()} onClick={() => setOpen(!open())}><b>{p.at.interval()}</b><Icon of="down" /></button>
      <Show when={open()}><Panel from={from} label="Interval" menu close={() => setOpen(false)}><div class="listmenu"><For each={INTERVALS}>{(i) => <button class="pick" role="menuitemradio" aria-checked={p.at.interval() === i} onClick={() => { p.at.setInterval(i); setOpen(false); }}>{CALLED[i]}</button>}</For></div></Panel></Show>
    </div>
  );
}

const at = (time: number) => time as UTCTimestamp, px = (c: Candle) => ({ time: at(c.time), open: c.open / 100, high: c.high / 100, low: c.low / 100, close: c.close / 100 });
/** The bar that holds a moment, for a chart whose bars are longer than the one the crosshair came from. */
function holding(bars: readonly Candle[], time: number): Candle | undefined {
  let lo = 0, hi = bars.length - 1;
  if (hi < 0 || time < bars[0]!.time) return undefined;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bars[mid]!.time <= time) lo = mid; else hi = mid - 1; }
  return bars[lo];
}

export function Chart(p: { at: PaneUse }): JSX.Element {
  const shell = useShell(), [bars, setBars] = createSignal<Candle[]>([]), [ready, setReady] = createSignal(false), [under, setUnder] = createSignal<Candle>();
  let holder!: HTMLDivElement, chart!: IChartApi, candles!: ISeriesApi<'Candlestick'>, volume!: ISeriesApi<'Histogram'>, inks!: Inks, inside = false;
  const bar = (c: Candle) => ({ time: at(c.time), value: c.volume, color: c.close >= c.open ? inks.upWash : inks.downWash });
  const dress = () => { inks = readInks(holder); chart.applyOptions(chartLook(inks)); candles.applyOptions(candleLook(inks)); volume.setData(untrack(bars).map(bar)); };

  onMount(() => {
    inks = readInks(holder);
    chart = createChart(holder, { ...chartLook(inks), autoSize: true, localization: { priceFormatter: rupees } });
    chart.applyOptions({ timeScale: { rightOffset: 8, barSpacing: 6 }, rightPriceScale: { scaleMargins: { top: 0.12, bottom: 0.2 } } });
    volume = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    candles = chart.addSeries(CandlestickSeries, candleLook(inks));
    // Only what a hand does here is passed on. What came along the link is not sent back.
    chart.subscribeCrosshairMove((m) => {
      const time = m.time as number | undefined, over = time === undefined ? undefined : holding(untrack(bars), time);
      setUnder(over);
      if (m.sourceEvent) shell.point(p.at.id, over && m.point ? { time: over.time, price: candles.coordinateToPrice(m.point.y) ?? over.close / 100 } : undefined);
    });
    chart.timeScale().subscribeVisibleTimeRangeChange((r) => { if (r && inside) shell.rangeTo(p.at.id, r.from as number, r.to as number); });
    setReady(true);
    onCleanup(() => { shell.point(p.at.id, undefined); chart.remove(); });
  });
  createEffect(on(shell.dressed, dress, { defer: true }));

  createEffect(() => {
    const id = p.at.name(), interval = p.at.interval(), i = shell.instrument(id);
    if (!ready() || !p.at.shown() || i.kind !== 'share') { if (i.kind !== 'share') { setBars([]); candles.setData([]); volume.setData([]); } return; }
    let gone = false, heard: Candle | undefined, all: Candle[] | undefined;
    const take = (c: Candle) => { heard = c; if (!all) return; const last = all.at(-1); if (last && c.time < last.time) return; if (last?.time === c.time) all[all.length - 1] = c; else all.push(c); candles.update(px(c)); volume.update(bar(c)); setBars([...all]); };
    const stop = shell.feed.subscribe({ ids: [id], bars: interval }, (updates) => { for (const u of updates) if (u.kind === 'bar') take(u.bar); });
    const daily = interval === '1d' || interval === '1w', first = untrack(bars).length === 0;
    void shell.feed.candles(id, interval, 0, Infinity).then((c) => {
      if (gone) return;
      all = c;
      // The library would mark a 5 paise tick at eighths of a rupee, so it is told 1 paisa and marks 5, 10, 20 and 50.
      candles.applyOptions({ priceFormat: { type: 'price', precision: 2, minMove: i.tick === 5 ? 0.01 : i.tick / 100 } });
      chart.applyOptions({ timeScale: { timeVisible: !daily }, watermark: { visible: false } } as object);
      candles.setData(c.map(px));
      volume.setData(c.map(bar));
      setBars([...c]);
      if (heard) take(heard);
      // A new name keeps the dates in view, and a new interval shows its own latest bars.
      if (first || interval !== shownInterval) { const room = Math.max(40, Math.floor(holder.clientWidth / 7)); chart.timeScale().setVisibleLogicalRange({ from: c.length - room, to: c.length + 6 }); }
      chart.priceScale('right').applyOptions({ autoScale: true });
      shownInterval = interval;
    });
    onCleanup(() => { gone = true; stop(); });
  });
  let shownInterval: Interval | undefined;

  // The hand is on one chart at a time, and that one keeps its own crosshair.
  createEffect(() => { const c = shell.cross(p.at.id); if (!ready()) return; const over = c && holding(untrack(bars), c.time); if (over) { chart.setCrosshairPosition(c.price, at(over.time), candles); setUnder(over); } else if (!inside) { chart.clearCrosshairPosition(); setUnder(undefined); } });
  createEffect(() => { const r = shell.range(p.at.id); if (ready() && r && untrack(bars).length) try { chart.timeScale().setVisibleRange({ from: at(r.from) as Time, to: at(r.to) as Time }); } catch { /* None of those dates are on this chart. */ } });

  p.at.tell((): Rows => ({ title: p.at.interval(), of: p.at.name(), heads: [{ name: 'Time', as: 'time' }, { name: 'Open', as: 'price' }, { name: 'High', as: 'price' }, { name: 'Low', as: 'price' }, { name: 'Close', as: 'price' }, { name: 'Volume', as: 'count' }], rows: bars().toReversed().map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume]) }));
  const now = () => under() ?? bars().at(-1);
  return (
    <div class="plot" onPointerEnter={() => { inside = true; }} onPointerLeave={() => { inside = false; setUnder(undefined); shell.point(p.at.id, undefined); }}>
      <div class="canvas" ref={holder} role="img" aria-label={`Chart of ${named(p.at.name())}, ${p.at.interval()}. Its numbers are on the other face of this pane`} />
      <Show when={now()} fallback={<Show when={shell.instrument(p.at.name()).kind === 'index'} fallback={<div class="waits" aria-label="Loading" />}><p class="empty"><Name of={p.at.name()} /> says only where it stands for now. Its history comes with the living market.</p></Show>}>{(b) => (
        <p class="legend num" classList={{ over: !!under() }}><Show when={under()}><b>{brieflyAt(b().time)}</b></Show><i>O</i>{rupees(b().open / 100)}<i>H</i>{rupees(b().high / 100)}<i>L</i>{rupees(b().low / 100)}<i>C</i>{rupees(b().close / 100)}<i>V</i>{brief(b().volume)} <Change of={(b().close / b().open - 1) * 100} after="%" /></p>
      )}</Show>
    </div>
  );
}
