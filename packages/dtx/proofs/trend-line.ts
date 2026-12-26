import type { IPrimitivePaneView, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import type { TimeLine } from '../src/chart/bars.ts';

export interface Anchor { time: number; price: number }

/** A line between two moments and prices. It is kept in those terms and not in bars, so it stands still when the interval changes. */
export class TrendLine implements ISeriesPrimitive<Time> {
  readonly ends: [Anchor, Anchor];
  colour: string;
  private at: SeriesAttachedParameter<Time> | undefined;
  private line: TimeLine;
  private points: [{ x: number; y: number }, { x: number; y: number }] | undefined;
  private lit = false;
  private held: 0 | 1 | 'both' | undefined;
  private readonly off = new AbortController();
  private readonly onChange: (() => void) | undefined;

  constructor(ends: [Anchor, Anchor], colour: string, line: TimeLine, onChange?: () => void) { this.ends = ends; this.colour = colour; this.line = line; this.onChange = onChange; }

  /** The chart has other bars now. */
  relay(line: TimeLine): void { this.line = line; this.at?.requestUpdate(); }

  attached(at: SeriesAttachedParameter<Time>): void {
    this.at = at;
    const holder = at.chart.chartElement(), { signal } = this.off;
    holder.addEventListener('pointerdown', (e) => { this.held = this.part(e); if (this.held !== undefined) this.drag(e, holder); }, { signal, capture: true });
    for (const press of ['mousedown', 'touchstart'] as const)
      holder.addEventListener(press, (e) => { if (this.held !== undefined) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { signal, capture: true, passive: false });
    holder.addEventListener('pointermove', (e) => {
      const lit = this.held !== undefined || this.part(e) !== undefined;
      if (lit !== this.lit) { this.lit = lit; at.requestUpdate(); }
    }, { signal });
  }

  detached(): void { this.off.abort(); this.at = undefined; }

  updateAllViews(): void {
    const to = ({ time, price }: Anchor) => ({ x: this.at?.chart.timeScale().logicalToCoordinate(this.line.place(time) as Logical), y: this.at?.series.priceToCoordinate(price) });
    const [a, b] = this.ends.map(to) as [ReturnType<typeof to>, ReturnType<typeof to>];
    this.points = a.x == null || a.y == null || b.x == null || b.y == null ? undefined : [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [{
      zOrder: () => 'normal',
      renderer: () => ({
        draw: (target) => target.useBitmapCoordinateSpace(({ context: c, horizontalPixelRatio: h, verticalPixelRatio: v }) => {
          if (!this.points) return;
          const [a, b] = this.points;
          c.strokeStyle = c.fillStyle = this.colour;
          c.lineWidth = 1.5 * v;
          c.beginPath();
          c.moveTo(a.x * h, a.y * v);
          c.lineTo(b.x * h, b.y * v);
          c.stroke();
          if (this.lit) for (const p of this.points) { c.beginPath(); c.arc(p.x * h, p.y * v, 4 * v, 0, 2 * Math.PI); c.fill(); }
        }),
      }),
    }];
  }

  /** Which part of the line is under the pointer. */
  private part(e: PointerEvent): 0 | 1 | 'both' | undefined {
    if (!this.points || !this.at) return undefined;
    const box = this.at.chart.chartElement().getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, [a, b] = this.points, reach = e.pointerType === 'touch' ? 14 : 6;
    if (Math.hypot(x - a.x, y - a.y) < reach + 2) return 0;
    if (Math.hypot(x - b.x, y - b.y) < reach + 2) return 1;
    const dx = b.x - a.x, dy = b.y - a.y, t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
    return t > 0 && t < 1 && Math.hypot(x - a.x - t * dx, y - a.y - t * dy) < reach ? 'both' : undefined;
  }

  private drag(e: PointerEvent, holder: HTMLElement): void {
    const at = this.at!, box = holder.getBoundingClientRect(), from = { x: e.clientX, y: e.clientY }, were = this.points!.map((p) => ({ ...p })), stop = new AbortController(), { signal } = stop;
    holder.setPointerCapture(e.pointerId);
    holder.addEventListener('pointermove', (m) => {
      const put = (i: 0 | 1, x: number, y: number) => {
        const place = at.chart.timeScale().coordinateToLogical(x), price = at.series.coordinateToPrice(y);
        if (place !== null && price !== null) this.ends[i] = { time: Math.round(this.line.time(place)), price };
      };
      if (this.held === 'both') for (const i of [0, 1] as const) put(i, were[i]!.x + m.clientX - from.x, were[i]!.y + m.clientY - from.y);
      else if (this.held !== undefined) put(this.held, m.clientX - box.left, m.clientY - box.top);
      at.requestUpdate();
    }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) holder.addEventListener(end, () => { stop.abort(); this.held = undefined; this.onChange?.(); }, { signal });
  }
}
