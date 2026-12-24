import { CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, type SeriesMarker, type Time, type UTCTimestamp } from 'lightweight-charts';
import { createEffect, createSignal, For, on, onCleanup, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { TimeLine } from '../../src/chart/bars.ts';
import { Flag } from '../../src/chart/flag.ts';
import { Level } from '../../src/chart/level.ts';
import { candleLook, chartLook, readInks } from '../../src/chart/theme.ts';
import { TrendLine } from '../../src/chart/trend-line.ts';
import { OrderChip, type Working } from '../../src/ui/chip.tsx';
import { Change, Name, Price, rupees } from '../../src/ui/figures.tsx';
import { Icon, type IconName } from '../../src/ui/icons.tsx';
import { Choice, Pane } from '../../src/ui/pane.tsx';
import { bars, BEFORE, fills, LAST, minute, NAME, orders, position, SIMULATED, TICK } from './sample.ts';

const at = (t: number) => t as UTCTimestamp, TOOLS: [IconName, string][] = [['cursor', 'Crosshair'], ['trend', 'Trend line'], ['level', 'Horizontal line'], ['channel', 'Channel'], ['fib', 'Fibonacci'], ['box', 'Rectangle'], ['measure', 'Measure'], ['plan', 'Plan a trade'], ['note', 'Note'], ['magnet', 'Snap to candles']];

const today = bars.findIndex((b) => b.time >= minute('09:15'));
const ema = (n: number) => { let e = bars[0]!.close; return bars.map((b) => { e += (b.close - e) * 2 / (n + 1); return { time: at(b.time), value: e }; }); };
const vwap = () => { let worth = 0, volume = 0; return bars.slice(today).map((b) => { worth += (b.high + b.low + b.close) / 3 * b.volume; volume += b.volume; return { time: at(b.time), value: worth / volume }; }); };
const rsi = () => { let up = 0, down = 0; return bars.map((b, i) => { const d = i ? b.close - bars[i - 1]!.close : 0; up += (Math.max(0, d) - up) / 14; down += (Math.max(0, -d) - down) / 14; return { time: at(b.time), value: up + down ? 100 * up / (up + down) : 50 }; }); };
/** The highest point between two times, for a line drawn across the morning's highs. */
const top = (from: string, to: string) => { const b = bars.filter((x) => x.time >= minute(from) && x.time <= minute(to)).reduce((a, x) => (x.high > a.high ? x : a)); return { time: b.time, price: b.high }; };
const studies = { ema: ema(20), vwap: vwap(), rsi: rsi() }, strength = studies.rsi.at(-1)!.value;

export function ChartPane(p: { look: string }): JSX.Element {
  const [interval, setInterval] = createSignal<'1m' | '3m' | '5m' | '15m' | '1h' | '1D'>('1m'), [working, setWorking] = createSignal(orders);
  let holder!: HTMLDivElement;
  const move = (id: number) => (price: number) => setWorking((all) => all.map((o) => (o.id === id ? { ...o, price } : o)));

  createEffect(on(() => p.look, () => {
    const inks = readInks(holder), chart = createChart(holder, { ...chartLook(inks), autoSize: true }), undo: (() => void)[] = [];
    // Room on the right for the tags, which are short on a narrow chart.
    const narrow = holder.clientWidth < 540, barSpacing = narrow ? 3.4 : 4.6;
    chart.applyOptions({ timeScale: { barSpacing, rightOffset: (narrow ? 86 : 204) / barSpacing }, rightPriceScale: { scaleMargins: { top: 0.17, bottom: 0.2 } } });
    const moments = new TimeLine(bars.map((b) => b.time), 60);
    const thin = { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.88, bottom: 0 } });
    volume.setData(bars.map((b) => ({ time: at(b.time), value: b.volume, color: b.close >= b.open ? inks.upWash : inks.downWash })));
    chart.addSeries(LineSeries, { ...thin, color: inks.accent }).setData(studies.vwap);
    chart.addSeries(LineSeries, { ...thin, color: inks.mute }).setData(studies.ema);
    const main = chart.addSeries(CandlestickSeries, { ...candleLook(inks), priceFormat: { type: 'price', precision: 2, minMove: TICK } });
    main.setData(bars.map((b) => ({ ...b, time: at(b.time) })));
    main.createPriceLine({ price: BEFORE, color: inks.line, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
    const seven = chart.addSeries(LineSeries, { ...thin, color: inks.accent, autoscaleInfoProvider: () => ({ priceRange: { minValue: 15, maxValue: 85 } }) }, 1);
    seven.setData(studies.rsi);
    for (const price of [30, 70]) seven.createPriceLine({ price, color: inks.line, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });

    main.attachPrimitive(new TrendLine([top('09:44', '09:52'), top('10:08', '10:40')], inks.ink, moments));
    const tag = (body: () => JSX.Element) => { const el = document.createElement('div'); el.className = 'level'; undo.push(render(body, el)); return el; };
    main.attachPrimitive(new Level(position.average, { colour: inks.soft, onColour: inks.panel }, tag(() => <span class="chip held"><b>Long {position.qty}</b><span>{rupees(position.average)}</span><Change of={(LAST - position.average) * position.qty} /></span>), TICK));
    for (const o of orders) {
      const colour = o.type === 'Stop' || o.side === 'S' && o.type !== 'Target' ? inks.down : inks.up, now = (): Working => working().find((w) => w.id === o.id)!;
      main.attachPrimitive(new Level(now().price, { colour, onColour: inks.panel, dash: [4, 4] }, tag(() => <OrderChip order={now()} />), TICK, move(o.id)));
    }
    const buys: SeriesMarker<Time>[] = fills.filter((f) => f.at === '10:46').map((f) => ({ time: at(minute(f.at)), position: 'belowBar', shape: 'arrowUp', color: inks.up }));
    createSeriesMarkers(main, buys);
    main.attachPrimitive(new Flag(minute('10:42'), 'Raises its growth guidance', inks, moments));

    const size = () => chart.panes()[1]?.setHeight(Math.min(92, holder.clientHeight * 0.2));
    const watch = new ResizeObserver(size);
    watch.observe(holder);
    size();
    onCleanup(() => { watch.disconnect(); undo.forEach((f) => f()); chart.remove(); });
  }));

  const now = bars.at(-1)!;
  return (
    <Pane title="Chart" class="chart" lit link={1} about={<><Name of={NAME} simulated={SIMULATED} /><Price of={LAST} /><Change of={(LAST / BEFORE - 1) * 100} after="%" /></>}
      tools={<><Choice label="Interval" of={['1m', '3m', '5m', '15m', '1h', '1D']} at={interval()} pick={setInterval} class="quiet" /><button class="tool words">Candles</button><button class="tool words">Studies 3</button><button class="tool words extra" title="The same day without your trades">Ghost</button></>}>
      <div class="tools" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical"><For each={TOOLS}>{([icon, name], i) => <button title={name} aria-label={name} aria-pressed={i() === 0}><Icon of={icon} /></button>}</For></div>
      <div class="canvas" ref={holder} />
      <div class="legend">
        <p class="num"><i>O</i>{rupees(now.open)}<i>H</i>{rupees(now.high)}<i>L</i>{rupees(now.low)}<i>C</i>{rupees(now.close)}</p>
        <p><i class="key acc" />VWAP <span class="num">{rupees(studies.vwap.at(-1)!.value)}</span><em>price above it since 10:44</em></p>
        <p><i class="key" />EMA 20 <span class="num">{rupees(studies.ema.at(-1)!.value)}</span><em>rising</em></p>
      </div>
      <p class="legend rsi"><i class="key acc" />RSI 14 <span class="num">{strength.toFixed(0)}</span><em>{strength > 70 ? 'stretched, for the first time today' : strength > 55 ? 'strong, and not stretched' : 'balanced'}</em></p>
    </Pane>
  );
}
