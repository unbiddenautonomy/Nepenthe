import type { IPrimitivePaneView, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';
import type { TimeLine } from './bars.ts';
import type { Inks } from './theme.ts';

/** Something that happened at a moment: a headline, a result or an expiry. A hairline down the chart, with its words at the foot where no candle is. */
export class Flag implements ISeriesPrimitive<Time> {
  private at: SeriesAttachedParameter<Time> | undefined;
  private x: number | null = null;
  private readonly time: number;
  private readonly words: string;
  private readonly inks: Inks;
  private readonly line: TimeLine;
  /** How far above the foot of the pane the words stand, as a share of its height. It clears the volume bars. */
  private readonly foot = 0.14;

  constructor(time: number, words: string, inks: Inks, line: TimeLine) { this.time = time; this.words = words; this.inks = inks; this.line = line; }

  attached(at: SeriesAttachedParameter<Time>): void { this.at = at; }
  detached(): void { this.at = undefined; }
  updateAllViews(): void { this.x = this.at?.chart.timeScale().logicalToCoordinate(this.line.place(this.time) as Logical) ?? null; }

  paneViews(): readonly IPrimitivePaneView[] {
    return [{
      zOrder: () => 'bottom',
      renderer: () => ({
        draw: (target) => target.useBitmapCoordinateSpace(({ context: c, bitmapSize, horizontalPixelRatio: h, verticalPixelRatio: v }) => {
          if (this.x === null) return;
          const { inks } = this, x = Math.round(this.x * h) + 0.5, y = bitmapSize.height * (1 - this.foot) - 10 * v;
          c.strokeStyle = c.fillStyle = inks.accent;
          c.lineWidth = Math.max(1, Math.floor(h));
          c.globalAlpha = 0.5;
          c.setLineDash([2 * v, 3 * v]);
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, bitmapSize.height);
          c.stroke();
          c.setLineDash([]);
          c.globalAlpha = 1;
          c.beginPath();
          c.arc(x, y, 3.5 * v, 0, 2 * Math.PI);
          c.fill();
          c.font = `500 ${11 * v}px ${inks.sans}`;
          c.textBaseline = 'middle';
          c.fillText(this.words, x + 8 * h, y);
        }),
      }),
    }];
  }
}
