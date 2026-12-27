/** A city's forecast as six strips that share one time: temperature, rain, wind, humidity, cloud and pressure. */
import { LAST, SIX, startOf, valueAt, type Forecast, type Model, type Shown } from '../core/weather.ts';
import { HOUR } from '../core/weather.ts';
import { html, say, svg } from './make.ts';
import { date, num, weekday } from './words.ts';

interface Strip { field: Shown; name: string; height: number; places: number; unit: string; low?: number; high?: number; least: number }
const STRIPS: readonly Strip[] = [
  { field: 'temperature', name: 'Temperature', height: 132, places: 1, unit: '°', least: 6 },
  { field: 'rain', name: 'Rain', height: 78, places: 1, unit: ' mm', least: 4 },
  { field: 'wind', name: 'Wind', height: 84, places: 0, unit: ' km/h', low: 0, least: 10 },
  { field: 'humidity', name: 'Humidity', height: 54, places: 0, unit: '%', low: 0, high: 100, least: 100 },
  { field: 'cloud', name: 'Cloud', height: 54, places: 0, unit: '%', low: 0, high: 100, least: 100 },
  { field: 'pressure', name: 'Air pressure', height: 54, places: 0, unit: ' hPa', least: 4 },
];
/** Physics is drawn first, so that the AI model's line lies on top. */
const MODELS: readonly Model[] = ['physics', 'ai'];
const MIDNIGHT = 18.5;   // hours from 5:30 AM to the first midnight in India

export interface Ours { hour: number; temp: number; half: number | null }
export interface Shows { city: number; name: string; from: number; to: number; ours: readonly Ours[]; bet: { hour: number; temp: number } | null }
type Point = readonly [hour: number, value: number];

export class Charts {
  readonly #root: HTMLElement; readonly #forecast: Forecast; readonly #parts: { strip: Strip; drawing: SVGSVGElement; values: Record<Model, HTMLElement>; line: SVGLineElement }[];
  #shows: Shows | null = null; #hour = 0; #width = 0;

  constructor(root: HTMLElement, forecast: Forecast, moved: (hour: number) => void) {
    this.#root = root; this.#forecast = forecast;
    this.#parts = STRIPS.map((strip) => {
      const values = { physics: html('b', { class: 'physics' }), ai: html('b', { class: 'ai' }) }, drawing = svg('svg', { height: strip.height, role: 'img', 'aria-label': strip.name });
      root.append(html('div', { class: 'strip', 'data-field': strip.field }, html('h3', {}, strip.name, html('span', {}, values.physics, values.ai)), drawing));
      return { strip, drawing, values, line: svg('line', { class: 'now', y1: 0, y2: strip.height }) };
    });
    const move = (e: PointerEvent) => {
      if (!this.#shows || (e.pointerType !== 'mouse' && !e.buttons)) return;
      const at = root.getBoundingClientRect(), { from, to } = this.#shows;
      moved(Math.max(from, Math.min(to, from + ((e.clientX - at.left) / at.width) * (to - from))));
    };
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerdown', move);
    new ResizeObserver(() => { if (root.clientWidth !== this.#width) this.#draw(); }).observe(root);
  }

  show(what: Shows): void { this.#shows = what; this.#draw(); }

  /** Moves the line of the hour, and says what both models give there. */
  at(hour: number): void {
    this.#hour = hour;
    const shows = this.#shows;
    if (!shows) return;
    const x = String(this.#x(hour));
    for (const { strip, values, line } of this.#parts) {
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      line.toggleAttribute('hidden', hour < shows.from || hour > shows.to);
      for (const m of MODELS) say(values[m], `${num(valueAt(this.#forecast, m, strip.field, shows.city, hour), strip.places)}${strip.unit}`);
    }
  }

  readonly #x = (hour: number): number => { const { from, to } = this.#shows!; return Math.round(((hour - from) / (to - from)) * this.#width * 10) / 10; };

  #draw(): void {
    const shows = this.#shows;
    this.#width = this.#root.clientWidth;
    if (!shows || !this.#width) return;
    for (const part of this.#parts) {
      const { strip, drawing, line } = part;
      drawing.setAttribute('viewBox', `0 0 ${this.#width} ${strip.height}`);
      drawing.replaceChildren(...this.#days(strip), ...(strip.field === 'rain' ? this.#rain(strip, shows) : this.#lines(strip, shows)), line);
    }
    this.at(this.#hour);
  }

  /** Nights in grey, a line at each midnight, and the days named under the first strip. */
  #days(strip: Strip): SVGElement[] {
    const { from, to } = this.#shows!, x = this.#x, out: SVGElement[] = [], names: SVGElement[] = [], days = (to - from) / 24, each = this.#width / days;
    for (let night = -1; night < 16; night++) {
      const a = Math.max(from, night * 24 + 12.5), b = Math.min(to, night * 24 + 24.5);
      if (days <= 5 && b > a) out.push(svg('rect', { class: 'night', x: x(a), width: x(b) - x(a), y: 0, height: strip.height }));
      const midnight = night * 24 + MIDNIGHT;
      if (midnight <= from || midnight >= to) continue;
      out.push(svg('line', { class: 'day', x1: x(midnight), x2: x(midnight), y1: 0, y2: strip.height }));
      const middle = x(midnight + 12), time = startOf(this.#forecast) + (midnight + 12) * HOUR;
      if (strip.field === 'temperature' && middle > 30 && middle < this.#width - 14 && (each >= 34 || night % 2)) names.push(svg('text', { x: middle, y: strip.height - 3, 'text-anchor': 'middle' }, each < 62 ? date(time) : `${weekday(time)} ${date(time)}`));
    }
    return [...out, ...names];
  }

  #rain(strip: Strip, { city, from, to }: Shows): SVGElement[] {
    const x = this.#x, foot = strip.height - 18, fell = (m: Model) => this.#forecast[m].rain[city]!, seen = (i: number) => i * SIX + SIX > from && i * SIX < to;
    const most = Math.max(strip.least, ...MODELS.flatMap((m) => fell(m).filter((v, i): v is number => v !== null && seen(i)))), wide = Math.max(1.5, (x(from + SIX) - x(from)) / 2 - 1.2), out: SVGElement[] = [];
    // The root, so that a drizzle still shows beside a cloudburst.
    MODELS.forEach((m, j) => fell(m).forEach((v, i) => { if (v !== null && v >= 0.05 && seen(i)) { const high = (foot - 4) * Math.sqrt(v / most); out.push(svg('rect', { class: `fill ${m}`, x: x(i * SIX) + 0.6 + j * (wide + 0.8), width: wide, y: foot - high, height: high, rx: 1.5 })); } }));
    out.push(svg('line', { class: 'day', x1: 0, x2: this.#width, y1: foot, y2: foot }));
    const every = this.#width / ((to - from) / 24) < 42 ? 2 : 1;
    this.#forecast.ensemble.wet[city]!.forEach((chance, d) => { const h = d * 24 + 12; if (chance !== null && h > from + 6 && h < to - 4 && d % every === 0) out.push(svg('text', { x: x(h), y: strip.height - 3, 'text-anchor': 'middle' }, `${chance}%`)); });
    return out;
  }

  #lines(strip: Strip, { city, from, to, ours, bet }: Shows): SVGElement[] {
    const f = this.#forecast, x = this.#x, out: SVGElement[] = [], marks: SVGElement[] = [], warm = strip.field === 'temperature', windy = strip.field === 'wind';
    const points = (row: readonly (number | null)[] | undefined, steps: readonly number[]): Point[] => steps.flatMap((h, i) => { const v = row?.[i]; return v === null || v === undefined || h < from - SIX || h > to + SIX ? [] : [[h, v] as const]; });
    const said = MODELS.map((m) => [m, points(f[m][strip.field][city], f.steps[m])] as const), gusts = windy ? points(f.physics.gust[city], f.steps.physics) : [], seen = (h: number) => h >= from && h <= to;
    const [lows, , highs] = f.ensemble.low_middle_high, range = warm ? lows[city]!.flatMap((low, d) => { const high = highs[city]![d]; return low === null || high === null || high === undefined || !seen(d * 24 + 12) ? [] : [{ hour: d * 24 + 12, low, high }]; }) : [];
    const mine = warm ? ours.filter((o) => seen(o.hour)) : [], own = warm && bet && seen(bet.hour) ? bet : null;
    const all = [...said.flatMap(([, p]) => p.map(([, v]) => v)), ...gusts.map(([, v]) => v), ...range.flatMap((r) => [r.low, r.high]), ...mine.map((o) => o.temp), ...(own ? [own.temp] : [])];
    if (!all.length) return out;
    let low = strip.low ?? Math.min(...all), high = strip.high ?? Math.max(...all);
    if (high - low < strip.least) { if (strip.low === undefined) low = (high + low - strip.least) / 2; high = low + strip.least; }
    const foot = warm || windy ? 20 : 4, y = (v: number) => Math.round((strip.height - foot - ((Math.max(low, Math.min(high, v)) - low) / (high - low)) * (strip.height - foot - (warm ? 8 : 5))) * 10) / 10;
    const path = (p: readonly Point[]) => `M${p.map(([h, v]) => `${x(h)} ${y(v)}`).join('L')}`, mark = (at: number, text: string) => svg('text', { class: 'mark', x: 2, y: at }, text);
    if (warm) {
      const step = high - low > 14 ? 5 : high - low > 7 ? 3 : 2;
      for (let v = Math.ceil(low / step) * step; v <= high; v += step) { out.push(svg('line', { class: 'day', x1: 0, x2: this.#width, y1: y(v), y2: y(v) })); if (y(v) > 17) marks.push(mark(y(v) - 4, `${num(v)}°`)); }
      for (const r of range) out.push(svg('line', { class: 'range', x1: x(r.hour), x2: x(r.hour), y1: y(r.low), y2: y(r.high), 'stroke-width': Math.min(12, this.#width / ((to - from) / 24) / 7) }));
    } else marks.push(mark(13, num(high)), mark(strip.height - foot - 1, num(low)));
    if (gusts.length) out.push(svg('path', { class: 'line physics gust', d: path(gusts) }));
    for (const [m, p] of said) if (p.length) out.push(svg('path', { class: `line ${m}`, d: path(p) }));
    for (const o of mine) { if (o.half !== null) out.push(svg('line', { class: 'band', x1: x(o.hour), x2: x(o.hour), y1: y(o.temp + o.half), y2: y(o.temp - o.half) })); out.push(svg('circle', { class: 'ours', cx: x(o.hour), cy: y(o.temp), r: 4 })); }
    if (own) out.push(svg('path', { class: 'you', d: `M${x(own.hour)} ${y(own.temp) - 7}l7 7l-7 7l-7 -7z` }));
    if (windy) {
      const step = Math.max(SIX, Math.ceil((to - from) / (this.#width / 34) / SIX) * SIX);
      for (let h = Math.ceil(from / step) * step; h < Math.min(to, LAST); h += step) { const from = valueAt(f, 'ai', 'from', city, h); if (from !== null && x(h) > 34 && x(h) < this.#width - 10) out.push(svg('path', { class: 'arrow', transform: `translate(${x(h)} ${strip.height - 8}) rotate(${Math.round(from + 180)})`, d: 'M0 6V-6M-3.4 -2.4L0 -6L3.4 -2.4' })); }
    }
    // The numbers of the scale come last, so that no line runs through them.
    return [...out, ...marks];
  }
}
