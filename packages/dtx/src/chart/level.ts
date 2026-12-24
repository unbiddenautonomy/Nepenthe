import type { IPrimitivePaneView, ISeriesPrimitive, ISeriesPrimitiveAxisView, SeriesAttachedParameter, Time } from 'lightweight-charts';

export interface LevelLook { colour: string; onColour: string; dash?: number[] }

/** Pixels from the edge of the pane that a tag never crosses. */
const EDGE = 12;

/**
 * A line across the chart at one price: an order, a stop, a target or a position. Its tag is an ordinary element
 * from the page, so the same chip that stands in the ticket and the blotter rides on the line. A level with
 * `onMove` can be dragged by its tag or its line, and moved with the arrow keys.
 */
export class Level implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | undefined;
  private y: number | null = null;
  private held = false;
  private price: number;
  private look: LevelLook;
  private readonly tag: HTMLElement;
  private readonly tick: number;
  private readonly onMove: ((price: number, done: boolean) => void) | undefined;
  private readonly off = new AbortController();

  constructor(price: number, look: LevelLook, tag: HTMLElement, tick: number, onMove?: (price: number, done: boolean) => void) {
    this.price = price;
    this.look = look;
    this.tag = tag;
    this.tick = tick;
    this.onMove = onMove;
  }

  attached(at: SeriesAttachedParameter<Time>): void {
    this.at = at;
    const { tag } = this, { signal } = this.off, holder = at.chart.chartElement();
    // The library leaves its element unplaced, and the tag is placed against it.
    holder.style.position = 'relative';
    tag.style.position = 'absolute';
    tag.style.top = '0';
    tag.style.willChange = 'transform';
    // Above the chart's own canvases, which carry a z-index of 1 and 2.
    tag.style.zIndex = '3';
    holder.append(tag);
    if (!this.onMove) return;
    tag.tabIndex = 0;
    tag.setAttribute('role', 'slider');
    tag.style.touchAction = 'none';
    tag.addEventListener('keydown', (e) => {
      const steps = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (!steps) return;
      e.preventDefault();
      this.move(this.price + steps * this.tick, true);
    }, { signal });
    tag.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('button')) this.grab(e, tag); }, { signal });
    // The line itself is only pixels, so a press near it is caught here, before the chart takes it for a pan.
    holder.addEventListener('pointerdown', (e) => { if (this.near(e)) this.grab(e, holder); }, { signal, capture: true });
    for (const press of ['mousedown', 'touchstart'] as const)
      holder.addEventListener(press, (e) => { if (this.held) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { signal, capture: true, passive: false });
    holder.addEventListener('pointermove', (e) => { if (!this.held && e.buttons === 0) holder.style.cursor = this.near(e) ? 'ns-resize' : holder.dataset['cursor'] ?? ''; }, { signal });
  }

  detached(): void { this.off.abort(); this.tag.remove(); this.at = undefined; }

  /** Puts the level at a price from outside, or changes how it looks. */
  set(price: number, look = this.look): void { this.price = price; this.look = look; this.at?.requestUpdate(); }

  updateAllViews(): void {
    this.y = this.at?.series.priceToCoordinate(this.price) ?? null;
    const high = this.at?.chart.paneSize(0).height ?? 0, y = this.y ?? -1, edge = y < EDGE ? 'above' : y > high - EDGE ? 'below' : '';
    // A price off the chart keeps its tag, which waits at the edge and says which way the price is.
    if (this.tag.dataset['edge'] !== edge) this.tag.dataset['edge'] = edge;
    this.tag.style.transform = `translateY(calc(${Math.round(Math.max(EDGE, Math.min(high - EDGE, y)))}px - 50%))`;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [{
      zOrder: () => 'top',
      renderer: () => ({
        draw: (target) => target.useBitmapCoordinateSpace(({ context: c, bitmapSize, verticalPixelRatio: v }) => {
          if (this.y === null) return;
          const wide = Math.max(1, Math.floor(v)) * (this.held ? 2 : 1), y = Math.round(this.y * v) - (wide % 2) / 2;
          c.strokeStyle = this.look.colour;
          c.lineWidth = wide;
          c.setLineDash((this.look.dash ?? []).map((d) => d * v));
          c.beginPath();
          c.moveTo(0, y);
          c.lineTo(bitmapSize.width, y);
          c.stroke();
          c.setLineDash([]);
        }),
      }),
    }];
  }

  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] {
    return [{
      coordinate: () => this.y ?? -100, text: () => this.at?.series.priceFormatter().format(this.price) ?? '',
      textColor: () => this.look.onColour, backColor: () => this.look.colour, visible: () => this.y !== null,
    }];
  }

  private near(e: PointerEvent): boolean {
    const holder = this.at?.chart.chartElement();
    if (!holder || this.y === null) return false;
    const box = holder.getBoundingClientRect(), pane = this.at!.chart.paneSize(0);
    return e.clientX - box.left < pane.width && Math.abs(e.clientY - box.top - this.y) <= (e.pointerType === 'touch' ? 12 : 4);
  }

  private grab(e: PointerEvent, on: HTMLElement): void {
    if (e.button !== 0 || this.held) return;
    e.preventDefault();
    this.held = true;
    const box = this.at!.chart.chartElement().getBoundingClientRect(), slip = e.clientY - box.top - this.y!, stop = new AbortController(), { signal } = stop;
    on.setPointerCapture(e.pointerId);
    on.addEventListener('pointermove', (m) => {
      const price = this.at?.series.coordinateToPrice(m.clientY - box.top - slip);
      if (price !== null && price !== undefined) this.move(price, false);
    }, { signal });
    for (const end of ['pointerup', 'pointercancel'] as const) on.addEventListener(end, () => { stop.abort(); this.held = false; this.move(this.price, true); }, { signal });
  }

  private move(price: number, done: boolean): void {
    // The tick is given in rupees, so the count of ticks is rounded and the result is cut back to whole paise.
    const next = Math.round(Math.round(price / this.tick) * this.tick * 100) / 100;
    if (next === this.price && !done) return;
    this.price = next;
    this.tag.ariaValueNow = String(next);
    this.at?.requestUpdate();
    this.onMove?.(next, done);
  }
}
