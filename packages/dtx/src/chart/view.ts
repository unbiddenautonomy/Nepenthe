/**
 * One chart: its bars, how they are drawn, the studies over and under them, and the names it is compared with. Marks and orders
 * hang on `anchor`, a line that is never seen and never replaced, so a new way of drawing the bars moves nothing.
 */
import {
  AreaSeries, BarSeries, BaselineSeries, CandlestickSeries, createChart, createSeriesMarkers, HistogramSeries, LineSeries, type IChartApi, type IRange, type ISeriesApi, type ISeriesMarkersPluginApi, type ISeriesPrimitive, type ISeriesPrimitiveAxisView, type LogicalRange, type MouseEventParams, type SeriesAttachedParameter, type SeriesType, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import type { ChartType } from '../desk/charts.ts';
import type { Ink, Running, Study } from '../study/study.ts';
import { TimeLine, type Bar } from './bars.ts';
import { Between } from './between.ts';
import { chartLook, type Inks } from './theme.ts';

export interface Setting { type: ChartType; /** The smallest step of the price, in rupees. */ tick: number; /** Seconds from one bar to the next. */ step: number; /** The close before today, which a baseline is drawn from. */ before: number; /** Whether the time of a bar needs its seconds. */ quick?: boolean }
export interface OnChart { id: string; run: Running }
export interface Versus { id: string; bars: Bar[] }
/** A trade of the visitor's own, marked on the bar it happened in. */
export interface Fill { time: number; side: 'buy' | 'sell' }
export interface Hooks {
  /** The bar under the crosshair, or none. `byHand` is false when the move came from another chart. */
  see(at: number | undefined, price: number | undefined, byHand: boolean): void;
  range(from: number, to: number): void;
  /** The panes have other places now. */
  framed(): void;
  rupees(n: number): string; numbers(study: Study): (n: number) => string;
}
type Any = ISeriesApi<SeriesType>;
/** The label of a compared name on the price scale. The library would write a price there, and a price of this name is not one of that. */
class EndLabel implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | undefined;
  private readonly says: () => { price: number | undefined; text: string; back: string; ink: string };
  constructor(says: EndLabel['says']) { this.says = says; }
  attached(at: SeriesAttachedParameter<Time>): void { this.at = at; }
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    const y = (): number | null => { const { price } = this.says(); return there(price) ? this.at?.series.priceToCoordinate(price) ?? null : null; };
    return [{ coordinate: () => y() ?? -100, text: () => this.says().text, textColor: () => this.says().ink, backColor: () => this.says().back, visible: () => y() !== null }];
  }
}
interface Drawn { on: OnChart; series: (Any | undefined)[]; between: Between | undefined; ink: number; /** The pane it is in, or the candles' own. */ pane: number; /** Drawn on the volume's scale at the foot of the candles. */ foot: boolean }

const at = (t: number) => t as UTCTimestamp, there = (n: number | undefined): n is number => n !== undefined && n === n;
const QUIET = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false } as const;
const percent = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2)}%`;
/** Volume is cut at this many times the average before it. The closing auction alone would flatten every other bar of the day. */
const TALL = 4;
/** Room over the candles for the corner's words, and under them for the volume. */
/** Seconds after the moment that a chart looks back at, which stay in view beside it. Twice as many come before. */
const GLANCE = 1200;
const ROOM = { top: 0.16, bottom: 0.13, foot: 0.87 }, CALM = { top: 0.1, bottom: 0.08, foot: 0.9 };
/** The share of the height that everything under the candles has together. It is the same for one study as for two, so a lens never moves the candles. Each one after those takes a little more. */
const UNDER = 0.27, MORE = 0.09, MOST = 0.6;
/** The least a study can be read in, in pixels, and the most of a low chart that two of them may take. */
const LOW = 62, TWO = 0.38;
/** Rows of the price scale stand this far clear of the last price's own label, in pixels. */
const CLEAR = 15;

export class ChartView {
  readonly chart: IChartApi;
  readonly anchor: ISeriesApi<'Line'>;
  bars: Bar[] = [];
  /** Where moments fall along the bars. */
  moments = new TimeLine([], 60);
  private setting: Setting;
  private inks: Inks;
  private main: Any;
  /** Heikin-Ashi's own opens and closes. */
  private smooth: { open: number; close: number }[] = [];
  private readonly studies = new Map<string, Drawn>();
  private versus: { of: Versus; series: ISeriesApi<'Line'>; theirs: number[]; share: number; ink: string }[] = [];
  private left = -1;
  /** How wide the bars were before the chart looked back. */
  private was: number | undefined;
  /** What the hand gave the panes under the candles, when it moved the line between them. */
  private share: number | undefined;
  /** Studies that found no room for a pane of their own. */
  crowded: string[] = [];
  private wanted: readonly OnChart[] = [];
  private readonly calm: boolean;
  private fills: readonly Fill[] = [];
  private arrows: ISeriesMarkersPluginApi<Time> | undefined;
  private hidden = '';
  private marks: readonly number[] = [];
  private readonly hooks: Hooks;
  private readonly watch: ResizeObserver;
  private readonly holder: HTMLElement;

  /** `calm` is for a phone: one pane under the candles, and as few lines and figures as will do. */
  constructor(holder: HTMLElement, inks: Inks, setting: Setting, hooks: Hooks, calm = false) {
    this.holder = holder;
    this.calm = calm;
    this.inks = inks;
    this.setting = setting;
    this.hooks = hooks;
    this.chart = createChart(holder, { autoSize: true });
    this.wear();
    this.chart.applyOptions({ timeScale: { rightOffset: this.ahead(), barSpacing: this.wide() } });
    this.anchor = this.chart.addSeries(LineSeries, { lineVisible: false, crosshairMarkerVisible: false, lastValueVisible: true, priceLineStyle: 1, priceLineColor: inks.mute, color: inks.mute });
    this.main = this.draw();
    this.chart.subscribeCrosshairMove((m) => { this.crossed(m); });
    this.chart.timeScale().subscribeVisibleLogicalRangeChange((r) => { this.rebase(r); });
    this.chart.timeScale().subscribeVisibleTimeRangeChange((r: IRange<Time> | null) => { if (r) hooks.range(r.from as number, r.to as number); });
    // What it does about a new size changes sizes too, so it waits for the next frame and does not go round in one. A chart that is out of sight has no size, and keeps the one it had.
    this.watch = new ResizeObserver(() => { this.due ||= requestAnimationFrame(() => { this.due = 0; if (!holder.clientHeight) return; if (this.room() !== this.fits) this.show(this.wanted); else if (this.high() !== this.shared) this.settle(); else hooks.framed(); }); });
    this.watch.observe(holder);
    let were = '';
    const heights = () => this.chart.panes().map((p) => p.getHeight()).join();
    holder.addEventListener('pointerdown', () => { were = heights(); }, { capture: true });
    holder.addEventListener('pointerup', () => { if (heights() !== were) this.heed(); });
    this.priced();
  }
  /** Colours and room, and nothing that a hand can change. */
  private wear(): void {
    const { calm, inks } = this, { rightPriceScale, timeScale, ...look } = chartLook(inks), room = calm ? CALM : ROOM;
    // The scale keeps one width, so that a study with longer figures cannot push the candles.
    this.chart.applyOptions({ ...look, timeScale: { borderColor: inks.line }, rightPriceScale: { ...rightPriceScale, minimumWidth: 68, scaleMargins: { top: room.top, bottom: room.bottom } }, ...(calm ? { handleScroll: { vertTouchDrag: false }, crosshair: { ...look.crosshair, horzLine: { ...look.crosshair?.horzLine, labelVisible: false } }, grid: { ...look.grid, vertLines: { visible: false } } } : {}) });
  }
  /** Pixels from bar to bar at first, and the bars' worth of room ahead of the last one, where the tags of orders ride. */
  private wide(): number { return this.calm ? 4.4 : 6; }
  private ahead(): number { return Math.round((this.holder.clientWidth < 560 ? 84 : 150) / this.wide()); }
  remove(): void { cancelAnimationFrame(this.due); this.watch.disconnect(); this.chart.remove(); }

  /** Puts other bars on the chart. The dates in view stay unless `latest`, which shows as many of the last ones as fit. */
  set(bars: readonly Bar[], setting: Setting, latest: boolean): void {
    const same = setting.type === this.setting.type;
    this.setting = setting;
    this.bars = [...bars];
    this.moments = new TimeLine(bars.map((b) => b.time), setting.step);
    this.smooth = [];
    bars.forEach((_, i) => this.soften(i));
    if (!same) this.redraw();
    this.priced();
    this.anchor.setData(bars.map((b) => ({ time: at(b.time), value: b.close })));
    this.main.setData(bars.map((_, i) => this.shape(i)) as never);
    for (const on of this.wanted) on.run.set(bars);
    for (const d of this.studies.values()) this.fill(d);
    this.left = -1;
    for (const v of this.versus) this.follow(v);
    const scale = this.chart.timeScale();
    scale.applyOptions({ timeVisible: setting.step < 86_400, secondsVisible: setting.quick === true });
    this.mark(this.fills);
    if (latest) { const room = Math.max(40, Math.floor(this.holder.clientWidth / this.wide()) - this.ahead()); scale.setVisibleLogicalRange({ from: bars.length - room, to: bars.length + this.ahead() }); }
    this.chart.priceScale('right').applyOptions({ autoScale: true });
    this.rebase(scale.getVisibleLogicalRange());
  }
  /** The last bar as it is now, or the next one. */
  hear(bar: Bar): void {
    const last = this.bars[this.bars.length - 1];
    if (last && bar.time < last.time) return;
    if (last?.time === bar.time) this.bars[this.bars.length - 1] = bar;
    else { this.bars.push(bar); for (const v of this.versus) v.theirs.push(v.theirs.at(-1) ?? NaN); this.moments = new TimeLine(this.bars.map((b) => b.time), this.setting.step); }
    const i = this.bars.length - 1;
    this.soften(i);
    this.anchor.update({ time: at(bar.time), value: bar.close });
    this.main.update(this.shape(i) as never);
    for (const on of this.wanted) on.run.hear(bar);
    for (const d of this.studies.values()) { d.series.forEach((s, n) => { if (s) s.update(this.dot(d, n, i) as never); }); }
    if (last?.time !== bar.time && this.fills.some((f) => f.time >= bar.time)) this.mark(this.fills);
    this.clear();
  }
  /** The lowest and the highest price of the bars between two places. */
  span(from: number, to: number): readonly [low: number, high: number] | undefined {
    let low = Infinity, high = -Infinity;
    for (let i = Math.max(0, Math.floor(from)); i <= to && i < this.bars.length; i++) { const b = this.bars[i]!; if (b.low < low) ({ low } = b); if (b.high > high) ({ high } = b); }
    return high >= low ? [low, high] : undefined;
  }
  retype(type: ChartType): void { if (type === this.setting.type) return; this.setting = { ...this.setting, type }; this.redraw(); this.main.setData(this.bars.map((_, i) => this.shape(i)) as never); }
  dress(inks: Inks): void {
    this.inks = inks;
    this.wear();
    this.anchor.applyOptions({ color: inks.mute, priceLineColor: inks.mute });
    this.redraw();
    this.main.setData(this.bars.map((_, i) => this.shape(i)) as never);
    for (const d of this.studies.values()) this.take(d);
    this.studies.clear();
    this.show(this.wanted);
    this.compare(this.versus.map((v) => v.of));
  }

  /** The studies the chart should have. Those it has already are left as they are, and so are the bars, the dates in view and the crosshair. */
  show(all: readonly OnChart[]): void {
    const view = this.chart.timeScale().getVisibleLogicalRange(), known = new Set(this.wanted), most = this.room(), under = all.filter((s) => s.run.study.place === 'pane').length, places = new Map<string, { on: OnChart; pane: number; foot: boolean; ink: number }>();
    for (const on of all) if (!known.has(on)) on.run.set(this.bars);
    this.wanted = all;
    this.fits = most;
    this.crowded = [];
    let pane = 0, ink = 0;
    for (const on of all) {
      const { study } = on.run, own = study.place === 'pane' || (study.place === 'foot' && !under);
      // With nothing else under the candles, the volume has that room to itself.
      if (own && pane >= most) { this.crowded.push(on.id); continue; }
      if (study.place === 'foot' && under && this.calm) { this.crowded.push(on.id); continue; }
      places.set(on.id, { on, pane: own ? ++pane : 0, foot: study.place === 'foot' && !own, ink: study.place === 'price' ? ink : 0 });
      if (study.place === 'price') ink += (['third', 'second', 'first'] as const).map((n) => study.lines.some((l) => l.ink === n)).reduce((most, is, i) => (is && !most ? 3 - i : most), 0);
    }
    for (const [id, d] of this.studies) { const to = places.get(id); if (!to || to.on !== d.on || to.foot !== d.foot || to.ink !== d.ink || !to.pane !== !d.pane) { this.take(d); this.studies.delete(id); } }
    for (const [id, to] of places) {
      const had = this.studies.get(id);
      if (had) { if (had.pane !== to.pane) { for (const s of had.series) if (s && s.getPane().paneIndex() !== to.pane) s.moveToPane(to.pane); had.pane = to.pane; } continue; }
      const { run, run: { study } } = to.on, drawn: Drawn = { ...to, between: undefined, series: [] }, tone = (ink: Ink) => this.tone(study, ink, to.ink);
      drawn.series = study.lines.map((_, n) => this.add(drawn, n));
      if (study.fill || study.lines.some((l) => l.shift)) {
        const [low, high] = study.fill ?? [], own = [this.wash(tone('first')), this.wash(tone('first'))] as const, cloud = [this.wash(this.inks.up), this.wash(this.inks.down)] as const;
        drawn.between = new Between(() => ({
          low: low === undefined ? [] : run.lines[low]!, high: high === undefined ? [] : run.lines[high]!, shift: low === undefined ? 0 : study.lines[low]!.shift ?? 0, fill: study.lines[low ?? 0]!.shift ? cloud : own,
          lines: study.lines.flatMap((l, n) => (l.shift ? [{ values: run.lines[n]!, shift: l.shift, colour: tone(l.ink) }] : [])),
        }));
        this.anchor.attachPrimitive(drawn.between);
      }
      if (to.pane) for (const price of study.guides ?? []) drawn.series.find((s) => s)?.createPriceLine({ price, color: this.inks.line, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
      this.studies.set(id, drawn);
      this.fill(drawn);
    }
    this.settle();
    if (view) this.chart.timeScale().setVisibleLogicalRange(view);
  }
  private take(d: Drawn): void { if (d.between) this.anchor.detachPrimitive(d.between); for (const s of d.series) if (s) this.chart.removeSeries(s); }
  /** How many panes there is room for under the candles. */
  private room(): number { const high = this.high(); return this.calm || 2 * LOW > high * TWO ? 1 : Math.floor(high * MOST / Math.max(LOW, high * MORE)); }
  /** What the panes have between them, with the lines that part them. */
  private high(): number { return Math.max(1, this.holder.clientHeight - (this.chart.timeScale().height() || 26)); }
  private fits = 1;
  private due = 0;
  /** The height that was last shared out. */
  private shared = 0;
  /** Shares the height out. */
  private settle(): void {
    const panes = this.chart.panes(), under = panes.length - 1;
    this.shared = this.high();
    if (under > 0) {
      const high = this.shared, least = LOW * Math.max(under, Math.min(2, this.fits)) / high, share = Math.min(MOST, Math.max(least, (this.share ?? UNDER) + Math.max(0, under - 2) * MORE)), top = Math.round(high * (1 - share));
      // In pixels, less the line over each pane, so that the candles have the same height to the pixel whether one study is under them or two.
      panes.forEach((p, i) => { p.setStretchFactor(i ? (high - top - under) / under : top); });
    }
    this.watch.disconnect();
    this.watch.observe(this.holder);
    for (const p of panes) { const el = p.getHTMLElement(); if (el) this.watch.observe(el); }
    this.hooks.framed();
  }
  /** Takes note of what the hand did to the line between two panes, so that the next lens keeps it. */
  private heed(): void {
    const all = this.chart.panes().map((p) => p.getHeight()), under = all.length - 1, whole = all.reduce((a, h) => a + h, 0);
    if (under < 1 || !whole) return;
    if (all[0]! / whole < 0.98) this.share = 1 - all[0]! / whole - Math.max(0, under - 2) * MORE;
  }

  /** The names drawn beside this one, each beginning where this one stands at the left edge. */
  compare(all: readonly Versus[]): void {
    for (const v of this.versus) this.chart.removeSeries(v.series);
    this.versus = all.map((of, i) => {
      const ink = this.inks.series[(i + 2) % this.inks.series.length]!, v = { of, theirs: [] as number[], share: 1, ink, series: this.chart.addSeries(LineSeries, { ...QUIET, color: ink, lineWidth: 2 }) };
      v.series.attachPrimitive(new EndLabel(() => { const start = this.bars[Math.max(0, this.left)]?.close ?? NaN, price = v.theirs.at(-1)! * v.share; return { price, text: percent((price / start - 1) * 100), back: ink, ink: this.inks.panel }; }));
      this.follow(v);
      return v;
    });
    this.left = -1;
    this.rebase(this.chart.timeScale().getVisibleLogicalRange());
  }
  /** How far the chart's own name and each other have come since the left edge, at a bar. */
  moved(i: number): { id: string; ink: string; percent: number }[] {
    const start = this.bars[Math.max(0, this.left)]?.close, own = this.bars[i]?.close;
    return this.versus.length && there(start) && there(own) ? [{ id: '', ink: '', percent: (own / start - 1) * 100 }, ...this.versus.map((v) => ({ id: v.of.id, ink: v.ink, percent: (v.theirs[i]! * v.share / start - 1) * 100 }))] : [];
  }

  /** The visitor's trades, one arrow for each side of each bar. */
  mark(fills: readonly Fill[]): void {
    this.fills = fills;
    const seen = new Set<string>(), all = fills.flatMap(({ time, side }) => { const i = this.under(time), key = `${i} ${side}`; if (i < 0 || seen.has(key)) return []; seen.add(key); return [{ i, side }]; }).sort((a, b) => a.i - b.i);
    this.arrows ??= createSeriesMarkers(this.main, []);
    this.arrows.setMarkers(all.map(({ i, side }) => ({ time: at(this.bars[i]!.time), position: side === 'buy' ? 'belowBar' : 'aboveBar', shape: side === 'buy' ? 'arrowUp' : 'arrowDown', color: side === 'buy' ? this.inks.up : this.inks.down })));
  }

  /** Puts the crosshair where another chart has it, or takes it away. */
  point(time: number | undefined, price = 0): void {
    const i = time === undefined ? -1 : this.under(time);
    if (i < 0) { this.chart.clearCrosshairPosition(); this.hooks.see(undefined, undefined, false); return; }
    this.chart.setCrosshairPosition(price, at(this.bars[i]!.time), this.anchor);
    this.hooks.see(i, price, false);
  }
  /** The bar that holds a moment, for a chart whose bars are longer than the one it came from. A trade can be heard of before the bar it began, and until then it stands on the last one. */
  under(time: number): number { return this.bars.length && time >= this.bars[0]!.time ? Math.min(this.bars.length - 1, Math.floor(this.moments.place(time))) : -1; }
  look(from: number, to: number): void { try { this.chart.timeScale().setVisibleRange({ from: at(from), to: at(to) }); } catch { /* None of those dates are on this chart. */ } }
  /** Shows the hour around a moment with the crosshair on it, or goes back to the last bars as wide as they were. A chart of days is left alone, because all of today is one bar of it. */
  glance(time: number | undefined): void {
    const scale = this.chart.timeScale();
    if (time === undefined) { if (this.was === undefined) return; scale.applyOptions({ barSpacing: this.was }); this.was = undefined; scale.scrollToRealTime(); this.point(undefined); return; }
    const i = this.under(time), { step } = this.setting;
    if (i < 0 || step >= 86_400) return;
    this.was ??= scale.options().barSpacing;
    const near = Math.max(20, Math.round(GLANCE / Math.max(step, 60)));
    scale.setVisibleLogicalRange({ from: i - near * 2, to: i + near });
    // The crosshair is placed by where its bar stands, which is known once the new dates are drawn.
    requestAnimationFrame(() => { if (this.was !== undefined) this.point(time, this.bars[this.under(time)]?.close); });
  }
  /** The top of each pane, counted from the top of the chart. */
  tops(): number[] { const top = this.holder.getBoundingClientRect().top; return this.chart.panes().map((p) => (p.getHTMLElement()?.getBoundingClientRect().top ?? top) - top); }
  /** What the corner says of each study that is drawn: its pane, and a line's colour at a bar. */
  drawn(): { on: OnChart; pane: number; ink: (line: number, at: number) => string }[] { return [...this.studies.values()].map((d) => ({ on: d.on, pane: d.pane, ink: (line, i) => { const { ink } = d.on.run.study.lines[line]!; return ink === 'way' || ink === 'candle' ? this.side(d, line, i) ? this.inks.up : this.inks.down : this.tone(d.on.run.study, ink, d.ink); } })); }

  private crossed(m: MouseEventParams): void {
    const i = m.time === undefined ? undefined : this.under(m.time as number), y = m.point?.y;
    this.hooks.see(i === undefined || i < 0 ? undefined : i, i === undefined || y === undefined ? undefined : this.anchor.coordinateToPrice(y) ?? undefined, m.sourceEvent !== undefined);
  }

  /* The bars themselves */

  private draw(): Any {
    const { inks, setting: { type, before } } = this, candle = { priceLineVisible: false, lastValueVisible: false, upColor: inks.up, downColor: inks.down, wickUpColor: inks.up, wickDownColor: inks.down, borderVisible: type === 'Hollow candles' };
    switch (type) {
      case 'Bars': return this.chart.addSeries(BarSeries, { priceLineVisible: false, lastValueVisible: false, upColor: inks.up, downColor: inks.down, thinBars: false }) as Any;
      case 'Line': return this.chart.addSeries(LineSeries, { ...QUIET, crosshairMarkerVisible: true, color: inks.accent, lineWidth: 2 }) as Any;
      case 'Area': return this.chart.addSeries(AreaSeries, { ...QUIET, crosshairMarkerVisible: true, lineColor: inks.accent, topColor: this.wash(inks.accent, 0.3), bottomColor: this.wash(inks.accent, 0), lineWidth: 2 }) as Any;
      case 'Baseline': return this.chart.addSeries(BaselineSeries, { ...QUIET, crosshairMarkerVisible: true, baseValue: { type: 'price', price: before }, topLineColor: inks.up, bottomLineColor: inks.down, topFillColor1: this.wash(inks.up, 0.22), topFillColor2: this.wash(inks.up, 0.02), bottomFillColor1: this.wash(inks.down, 0.02), bottomFillColor2: this.wash(inks.down, 0.22), lineWidth: 2 }) as Any;
      default: return this.chart.addSeries(CandlestickSeries, candle) as Any;
    }
  }
  private redraw(): void { this.arrows = undefined; this.chart.removeSeries(this.main); this.main = this.draw(); this.priced(); this.mark(this.fills); }
  private shape(i: number): object {
    const b = this.bars[i]!, time = at(b.time), { inks } = this;
    switch (this.setting.type) {
      case 'Line': case 'Area': case 'Baseline': return { time, value: b.close };
      case 'Heikin-Ashi': { const { open, close } = this.smooth[i]!; return { time, open, close, high: Math.max(b.high, open, close), low: Math.min(b.low, open, close) }; }
      // Hollow says it closed above its open, and the colour says it closed above the bar before.
      case 'Hollow candles': { const ink = b.close >= (this.bars[i - 1]?.close ?? b.open) ? inks.up : inks.down; return { time, open: b.open, high: b.high, low: b.low, close: b.close, color: b.close > b.open ? 'rgba(0,0,0,0)' : ink, borderColor: ink, wickColor: ink }; }
      default: return { time, open: b.open, high: b.high, low: b.low, close: b.close };
    }
  }
  private soften(i: number): void { const b = this.bars[i]!, was = this.smooth[i - 1]; this.smooth[i] = { open: was ? (was.open + was.close) / 2 : (b.open + b.close) / 2, close: (b.open + b.high + b.low + b.close) / 4 }; }

  /* Studies */

  private tone(study: Study, ink: Ink, from: number): string {
    const { inks } = this, all = inks.series, nth = { first: 0, second: 1, third: 2 }[ink as 'first'];
    return nth !== undefined ? all[(from + nth) % all.length]! : ink === 'soft' ? (study.place === 'price' ? this.wash(all[from % all.length]!, 0.55) : inks.mute) : ink === 'down' ? inks.down : inks.up;
  }
  private wash(colour: string, share = 0.08): string { return colour.replace(/[\d.]+\)$/, `${share})`); }
  private add(d: Drawn, n: number): Any | undefined {
    const { study } = d.on.run, line = study.lines[n]!, color = this.tone(study, line.ink, d.ink), [low, high] = study.span ?? [];
    if (line.shift) return undefined;
    // What is drawn over the candles never moves their scale, so they stand still when it comes and goes.
    const scale = study.place === 'price' ? { autoscaleInfoProvider: () => null } : low === undefined || high === undefined ? {} : { autoscaleInfoProvider: (own: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => { const r = own()?.priceRange; return { priceRange: { minValue: Math.min(low, r?.minValue ?? low), maxValue: Math.max(high, r?.maxValue ?? high) } }; } };
    const priceFormat = { type: 'custom' as const, minMove: study.as === 'shares' ? 1 : 0.01, formatter: this.calm ? () => '' : this.hooks.numbers(study) }, common = { ...QUIET, color, priceFormat, ...scale, ...(d.foot ? { priceScaleId: 'foot' } : {}) };
    const series = line.as === 'bars' || line.as === 'signed' ? this.chart.addSeries(HistogramSeries, { ...common, base: 0 }, d.pane) : this.chart.addSeries(LineSeries, { ...common, lineWidth: this.calm && line.ink === 'first' ? 2 : 1, ...(line.as === 'dots' ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 } : {}) }, d.pane);
    if (d.foot) this.chart.priceScale('foot').applyOptions({ scaleMargins: { top: ROOM.foot, bottom: 0 } });
    else if (d.pane) series.priceScale().applyOptions({ scaleMargins: { top: this.calm ? 0.36 : 0.28, bottom: study.lines.some((l) => l.as === 'bars') ? 0 : 0.08 } });
    return series as Any;
  }
  /** Whether a line's own sign, or its bar, is up. */
  private side(d: Drawn, n: number, i: number): boolean { const { study, lines } = d.on.run, bar = this.bars[i], line = study.lines[n]!, value = lines[n]![i] ?? 0; return !bar || (line.ink === 'candle' ? bar.close >= bar.open : line.as === 'signed' ? value >= 0 : bar.close >= value); }
  private dot(d: Drawn, n: number, i: number): object {
    const { study, lines } = d.on.run, time = at(this.bars[i]!.time), value = lines[n]![i], line = study.lines[n]!, { inks } = this;
    if (!there(value)) return { time };
    if (line.ink !== 'way' && line.ink !== 'candle') return { time, value };
    const up = this.side(d, n, i), full = up ? inks.up : inks.down;
    if (line.ink === 'way') return { time, value, color: full };
    // Volume that is cut short is drawn in full colour, so that it does not pass for what it is not.
    const usual = lines[1]?.[i - 1], top = study.place === 'foot' && there(usual) ? usual * TALL : Infinity;
    return { time, value: Math.min(value, top), color: value > top ? full : up ? inks.upWash : inks.downWash };
  }
  private fill(d: Drawn): void { d.series.forEach((s, n) => { s?.setData(this.bars.map((_, i) => this.dot(d, n, i)) as never); }); }

  /* Other names */

  /** Their price at each of this chart's bars. A minute in which nobody traded keeps the price before it. */
  private follow(v: (typeof this.versus)[number]): void { let j = 0, price = NaN; v.theirs = this.bars.map((b) => { while (j < v.of.bars.length && v.of.bars[j]!.time <= b.time) price = v.of.bars[j++]!.close; return price; }); }
  /** They begin again wherever the left edge goes. Only what is near the dates in view is drawn, because all of it changes with that edge. */
  private rebase(r: LogicalRange | null): void {
    this.clear();
    if (!r || !this.versus.length) return;
    const left = Math.max(0, Math.min(this.bars.length - 1, Math.ceil(r.from))), wide = Math.ceil(r.to - r.from);
    if (left === this.left && Math.min(this.bars.length, Math.ceil(r.to)) <= this.until) return;
    this.left = left;
    this.until = Math.min(this.bars.length, left + 2 * wide);
    const start = this.bars[left]?.close, first = Math.max(0, left - wide);
    for (const v of this.versus) {
      const from = v.theirs[left];
      if (!there(from) || !there(start)) { v.share = NaN; v.series.setData([]); continue; }
      v.share = start / from;
      v.series.setData(this.bars.slice(first, this.until).map((b, i) => { const p = v.theirs[first + i]; return there(p) ? { time: at(b.time), value: p * v.share } : { time: at(b.time) }; }));
    }
  }
  private until = 0;
  /** One of their bars, as it is now. */
  hearOf(id: string, bar: Bar): void {
    const v = this.versus.find((x) => x.of.id === id), i = this.bars.length - 1;
    if (!v) return;
    if (v.of.bars.at(-1)?.time === bar.time) v.of.bars[v.of.bars.length - 1] = bar; else v.of.bars.push(bar);
    if (i < 0 || bar.time > this.bars[i]!.time + this.setting.step) return;
    v.theirs[i] = bar.close;
    if (there(v.share) && this.until >= i) v.series.update({ time: at(this.bars[i]!.time), value: bar.close * v.share });
  }

  /* The scale */

  /** The library would mark a 5 paise tick at eighths of a rupee, so it is told 1 paisa and marks 5, 10, 20 and 50. */
  private priced(): void {
    const { tick } = this.setting, priceFormat = { type: 'custom' as const, minMove: tick === 0.05 ? 0.01 : tick, formatter: this.hooks.rupees, tickmarksFormatter: (all: readonly number[]) => { this.marks = all; return all.map((p) => (this.near(p) ? '' : this.hooks.rupees(p))); } };
    this.anchor.applyOptions({ priceFormat });
    this.main.applyOptions({ priceFormat });
  }
  /** Whether a row of the scale would stand under the last price's own label. */
  private near(p: number): boolean { const last = this.bars[this.bars.length - 1]; if (!last) return false; const a = this.anchor.priceToCoordinate(p), b = this.anchor.priceToCoordinate(last.close); return a !== null && b !== null && Math.abs(a - b) < CLEAR; }
  /** The scale writes its rows only when it moves, so it is asked to again when the last price reaches another of them. */
  private clear(): void { const now = this.marks.filter((p) => this.near(p)).join(); if (now !== this.hidden) { this.hidden = now; this.priced(); } }
}
