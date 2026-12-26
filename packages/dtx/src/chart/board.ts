/** What a visitor draws on a chart: eight tools, put down with a drag or with a press at each place, then picked up, moved, locked and taken away. */
import type { IPrimitivePaneView, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import { planned, TOOL, type Aid, type Anchor, type Drawing, type Tool } from '../desk/charts.ts';
import type { ChartView } from './view.ts';
import type { Inks } from './theme.ts';

interface Spot { x: number; y: number }
interface Shape { lines: [Spot, Spot][]; handles: Spot[]; /** What a hand can hold besides its lines. */ plate?: { x: number; y: number; w: number; h: number } }
export interface BoardHooks {
  /** Something was drawn, moved or taken away. `run` joins the steps of one drag. */
  changed(all: Drawing[], what: string, run: boolean): void;
  picked(id: string | undefined): void;
  /** A tool has done its work. */
  drawn(d: Drawing): void;
  /** The nearest price the exchange would take, in paise. */
  snap(price: number): number;
  rupees(n: number): string;
}
/** Shares of the way back that a Fibonacci drawing marks. */
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const REACH = { mouse: 5, touch: 16 }, PULL = 14, MOVED = 6;
let made = 0;
const freshId = () => `d${Date.now().toString(36)}-${++made}`;
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
function fromLine(p: Spot, [a, b]: [Spot, Spot]): number { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return apart(p, { x: a.x + t * dx, y: a.y + t * dy }); }

export class Board implements ISeriesPrimitive<Time> {
  tool: Tool | undefined;
  aids: readonly Aid[] = [];
  chosen: string | undefined;
  inks: Inks;
  private all: readonly Drawing[] = [];
  /** The one being put down: its places so far, the last of which follows the hand. */
  private pending: { of: Tool; at: Anchor[]; pressed: boolean } | undefined;
  private over: string | undefined;
  /** A drawing under a finger that has not said yet whether it means to move the chart. */
  private tap: { id: string | undefined; from: Spot } | undefined;
  private held: { id: string; part: number | 'all'; from: Spot; were: Spot[]; moved: boolean } | undefined;
  private at: SeriesAttachedParameter<Time> | undefined;
  private readonly view: ChartView;
  private readonly hooks: BoardHooks;
  private readonly off = new AbortController();

  constructor(view: ChartView, inks: Inks, hooks: BoardHooks) { this.view = view; this.inks = inks; this.hooks = hooks; }

  attached(at: SeriesAttachedParameter<Time>): void {
    this.at = at;
    at.requestUpdate();
    const holder = at.chart.chartElement(), { signal } = this.off;
    // An order line answers first, in the capture phase, and says so by keeping the press.
    holder.addEventListener('pointerdown', (e) => { this.press(e); }, { signal });
    holder.addEventListener('pointermove', (e) => { this.move(e); }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) holder.addEventListener(end, (e) => { this.lift(e); }, { signal });
    for (const press of ['mousedown', 'touchstart'] as const) holder.addEventListener(press, (e) => { if (this.held || this.pending || this.tool) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { signal, capture: true, passive: false });
  }
  detached(): void { this.off.abort(); this.at = undefined; }

  set(all: readonly Drawing[]): void { this.all = all; if (this.chosen && !all.some((d) => d.id === this.chosen)) this.choose(undefined); this.at?.requestUpdate(); }
  take(tool: Tool | undefined): void { this.tool = tool; this.pending = undefined; this.sign('tool', !!tool); this.at?.requestUpdate(); }
  /** The page's own style says which cursor goes with each. */
  private sign(what: 'tool' | 'over', on: boolean): void { this.at?.chart.chartElement().toggleAttribute(`data-${what}`, on); }
  choose(id: string | undefined): void { if (id === this.chosen) return; this.chosen = id; this.hooks.picked(id); this.at?.requestUpdate(); }
  paint(): void { this.at?.requestUpdate(); }
  /** Delete takes the chosen drawing away, arrows move it, and Escape lets go. Says whether the key was used. */
  key(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') { if (this.pending) { this.pending = undefined; this.paint(); return true; } if (this.chosen) { this.choose(undefined); return true; } return false; }
    const d = this.all.find((x) => x.id === this.chosen), way = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { this.remove(d.id); return true; }
    if (!way || this.fixed(d)) return false;
    const step = this.hooks.snap(d.at[0]!.price * 1.0001 + 5) - this.hooks.snap(d.at[0]!.price);
    this.put({ ...d, at: d.at.map((a) => ({ time: way[0] ? this.view.moments.time(this.view.moments.place(a.time) + way[0]!) : a.time, price: a.price - way[1]! * Math.max(5, step) })) }, 'moved a drawing', true);
    return true;
  }
  remove(id: string): void { const d = this.all.find((x) => x.id === id); if (d) this.hooks.changed(this.all.filter((x) => x.id !== id), `took away ${article(TOOL[d.of].name)}`, false); }
  change(id: string, to: Partial<Drawing>, what: string): void { const d = this.all.find((x) => x.id === id); if (d) this.put({ ...d, ...to }, what, false); }

  private put(d: Drawing, what: string, run: boolean): void { this.hooks.changed(this.all.map((x) => (x.id === d.id ? d : x)), what, run); }
  private fixed(d: Drawing): boolean { return !!d.locked || this.aids.includes('locked'); }

  /* Between the screen and the market */

  private spot(e: PointerEvent): Spot | undefined {
    const chart = this.at?.chart, box = chart?.chartElement().getBoundingClientRect();
    if (!chart || !box) return undefined;
    const x = e.clientX - box.left, y = e.clientY - box.top, { width, height } = chart.paneSize(0);
    return x <= width && y <= height ? { x, y } : undefined;
  }
  private toSpot(a: Anchor): Spot | undefined { const x = this.at?.chart.timeScale().logicalToCoordinate(this.view.moments.place(a.time) as Logical), y = this.at?.series.priceToCoordinate(a.price / 100); return x == null || y == null ? undefined : { x, y }; }
  private toAnchor({ x, y }: Spot, whole: boolean): Anchor | undefined {
    const scale = this.at!.chart.timeScale(), a = scale.logicalToCoordinate(0 as Logical), b = scale.logicalToCoordinate(1000 as Logical), price = this.at!.series.coordinateToPrice(y);
    if (a === null || b === null || price === null) return undefined;
    const place = (x - a) / ((b - a) / 1000), bar = Math.round(place), under = this.view.bars[bar];
    let paise = price * 100;
    if (whole) {
      paise = this.hooks.snap(paise);
      // A magnet takes the open, the high, the low or the close of the bar when the hand is near it.
      if (this.aids.includes('magnet') && under) for (const p of [under.open, under.close, under.high, under.low]) { const at = this.at!.series.priceToCoordinate(p); if (at !== null && Math.abs(at - y) < PULL) paise = Math.round(p * 100); }
    }
    return { time: this.view.moments.time(whole ? bar : place), price: paise };
  }

  /* The hand */

  private press(e: PointerEvent): void {
    if (e.button !== 0 || e.defaultPrevented || !this.at) return;
    const p = this.spot(e);
    if (!p) return;
    const holder = this.at.chart.chartElement();
    if (this.tool) {
      const a = this.toAnchor(p, true);
      if (!a) return;
      e.preventDefault();
      holder.setPointerCapture(e.pointerId);
      if (!this.pending) { this.pending = { of: this.tool, at: [a, a], pressed: true }; if (TOOL[this.tool].points === 1) this.finish(); }
      else { this.pending.at[this.pending.at.length - 1] = a; this.pending.pressed = true; this.next(); }
      this.paint();
      return;
    }
    const finger = e.pointerType !== 'mouse', found = this.find(p, finger ? REACH.touch : REACH.mouse);
    // The first touch only picks a drawing. A finger that goes on moves the chart, and a drawing only once it is picked.
    if (finger && found?.d.id !== this.chosen) { this.tap = { id: found?.d.id, from: p }; return; }
    this.choose(found?.d.id);
    if (!found) return;
    e.preventDefault();
    if (this.fixed(found.d)) return;
    this.held = { id: found.d.id, part: found.part, from: p, were: found.d.at.map((a) => this.toSpot(a) ?? p), moved: false };
    holder.setPointerCapture(e.pointerId);
  }
  private move(e: PointerEvent): void {
    const p = this.spot(e);
    if (!p || !this.at) return;
    if (this.pending) { const a = this.toAnchor(p, true); if (a) { this.pending.at[this.pending.at.length - 1] = a; this.paint(); } return; }
    const { held } = this;
    if (held) {
      if (!held.moved && apart(p, held.from) < 2) return;
      const d = this.all.find((x) => x.id === held.id), dx = p.x - held.from.x, dy = p.y - held.from.y;
      if (!d) return;
      const at = d.at.map((a, i) => (held.part === 'all' ? this.toAnchor({ x: held.were[i]!.x + dx, y: held.were[i]!.y + dy }, false) : held.part === i ? this.toAnchor(p, true) : a) ?? a);
      this.put({ ...d, at }, `moved ${article(TOOL[d.of].name)}`, held.moved);
      held.moved = true;
      return;
    }
    if (e.buttons || this.tool) return;
    const over = this.find(p, REACH.mouse)?.d.id;
    if (over !== this.over) { this.over = over; this.sign('over', !!over); this.paint(); }
  }
  private lift(e: PointerEvent): void {
    const { pending, tap } = this, p = this.spot(e);
    this.held = this.tap = undefined;
    if (tap && p && e.type === 'pointerup' && apart(p, tap.from) < MOVED) this.choose(tap.id);
    if (!pending?.pressed) return;
    pending.pressed = false;
    const from = this.toSpot(pending.at.at(-2)!);
    // A drag puts down both ends. A press puts down one, and the next follows the hand until it is pressed again.
    if (p && from && apart(p, from) > MOVED) this.next();
  }
  /** Fixes the place that follows the hand, and goes on to the next or ends. */
  private next(): void { const { pending } = this; if (!pending) return; if (pending.at.length >= TOOL[pending.of].points) this.finish(); else { pending.at.push(pending.at.at(-1)!); this.paint(); } }
  private finish(): void {
    const { pending } = this;
    this.pending = undefined;
    if (!pending) return;
    const { points } = TOOL[pending.of], at = pending.at.slice(0, points), [a, b] = at as [Anchor, Anchor?];
    // Two ends on one spot are a slip of the hand.
    if (b && a.time === b.time && a.price === b.price) { this.paint(); return; }
    const d: Drawing = { id: freshId(), of: pending.of, at: pending.of === 'plan' ? planned(a, b!) : at };
    this.hooks.changed([...this.all, d], `drew ${article(TOOL[d.of].name)}`, false);
    this.hooks.drawn(d);
    this.choose(d.id);
  }
  /** The drawing under a place, the newest first, and which part of it. */
  private find(p: Spot, reach: number): { d: Drawing; part: number | 'all' } | undefined {
    if (this.aids.includes('hidden')) return undefined;
    for (const d of this.all.toReversed()) {
      const s = this.shape(d.of, d.at, d.words);
      if (!s) continue;
      const handle = s.handles.findIndex((h) => apart(h, p) < reach + 3);
      if (handle >= 0 && (d.id === this.chosen || d.of !== 'note')) return { d, part: handle };
      if (s.lines.some((l) => fromLine(p, l) < reach) || (s.plate && p.x >= s.plate.x && p.x <= s.plate.x + s.plate.w && p.y >= s.plate.y && p.y <= s.plate.y + s.plate.h)) return { d, part: 'all' };
    }
    return undefined;
  }

  /* The picture */

  private shape(of: Tool, at: readonly Anchor[], words?: string): Shape | undefined {
    const spots = at.map((a) => this.toSpot(a));
    if (spots.some((s) => !s)) return undefined;
    const [a, b, c] = spots as [Spot, Spot, Spot], wide = this.at!.chart.paneSize(0).width, flat = (y: number, from: number, to: number): [Spot, Spot] => [{ x: from, y }, { x: to, y }];
    switch (of) {
      case 'trend': return { lines: [[a, b]], handles: [a, b] };
      case 'level': return { lines: [flat(a.y, 0, wide)], handles: [{ x: wide - 60, y: a.y }] };
      case 'channel': { if (!c) return { lines: [[a, b]], handles: [a, b] }; const up = c.y - (a.y + (b.x === a.x ? 0 : (c.x - a.x) / (b.x - a.x)) * (b.y - a.y)), move = (s: Spot) => ({ x: s.x, y: s.y + up }); return { lines: [[a, b], [move(a), move(b)]], handles: [a, b, c] }; }
      case 'fib': { const from = Math.min(a.x, b.x), to = Math.max(a.x, b.x, from + 60); return { lines: FIB.map((f) => flat(b.y + f * (a.y - b.y), from, to)), handles: [a, b] }; }
      case 'plan': { const from = a.x, to = Math.max(b.x, c?.x ?? 0, a.x + 40); return { lines: [flat(a.y, from, to), flat(b.y, from, to), ...(c ? [flat(c.y, from, to)] : [])], handles: [{ x: from, y: a.y }, { x: to, y: b.y }, ...(c ? [{ x: to, y: c.y }] : [])] }; }
      case 'note': return { lines: [], handles: [a], plate: { x: a.x + 6, y: a.y - 11, w: 12 + (words || 'Note').length * 6.6, h: 22 } };
      default: return { lines: [flat(a.y, a.x, b.x), flat(b.y, a.x, b.x), [a, { x: a.x, y: b.y }], [{ x: b.x, y: a.y }, b]], handles: [a, b] };
    }
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [{ zOrder: () => 'top', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context: c }) => {
      if (!this.aids.includes('hidden')) for (const d of this.all) this.draw(c, d.of, d.at, d.id, d.words);
      if (this.pending) this.draw(c, this.pending.of, this.pending.of === 'plan' ? planned(this.pending.at[0]!, this.pending.at[1]!) : this.pending.at, undefined);
    }) }) }];
  }
  private draw(c: CanvasRenderingContext2D, of: Tool, at: readonly Anchor[], id: string | undefined, words?: string): void {
    const s = this.shape(of, at, words), { inks } = this;
    if (!s) return;
    const lit = !id || id === this.chosen || id === this.over, ink = !id || id === this.chosen ? inks.accent : inks.ink, [a, b] = s.handles as [Spot, Spot], wash = (colour: string, share: number) => colour.replace(/[\d.]+\)$/, `${share})`);
    const area = (from: Spot, to: Spot, colour: string) => { c.fillStyle = colour; c.fillRect(Math.min(from.x, to.x), Math.min(from.y, to.y), Math.abs(to.x - from.x), Math.abs(to.y - from.y)); };
    const say = (text: string, x: number, y: number, colour = ink, side: CanvasTextAlign = 'left') => { c.font = `500 11px ${inks.mono}`; c.textAlign = side; c.textBaseline = 'middle'; c.fillStyle = colour; c.fillText(text, x, y); };
    const plate = (text: string, x: number, y: number, back: string, fore: string) => { c.font = `500 11px ${inks.mono}`; const w = c.measureText(text).width + 12; c.fillStyle = back; c.beginPath(); c.roundRect(x - w / 2, y - 10, w, 20, 4); c.fill(); say(text, x, y, fore, 'center'); };
    const rupees = (p: number) => this.hooks.rupees(p / 100), money = (n: number) => `${n < 0 ? '−' : '+'}${rupees(Math.abs(n))}`;
    c.strokeStyle = ink;
    c.lineWidth = 1.5;
    c.setLineDash([]);
    if (of === 'box') area(a, b, wash(ink, 0.07));
    if (of === 'channel' && s.lines[1]) { const [p, q] = s.lines[0]!, [r, t] = s.lines[1]; c.fillStyle = wash(ink, 0.06); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.lineTo(t.x, t.y); c.lineTo(r.x, r.y); c.fill(); }
    if (of === 'measure') { const up = at[1]!.price >= at[0]!.price; c.strokeStyle = up ? inks.up : inks.down; area(a, b, wash(up ? inks.up : inks.down, 0.12)); }
    if (of === 'plan' && s.lines[2]) { const [entry, stop, target] = s.lines; area(entry![0], stop![1], wash(inks.down, 0.12)); area(entry![0], target![1], wash(inks.up, 0.12)); }
    s.lines.forEach((l, i) => {
      if (of === 'plan') c.strokeStyle = i === 1 ? inks.down : i === 2 ? inks.up : ink;
      if (of === 'fib') c.globalAlpha = i === 0 || i === FIB.length - 1 ? 1 : 0.6;
      c.beginPath(); c.moveTo(l[0].x, l[0].y); c.lineTo(l[1].x, l[1].y); c.stroke();
      c.globalAlpha = 1;
    });
    if (of === 'level') say(rupees(at[0]!.price), this.at!.chart.paneSize(0).width - 8, a.y - 9, ink, 'right');
    if (of === 'fib') FIB.forEach((f, i) => { const [p] = s.lines[i]!; say(`${(f * 100).toFixed(1).replace('.0', '')}%  ${rupees(at[1]!.price + f * (at[0]!.price - at[1]!.price))}`, p.x + 4, p.y - 7, inks.soft); });
    if (of === 'measure') { const by = at[1]!.price - at[0]!.price, bars = Math.round(this.view.moments.place(at[1]!.time) - this.view.moments.place(at[0]!.time)), up = by >= 0; plate(`${money(by)}  ${(by / at[0]!.price * 100).toFixed(2).replace('-', '−')}%  ${Math.abs(bars)} bar${Math.abs(bars) === 1 ? '' : 's'}`, (a.x + b.x) / 2, b.y + (up ? -16 : 16), up ? inks.up : inks.down, inks.panel); }
    if (of === 'plan' && at[2]) { const risk = Math.abs(at[0]!.price - at[1]!.price), gain = Math.abs(at[2].price - at[0]!.price), [entry, , target] = s.lines; plate(`Risk ${rupees(risk)}, reward ${rupees(gain)}, ${(gain / (risk || 1)).toFixed(1)} to 1`, (entry![0].x + entry![1].x) / 2, target![0].y + (target![0].y < entry![0].y ? -14 : 14), inks.ink, inks.panel); }
    if (of === 'note') { const { x, y, h } = s.plate!; c.font = `500 11px ${inks.mono}`; const text = words || 'Note', w = c.measureText(text).width + 12; c.fillStyle = inks.panel; c.strokeStyle = ink; c.lineWidth = 1; c.beginPath(); c.roundRect(x + 0.5, y + 0.5, w, h - 1, 4); c.fill(); c.stroke(); say(text, x + 6, y + h / 2, inks.ink); c.fillStyle = ink; c.beginPath(); c.arc(a.x, a.y, 2.5, 0, 7); c.fill(); }
    if (lit && of !== 'note') for (const h of s.handles) { c.beginPath(); c.arc(h.x, h.y, 4, 0, 7); c.fillStyle = inks.panel; c.fill(); c.strokeStyle = inks.accent; c.lineWidth = 1.5; c.stroke(); }
  }
}
const article = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name === 'Plan a trade' ? 'plan' : name === 'Fibonacci' ? 'Fibonacci drawing' : name === 'Measure' ? 'measurement' : name.toLowerCase()}`;
