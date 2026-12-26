import type { IPrimitivePaneView, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';

export interface Strands {
  /** The two sides of the band, a number for each bar. */
  low: readonly number[]; high: readonly number[]; shift: number;
  /** While the high side is above, and while it is below. */
  fill: readonly [string, string];
  /** Lines that stand some bars ahead of their own, or behind, where the library has no place for them. */
  lines: readonly { values: readonly number[]; shift: number; colour: string }[];
}

/** Fills the room between two lines of a study, and draws those lines that do not stand on their own bars. */
export class Between implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | undefined;
  private readonly strands: () => Strands;
  constructor(strands: () => Strands) { this.strands = strands; }
  attached(at: SeriesAttachedParameter<Time>): void { this.at = at; }
  detached(): void { this.at = undefined; }

  paneViews(): readonly IPrimitivePaneView[] {
    return [{ zOrder: () => 'bottom', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context: c }) => { this.draw(c); }) }) }];
  }

  private draw(c: CanvasRenderingContext2D): void {
    const at = this.at, view = at?.chart.timeScale().getVisibleLogicalRange();
    if (!at || !view) return;
    const { low, high, shift, fill, lines } = this.strands(), scale = at.chart.timeScale(), x = (i: number) => scale.logicalToCoordinate(i as Logical), y = (v: number | undefined) => (v === undefined || v !== v ? null : at.series.priceToCoordinate(v));
    const first = Math.floor(view.from) - 1, last = Math.ceil(view.to) + 1;
    let run: { x: number; a: number; b: number }[] = [], up = true;
    const flush = () => {
      if (run.length > 1) { c.beginPath(); run.forEach((p, i) => { if (i) c.lineTo(p.x, p.a); else c.moveTo(p.x, p.a); }); for (let i = run.length - 1; i >= 0; i--) c.lineTo(run[i]!.x, run[i]!.b); c.closePath(); c.fillStyle = fill[up ? 0 : 1]; c.fill(); }
      run = [];
    };
    for (let i = first; i <= last; i++) {
      const l = low[i - shift], h = high[i - shift], px = x(i), a = y(l), b = y(h);
      if (px === null || a === null || b === null) { flush(); continue; }
      const now = h! >= l!;
      if (now !== up) { const end = run.at(-1); flush(); up = now; if (end) run.push(end); }
      run.push({ x: px, a, b });
    }
    flush();
    for (const { values, shift: by, colour } of lines) {
      let on = false;
      c.beginPath();
      for (let i = first; i <= last; i++) { const px = x(i), py = y(values[i - by]); if (px === null || py === null) { on = false; continue; } if (on) c.lineTo(px, py); else c.moveTo(px, py); on = true; }
      c.strokeStyle = colour;
      c.lineWidth = 1;
      c.stroke();
    }
  }
}
