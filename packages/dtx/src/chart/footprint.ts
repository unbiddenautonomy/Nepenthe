import { customSeriesDefaultOptions, type CustomData, type CustomSeriesOptions, type CustomSeriesWhitespaceData, type ICustomSeriesPaneRenderer, type ICustomSeriesPaneView, type PaneRendererCustomData, type Time, type UTCTimestamp } from 'lightweight-charts';
import type { Inks } from './theme.ts';

/** A bar split by price. `sold` is the volume that hit the bid at that price, and `bought` the volume that took the offer. */
export interface FootprintBar extends CustomData<Time> { time: UTCTimestamp; open: number; high: number; low: number; close: number; cells: { price: number; sold: number; bought: number }[] }
export interface FootprintOptions extends CustomSeriesOptions { inks: Inks; step: number }

const short = (n: number): string => (n >= 100_000 ? `${(n / 100_000).toFixed(1)}L` : n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Draws numbers when a bar is wide enough to read them, coloured cells when it is not, and a thin candle when it is narrow. */
export class Footprint implements ICustomSeriesPaneView<Time, FootprintBar, FootprintOptions> {
  private data: PaneRendererCustomData<Time, FootprintBar> | undefined;
  private options: FootprintOptions | undefined;
  private readonly inks: Inks;
  private readonly step: number;

  constructor(inks: Inks, step: number) { this.inks = inks; this.step = step; }

  defaultOptions(): FootprintOptions { return { ...customSeriesDefaultOptions, inks: this.inks, step: this.step } as FootprintOptions; }
  priceValueBuilder(b: FootprintBar): number[] { return [b.high, b.low, b.close]; }
  isWhitespace(b: FootprintBar | CustomSeriesWhitespaceData<Time>): b is CustomSeriesWhitespaceData<Time> { return !('cells' in b); }
  update(data: PaneRendererCustomData<Time, FootprintBar>, options: FootprintOptions): void { this.data = data; this.options = options; }

  renderer(): ICustomSeriesPaneRenderer {
    return {
      draw: (target, toY) => target.useBitmapCoordinateSpace(({ context: c, horizontalPixelRatio: h, verticalPixelRatio: v }) => {
        const { data, options } = this;
        if (!data?.visibleRange || !options) return;
        const { inks, step } = options, half = data.barSpacing * 0.46, words = data.barSpacing > 72;
        c.textBaseline = 'middle';
        c.font = `${10 * v}px ${inks.mono}`;
        for (let i = data.visibleRange.from; i < data.visibleRange.to; i++) {
          const { x, originalData: b } = data.bars[i]!, up = b.close >= b.open, edge = up ? inks.up : inks.down, left = (x - half) * h, wide = 2 * half * h;
          const most = Math.max(1, ...b.cells.map((q) => q.sold + q.bought)), body = Math.max(1, Math.round(2 * h));
          for (const q of b.cells) {
            const top = toY(q.price + step / 2), low = toY(q.price - step / 2);
            if (top === null || low === null) continue;
            const y = top * v, high = Math.max(1, (low - top) * v - v), sum = q.sold + q.bought;
            // One side three times the other, at a price with real volume, is worth an eye.
            const loud = sum > most * 0.35 && Math.max(q.sold, q.bought) > 3 * Math.min(q.sold, q.bought);
            c.fillStyle = q.bought >= q.sold ? inks.upWash : inks.downWash;
            c.globalAlpha = 0.25 + 0.75 * sum / most;
            c.fillRect(left + body * 2, y, wide - body * 2, high);
            c.globalAlpha = 1;
            if (!words || high < 11 * v) continue;
            const mid = left + body * 2 + (wide - body * 2) / 2, at = y + high / 2;
            c.fillStyle = loud && q.sold > q.bought ? inks.down : inks.soft;
            c.textAlign = 'right';
            c.fillText(short(q.sold), mid - 6 * h, at);
            c.fillStyle = loud && q.bought > q.sold ? inks.up : inks.soft;
            c.textAlign = 'left';
            c.fillText(short(q.bought), mid + 6 * h, at);
            if (sum === most) { c.strokeStyle = inks.accent; c.lineWidth = Math.max(1, h); c.strokeRect(left + body * 2, y, wide - body * 2, high); }
          }
          // The candle, as a thin bar on the left edge.
          const [hi, lo, o, cl] = [b.high, b.low, b.open, b.close].map((p) => (toY(p) ?? 0) * v) as [number, number, number, number];
          c.fillStyle = edge;
          c.fillRect(left + body / 2 - h / 2, hi, Math.max(1, h), lo - hi);
          c.fillRect(left, Math.min(o, cl), body, Math.max(v, Math.abs(cl - o)));
        }
      }),
    };
  }
}
