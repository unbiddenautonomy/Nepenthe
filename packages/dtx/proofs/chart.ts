/** The second proof task: the chart library with a drawn line, an order that drags, a footprint and Renko bricks. */
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '../look/tokens.css';
import '../look/desk.css';
import { CandlestickSeries, createChart, HistogramSeries, LineSeries, type ISeriesApi, type SeriesType, type UTCTimestamp } from 'lightweight-charts';
import { gather, renko, TimeLine, type Bar } from '../src/chart/bars.ts';
import { Footprint } from '../src/chart/footprint.ts';
import { Level } from '../src/chart/level.ts';
import { candleLook, chartLook, readInks } from '../src/chart/theme.ts';
import { TrendLine } from '../src/chart/trend-line.ts';
import { minutes, split, weekdays } from './sample.ts';

const inks = readInks(document.body), TICK = 0.1;
const all = minutes({ seed: 7, from: 1340, daily: 0.0152, tick: TICK, volume: 9_000_000, days: weekdays('2026-12-24', 30) });
const chart = createChart(document.getElementById('chart')!, { ...chartLook(inks), autoSize: true });
const at = (t: number) => t as UTCTimestamp;

let price = all.at(-1)!.close - 4;
const tag = document.createElement('div');
tag.className = 'tag';
tag.innerHTML = '<b>B 100</b><span></span>';
const say = () => { tag.lastElementChild!.textContent = `Limit ${price.toFixed(2)}`; };
say();

type Line = ISeriesApi<'Line'>;
const line = (color: string, pane = 0): Line => chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, pane);
const studies = { ema20: line(inks.accent), ema50: line(inks.soft), high: line(inks.mute), low: line(inks.mute), rsi: line(inks.accent, 1) };
const volume = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false });
chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });

const ema = (bars: Bar[], n: number) => { let e = bars[0]!.close; return bars.map((b) => { e += (b.close - e) * 2 / (n + 1); return { time: at(b.time), value: e }; }); };
const bands = (bars: Bar[], n: number, k: number) => bars.map((b, i) => {
  const last = bars.slice(Math.max(0, i - n + 1), i + 1).map((x) => x.close), mean = last.reduce((a, x) => a + x, 0) / last.length;
  return { time: at(b.time), value: mean + k * Math.sqrt(last.reduce((a, x) => a + (x - mean) ** 2, 0) / last.length) };
});
const rsi = (bars: Bar[], n: number) => { let up = 0, down = 0; return bars.map((b, i) => { const d = i ? b.close - bars[i - 1]!.close : 0; up += (Math.max(0, d) - up) / n; down += (Math.max(0, -d) - down) / n; return { time: at(b.time), value: up + down ? 100 * up / (up + down) : 50 }; }); };

let main: ISeriesApi<SeriesType> | undefined, trend: TrendLine | undefined, level: Level | undefined;
const recent = all.slice(-330);
const ends: [{ time: number; price: number }, { time: number; price: number }] = [{ time: recent[30]!.time, price: recent[30]!.low }, { time: recent[250]!.time, price: recent[250]!.low }];

function show(kind: 'candles' | 'footprint' | 'renko', seconds: number): void {
  const old = main, bars = gather(all, seconds), bricks = kind === 'renko' ? renko(all, 2) : [];
  // Bricks can share a minute, so each stands at its own number and the axis prints the minute it closed in.
  const times = kind === 'renko' ? bricks.map((_, i) => i * 60) : bars.map((b) => b.time);
  const clock = (t: number) => { const real = kind === 'renko' ? bricks[t / 60]?.time ?? 0 : t; return new Date(real * 1000).toISOString().slice(11, 16); };
  chart.applyOptions({ localization: { timeFormatter: (t: unknown) => clock(t as number) }, timeScale: { ...(kind === 'renko' ? { tickMarkFormatter: (t: unknown) => clock(t as number) } : { tickMarkFormatter: undefined as never }), barSpacing: kind === 'footprint' ? 92 : 7 } });
  for (const s of [...Object.values(studies), volume]) s.setData([]);
  if (kind === 'footprint') { main = chart.addCustomSeries(new Footprint(inks, 1), { priceLineVisible: false }); main.setData(split(bars, 1, 3) as never); }
  else { main = chart.addSeries(CandlestickSeries, candleLook(inks)); main.setData((kind === 'renko' ? bricks : bars).map((b, i) => ({ ...b, time: at(times[i]!) }))); }
  main.applyOptions({ priceFormat: { type: 'price', precision: 2, minMove: TICK } });
  if (old) chart.removeSeries(old);
  if (kind !== 'renko') {
    volume.setData(bars.map((b) => ({ time: at(b.time), value: b.volume, color: b.close >= b.open ? inks.upWash : inks.downWash })));
    studies.ema20.setData(ema(bars, 20)); studies.ema50.setData(ema(bars, 50)); studies.high.setData(bands(bars, 20, 2)); studies.low.setData(bands(bars, 20, -2)); studies.rsi.setData(rsi(bars, 14));
  }
  if (kind !== 'renko') { trend = new TrendLine(ends, inks.accent, new TimeLine(times, seconds)); main.attachPrimitive(trend); }
  level = new Level(price, { colour: inks.up, onColour: inks.panel, dash: [5, 4] }, tag, TICK, (p) => { price = p; say(); });
  main.attachPrimitive(level);
  chart.timeScale().scrollToRealTime();
}

const picks: [string, Parameters<typeof show>][] = [['1m', ['candles', 60]], ['5m', ['candles', 300]], ['15m', ['candles', 900]], ['1h', ['candles', 3600]], ['1D', ['candles', 86_400]], ['Footprint', ['footprint', 900]], ['Renko', ['renko', 60]]];
for (const [name, args] of picks) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => { for (const o of b.parentElement!.children) o.ariaPressed = String(o === b); show(...args); };
  document.getElementById('nav')!.append(b);
}
(document.getElementById('nav')!.children[1] as HTMLElement).click();
chart.panes()[1]?.setHeight(110);

/** For the test script. */
Object.assign(globalThis, {
  proof: {
    price: () => price, bars: () => all.length, ends: () => ends,
    /** Where the drawn line's ends are on the screen, worked out from the bar each end falls in. */
    corners: () => (trend as unknown as { points: { x: number; y: number }[] }).points,
    y: () => main!.priceToCoordinate(price), showAll: () => chart.timeScale().setVisibleLogicalRange({ from: all.length - 1400, to: all.length }),
  },
});
