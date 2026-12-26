import type { ChartOptions, CandlestickSeriesPartialOptions, DeepPartial } from 'lightweight-charts';

/** The colours a canvas needs, read from the page's tokens. A canvas cannot use a CSS variable itself. */
export interface Inks {
  panel: string; ink: string; soft: string; mute: string; line: string; grid: string; accent: string; onAccent: string; up: string; down: string; upWash: string; downWash: string;
  /** The colours of the studies on one chart, in the order they are given out. */
  series: readonly string[];
  sans: string; mono: string;
}

const probe = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true })!; })();
/** Any CSS colour as rgba(), which is the only form the chart library is sure to read. */
function plain(colour: string): string {
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = colour;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  return `rgba(${r},${g},${b},${(a! / 255).toFixed(3)})`;
}

export function readInks(at: Element): Inks {
  const style = getComputedStyle(at), holder = document.createElement('i');
  holder.style.display = 'none';
  at.append(holder);
  const colour = (value: string) => { holder.style.color = value; return plain(getComputedStyle(holder).color); };
  const inks = {
    panel: colour('var(--pan)'), ink: colour('var(--fg)'), soft: colour('var(--soft)'), mute: colour('var(--mute)'), line: colour('var(--line)'),
    grid: colour('var(--grid)'), accent: colour('var(--acc)'), onAccent: colour('var(--acc-ink)'), up: colour('var(--up)'), down: colour('var(--down)'),
    upWash: colour('var(--up-wash)'), downWash: colour('var(--down-wash)'), series: [1, 2, 3, 4, 5, 6].map((n) => colour(`var(--s${n})`)), sans: style.getPropertyValue('--sans'), mono: style.getPropertyValue('--mono'),
  };
  holder.remove();
  return inks;
}

export const chartLook = (i: Inks): DeepPartial<ChartOptions> => ({
  layout: {
    background: { color: 'transparent' }, textColor: i.mute, fontFamily: i.mono, fontSize: 11, attributionLogo: true,
    panes: { separatorColor: i.line, separatorHoverColor: i.grid, enableResize: true },
  },
  grid: { vertLines: { color: i.grid }, horzLines: { color: i.grid } },
  crosshair: { mode: 0, vertLine: { color: i.mute, width: 1, style: 3, labelBackgroundColor: i.ink }, horzLine: { color: i.mute, width: 1, style: 3, labelBackgroundColor: i.ink } },
  rightPriceScale: { borderColor: i.line, entireTextOnly: true, scaleMargins: { top: 0.08, bottom: 0.06 } },
  timeScale: { borderColor: i.line, timeVisible: true, secondsVisible: false, rightOffset: 12 },
});

export const candleLook = (i: Inks): CandlestickSeriesPartialOptions => ({
  upColor: i.up, downColor: i.down, wickUpColor: i.up, wickDownColor: i.down, borderVisible: false, priceLineColor: i.mute, priceLineStyle: 1,
});
