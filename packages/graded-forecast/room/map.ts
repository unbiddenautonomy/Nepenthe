/**
 * The moving map: a field of colour, the coast, a few hundred specks carried by the wind, and a pin for each city. It draws
 * one run of one model at one hour, or how far the two models are apart. Or it leaves the weather out, and the pins hold what
 * somebody else says of each city.
 */
import { around, meaning, valueAt, type Forecast, type Layer, type Model } from '../core/weather.ts';
import type { Place } from '../core/pack.ts';
import { BOX, COAST } from './coast.ts';
import { html, say } from './make.ts';
import { num } from './words.ts';

export type Colour = 'temperature' | 'rain' | 'wind';
/** What stands on a city instead of its weather: a badge in place of the dot, or a strip before the text. The text is shown where there is room. */
export interface Mark { text: string; badge?: HTMLElement; strip?: SVGElement }
export interface Look { colour: Colour; model: Model | 'gap'; hour: number; city: number | null; marks: { marks: readonly Mark[]; key: readonly (Node | string)[] } | null }
type Stop = readonly [value: number, colour: string];

const RAMPS: Record<Colour, readonly Stop[]> = {
  temperature: [[-20, '#5f7fbdff'], [0, '#a9c3e6ff'], [10, '#dfe9f3ff'], [18, '#fbedc9ff'], [25, '#f8bf7aff'], [32, '#e67c45ff'], [40, '#b8322cff']],
  rain: [[0, '#8fd3d600'], [0.3, '#8fd3d655'], [2, '#5cb7c4cc'], [10, '#1f8aa3f0'], [40, '#0c4d6bff'], [90, '#3b1d5eff']],
  wind: [[0, '#f0edf8ff'], [10, '#cfc6e8ff'], [25, '#9684ccff'], [45, '#5b43a0ff'], [70, '#2c1762ff']],
};
/** Orange where physics says more, blue where the AI model does. Nothing where they agree. */
const APART = (most: number, least: number): readonly Stop[] => [[-most, '#e5631fff'], [-least, '#e5631f18'], [least, '#1766c418'], [most, '#1766c4ff']];
const GAPS: Record<Colour, readonly Stop[]> = { temperature: APART(6, 1), rain: APART(8, 0.3), wind: APART(20, 3) };
const UNIT: Record<Colour, string> = { temperature: '°C', rain: 'mm', wind: 'km/h' }, MORE: Record<Colour, string> = { temperature: 'warmer', rain: 'wetter', wind: 'windier' };
const SHADES = 1024;

function table(stops: readonly Stop[]): { low: number; high: number; colours: Uint8ClampedArray } {
  const low = stops[0]![0], high = stops.at(-1)![0], colours = new Uint8ClampedArray(SHADES * 4), parts = stops.map(([, c]) => [1, 3, 5, 7].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (let i = 0; i < SHADES; i++) {
    const v = low + ((high - low) * i) / (SHADES - 1);
    let j = 0;
    while (j < stops.length - 2 && stops[j + 1]![0] < v) j++;
    const share = (v - stops[j]![0]) / (stops[j + 1]![0] - stops[j]![0]);
    for (let c = 0; c < 4; c++) colours[i * 4 + c] = parts[j]![c]! + (parts[j + 1]![c]! - parts[j]![c]!) * share;
  }
  return { low, high, colours };
}

/** The map's colour for a temperature. */
const warmth = table(RAMPS.temperature);
export function tint(x: number): string { const i = Math.max(0, Math.min(SHADES - 1, Math.round(((x - warmth.low) / (warmth.high - warmth.low)) * (SHADES - 1)))) * 4; return `rgb(${warmth.colours.slice(i, i + 3).join()})`; }

/** Degrees of latitude across and down, which is what the map is measured in. */
const WIDE = BOX.width / BOX.unit, HIGH = BOX.height / BOX.unit, CLOSE = 3.4;
const world = (lat: number, lon: number): [number, number] => [(lon - BOX.west) * BOX.squeeze, BOX.north - lat];
interface View { x: number; y: number; zoom: number }
const WHOLE: View = { x: WIDE / 2, y: HIGH / 2, zoom: 1 };
/** A file that did not come is asked for again after this many milliseconds, then after twice as many, up to five minutes. */
const PATIENCE = 5000;
const inside = ({ x, y, zoom }: View): View => ({ zoom, x: Math.min(WIDE - WIDE / zoom / 2, Math.max(WIDE / zoom / 2, x)), y: Math.min(HIGH - HIGH / zoom / 2, Math.max(HIGH / zoom / 2, y)) });
interface Speck { x: number; y: number; life: number }

/** Cities that keep their number when there is no room for all. */
const FIRST = ['delhi', 'mumbai', 'kolkata', 'chennai', 'bengaluru', 'hyderabad', 'srinagar', 'guwahati', 'jodhpur', 'portblair', 'thiruvananthapuram', 'bhopal', 'visakhapatnam', 'lucknow'];

export class WeatherMap {
  readonly #root: HTMLElement; readonly #places: readonly Place[]; readonly #forecast: Forecast; readonly #fetch: (model: Model, layer: Layer) => Promise<Uint8Array>; readonly #still: () => boolean;
  readonly #sky = html('canvas'); readonly #air = html('canvas'); readonly #out = html('button', { type: 'button', class: 'btn out', hidden: true }, 'Whole India'); readonly #scale = html('div', { class: 'scale' });
  readonly #pins: { button: HTMLButtonElement; name: HTMLElement; value: HTMLElement }[]; readonly #order: number[];
  readonly #small = html('canvas'); readonly #image: ImageData; readonly #tables = new Map<string, ReturnType<typeof table>>(); readonly #coast = new Path2D(COAST);
  #look: Look = { colour: 'temperature', model: 'ai', hour: 0, city: null, marks: null }; #view = { ...WHOLE }; #goal = { ...WHOLE }; #width = 0; #height = 0; #sharp = 1; #drawn = ''; #specks: Speck[] = [];
  #layers = new Map<string, Uint8Array>(); #asked = new Set<string>(); #failed = 0; #dark = false; #ink = { land: '', coast: '' };

  constructor(root: HTMLElement, o: { places: readonly Place[]; forecast: Forecast; layer: (model: Model, layer: Layer) => Promise<Uint8Array>; still: () => boolean; open: (city: number) => void }) {
    this.#root = root; this.#places = o.places; this.#forecast = o.forecast; this.#fetch = o.layer; this.#still = o.still;
    const { rows, columns } = o.forecast.map;
    this.#small.width = columns; this.#small.height = rows; this.#image = new ImageData(columns, rows);
    this.#pins = o.places.map((p, n) => {
      const name = html('em', {}, p.name), value = html('b'), button = html('button', { type: 'button', class: 'pin', 'aria-label': `Open ${p.name}`, 'data-city': p.id }, html('i'), html('span', {}, name, value));
      button.addEventListener('click', (e) => { e.stopPropagation(); o.open(n); });
      return { button, name, value };
    });
    const rank = (n: number) => { const at = FIRST.indexOf(o.places[n]!.id); return at < 0 ? FIRST.length + n : at; };
    this.#order = o.places.map((_, n) => n).sort((a, b) => rank(a) - rank(b));
    this.#out.addEventListener('click', (e) => { e.stopPropagation(); this.whole(); });
    for (const c of [this.#sky, this.#air]) c.setAttribute('aria-hidden', 'true');
    root.append(this.#sky, this.#air, ...this.#pins.map((p) => p.button), this.#out, this.#scale);
    // A click that misses the pins opens the nearest city, if one is near.
    root.addEventListener('click', (e) => {
      const at = root.getBoundingClientRect(), near = o.places.map((p, n) => { const [x, y] = this.#place(p); return { n, far: Math.hypot(x - (e.clientX - at.left), y - (e.clientY - at.top)) }; }).sort((a, b) => a.far - b.far)[0]!;
      if (near.far < 56) o.open(near.n);
    });
    new ResizeObserver(() => this.#fit()).observe(root);
    this.recolour();
  }

  /** Reads the page's colours again, after its theme has changed. */
  recolour(): void {
    const style = getComputedStyle(this.#root);
    this.#dark = document.documentElement.dataset['theme'] !== 'light';
    this.#ink = { land: style.getPropertyValue('--land'), coast: this.#dark ? '#e8eefacc' : '#1c2c46b0' };
    this.#drawn = '';
  }

  set(change: Partial<Look>): void {
    const { colour, model, marks } = this.#look;
    Object.assign(this.#look, change);
    if (marks !== this.#look.marks) this.#dress();
    if (colour !== this.#look.colour || model !== this.#look.model || marks !== this.#look.marks) this.#air.getContext('2d')!.clearRect(0, 0, this.#air.width, this.#air.height);
    this.#showScale();
    void this.#want();
  }

  /** Goes to a city, and gives the button back to the whole map. */
  near(city: number): void { const [x, y] = world(this.#places[city]!.lat, this.#places[city]!.lon); this.#go({ x, y, zoom: CLOSE }); this.#out.hidden = false; }
  whole(): void { this.#go(WHOLE); this.#out.hidden = true; }

  #go(to: View): void { this.#goal = inside(to); if (this.#still()) this.#view = { ...this.#goal }; }

  /** Draws whatever has changed. `passed` is in milliseconds. */
  frame(passed: number): void {
    const v = this.#view, g = this.#goal;
    if (Math.abs(g.zoom - v.zoom) > 0.002 || Math.hypot(g.x - v.x, g.y - v.y) > 0.004) {
      const share = this.#still() ? 1 : 1 - Math.exp(-Math.min(60, passed) / 130);
      v.x += (g.x - v.x) * share; v.y += (g.y - v.y) * share; v.zoom += (g.zoom - v.zoom) * share;
      this.#air.getContext('2d')!.clearRect(0, 0, this.#air.width, this.#air.height);
    }
    this.#paint();
    if (!this.#still() && !this.#look.marks) this.#blow();
  }

  /** The files that this look needs. The specks come last, because the map is whole without them. */
  async #want(): Promise<void> {
    const { colour, model } = this.#look, models: Model[] = model === 'gap' ? ['ai', 'physics'] : [model], wind: Layer[] = ['east', 'north'];
    const get = (m: Model, layer: Layer) => {
      const key = `${m}-${layer}`;
      if (this.#asked.has(key)) return Promise.resolve();
      this.#asked.add(key);
      return this.#fetch(m, layer).then((data) => { this.#layers.set(key, data); this.#drawn = ''; }, () => { setTimeout(() => { this.#asked.delete(key); }, PATIENCE * 2 ** Math.min(6, this.#failed++)); });
    };
    await Promise.all(models.flatMap((m) => (colour === 'wind' ? wind : [colour]).map((layer) => get(m, layer))));
    if (!this.#still()) await Promise.all(wind.map((layer) => get(models[0]!, layer)));
  }

  /** How to read a field at a point of the grid at this hour, or null while its file is on the way. */
  #reader(model: Model, colour: Colour, hour: number): ((at: number) => number) | null {
    const size = this.#small.width * this.#small.height, { i, share } = around(this.#forecast.steps.ai, hour);
    const one = (layer: Layer) => {
      const data = this.#layers.get(`${model}-${layer}`), real = meaning(this.#forecast, layer);
      return data && ((at: number) => real(data[i * size + at]!) * (1 - share) + real(data[(i + 1) * size + at]!) * share);
    };
    if (colour === 'rain') { const data = this.#layers.get(`${model}-rain`), real = meaning(this.#forecast, 'rain'), frame = Math.min(data ? data.length / size - 1 : 0, Math.ceil(hour / 6)); return data ? (at) => real(data[frame * size + at]!) : null; }
    if (colour === 'temperature') return one('temperature') ?? null;
    const east = one('east'), north = one('north');
    return east && north ? (at) => Math.hypot(east(at), north(at)) : null;
  }

  #place(p: Place): [number, number] { const [x, y] = world(p.lat, p.lon), one = (this.#width / WIDE) * this.#view.zoom; return [(x - this.#view.x + WIDE / this.#view.zoom / 2) * one, (y - this.#view.y + HIGH / this.#view.zoom / 2) * one]; }

  #fit(): void {
    this.#width = this.#root.clientWidth; this.#height = this.#root.clientHeight; this.#sharp = Math.min(2, devicePixelRatio || 1);
    for (const c of [this.#sky, this.#air]) { c.width = Math.round(this.#width * this.#sharp); c.height = Math.round(this.#height * this.#sharp); }
    this.#specks = Array.from({ length: this.#width < 500 ? 420 : 900 }, () => ({ x: -1, y: -1, life: 0 }));
    this.#drawn = '';
    this.#paint();
  }

  #paint(): void {
    const { colour, model, hour, city } = this.#look, v = this.#view, key = [colour, model, hour, city, v.x, v.y, v.zoom, this.#width].join();
    if (key === this.#drawn || !this.#width) return;
    this.#drawn = key;
    const sky = this.#sky.getContext('2d')!, w = this.#sky.width, h = this.#sky.height, one = (w / WIDE) * v.zoom, left = v.x - WIDE / v.zoom / 2, top = v.y - HIGH / v.zoom / 2;
    const coast = (draw: () => void) => { sky.save(); sky.setTransform(one / BOX.unit, 0, 0, one / BOX.unit, -left * one, -top * one); draw(); sky.restore(); };
    sky.clearRect(0, 0, w, h);
    coast(() => { sky.fillStyle = this.#ink.land; sky.fill(this.#coast); });
    const ai = model !== 'physics' ? this.#reader('ai', colour, hour) : null, physics = model !== 'ai' ? this.#reader('physics', colour, hour) : null;
    const read = this.#look.marks ? null : model === 'gap' ? (ai && physics ? (at: number) => ai(at) - physics(at) : null) : (ai ?? physics);
    if (read) {
      const { low, high, colours } = this.#colours(), small = this.#small.getContext('2d')!, pixels = this.#image.data, { north, west, step } = this.#forecast.map;
      for (let i = 0; i < pixels.length / 4; i++) {
        const shade = Math.max(0, Math.min(SHADES - 1, Math.round(((read(i) - low) / (high - low)) * (SHADES - 1)))) * 4;
        for (let c = 0; c < 4; c++) pixels[i * 4 + c] = colours[shade + c]!;
      }
      small.putImageData(this.#image, 0, 0);
      sky.imageSmoothingQuality = 'high';
      sky.globalAlpha = this.#dark ? 0.82 : 0.95;
      // A point of the grid is the middle of a pixel, so the picture starts half a pixel in.
      sky.drawImage(this.#small, ((BOX.west - west) * BOX.squeeze + left) / (step * BOX.squeeze) + 0.5, (north - BOX.north + top) / step + 0.5, WIDE / v.zoom / (step * BOX.squeeze), HIGH / v.zoom / step, 0, 0, w, h);
      sky.globalAlpha = 1;
    }
    coast(() => { sky.lineWidth = (1.3 * this.#sharp * BOX.unit) / one; sky.strokeStyle = this.#ink.coast; sky.lineJoin = 'round'; sky.stroke(this.#coast); });
    this.#showPins();
  }

  #colours(): ReturnType<typeof table> {
    const { colour, model } = this.#look, key = `${colour}-${model === 'gap'}`, had = this.#tables.get(key) ?? table((model === 'gap' ? GAPS : RAMPS)[colour]);
    this.#tables.set(key, had);
    return had;
  }

  #showScale(): void {
    const { marks } = this.#look;
    this.#scale.hidden = marks?.key.length === 0;
    if (marks) { this.#scale.replaceChildren(...marks.key); return; }
    const { colour, model } = this.#look, stops = (model === 'gap' ? GAPS : RAMPS)[colour], low = stops[0]![0], high = stops.at(-1)![0];
    const bar = html('i');
    bar.style.background = `linear-gradient(90deg,${stops.map(([v, c]) => `${c} ${((v - low) / (high - low)) * 100}%`).join()})`;
    this.#scale.replaceChildren(bar, ...(model === 'gap' ? [html('span', {}, html('b', {}, 'Physics'), html('b', {}, 'AI')), `says ${MORE[colour]}`] : [html('span', {}, html('b', {}, num(low)), html('b', {}, `${num(high)} ${UNIT[colour]}`))]));
  }

  /** Puts the marks on the pins, or takes them off. */
  #dress(): void {
    const marks = this.#look.marks?.marks;
    this.#drawn = '';
    this.#pins.forEach(({ button, value }, n) => {
      const m = marks?.[n], dot = button.querySelector('i')!;
      button.classList.toggle('badged', !!m?.badge);
      dot.replaceWith(m?.badge ?? html('i'));
      value.previousElementSibling!.previousElementSibling?.remove();
      if (m?.strip) value.parentElement!.prepend(m.strip);
      button.setAttribute('aria-label', `Open ${this.#places[n]!.name}${m ? `. ${m.text}` : ''}`);
    });
  }

  /** The chosen city's number first, and then the others' wherever there is room. */
  #showPins(): void {
    const { colour, model, hour, city, marks } = this.#look, names = this.#view.zoom > 1.6;
    // The scale and the button that leads back stand on the map too.
    const taken: [number, number, number, number][] = [[this.#width - this.#scale.offsetWidth - 14, 0, this.#width, this.#scale.offsetHeight + 14], ...(this.#out.hidden ? [] : [[0, 0, 152, 62] as [number, number, number, number]])];
    for (const n of [...(city === null ? [] : [city]), ...this.#order.filter((n) => n !== city)]) {
      const p = this.#places[n]!, { button, name, value } = this.#pins[n]!, [x, y] = this.#place(p), of = (m: Model) => valueAt(this.#forecast, m, colour, n, hour), ai = model === 'physics' ? null : of('ai'), physics = model === 'ai' ? null : of('physics');
      const shown = model === 'gap' ? (ai === null || physics === null ? null : ai - physics) : (ai ?? physics), full = names || n === city, mark = marks?.marks[n];
      say(value, mark ? (mark.badge && n !== city ? '' : mark.text) : `${model === 'gap' && shown !== null && shown > 0 ? '+' : ''}${num(shown, colour === 'rain' && shown !== null && Math.abs(shown) < 10 ? 1 : 0)}${colour === 'temperature' ? '°' : full ? ` ${UNIT[colour]}` : ''}`);
      name.hidden = !full;
      button.style.transform = `translate(${x}px,${y}px)`;
      button.hidden = x < -20 || y < -20 || x > this.#width + 20 || y > this.#height + 20;
      button.setAttribute('aria-pressed', String(n === city));
      const wide = mark?.badge ? 210 : (full ? p.name.length * 7.6 + 8 : 0) + value.textContent!.length * 8.6 + (mark?.strip ? 70 : 0) + 22, flip = x + wide + 12 > this.#width, box: [number, number, number, number] = flip ? [x - wide - 10, y - 15, x, y + 15] : [x, y - 15, x + wide + 10, y + 15];
      const crowded = n !== city && ((mark?.badge && !names) || box[0] < 2 || taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]));
      button.classList.toggle('left', flip);
      button.classList.toggle('bare', crowded);
      taken.push(crowded ? [x - 6, y - 6, x + 6, y + 6] : box);
    }
  }

  /** Carries each speck along for one frame, and lets the old lines fade. */
  #blow(): void {
    const { colour, model, hour } = this.#look, m: Model = model === 'physics' ? 'physics' : 'ai', east = this.#layers.get(`${m}-east`), north = this.#layers.get(`${m}-north`);
    if (!east || !north) return;
    const air = this.#air.getContext('2d')!, v = this.#view, w = this.#air.width, h = this.#air.height, one = (w / WIDE) * v.zoom, left = v.x - WIDE / v.zoom / 2, top = v.y - HIGH / v.zoom / 2, across = WIDE / v.zoom, down = HIGH / v.zoom;
    const { rows, columns, north: edge, west, step } = this.#forecast.map, size = rows * columns, { i, share } = around(this.#forecast.steps.ai, hour), speed = meaning(this.#forecast, 'east');
    const read = (data: Uint8Array, at: number) => speed(data[i * size + at]!) * (1 - share) + speed(data[(i + 1) * size + at]!) * share, far = 0.0045 / v.zoom ** 0.55;
    air.globalCompositeOperation = 'destination-out'; air.fillStyle = 'rgba(0,0,0,.075)'; air.fillRect(0, 0, w, h);
    air.globalCompositeOperation = 'source-over'; air.strokeStyle = colour === 'wind' || this.#dark ? '#ffffffb8' : '#1c2c4680'; air.lineWidth = (colour === 'wind' ? 1.5 : 1.1) * this.#sharp;
    air.beginPath();
    for (const s of this.#specks) {
      const column = Math.round((s.x / BOX.squeeze + BOX.west - west) / step), row = Math.round((s.y + edge - BOX.north) / step);
      if (s.life-- <= 0 || s.x < left || s.y < top || s.x > left + across || s.y > top + down || column < 0 || row < 0 || column >= columns || row >= rows) { s.x = left + Math.random() * across; s.y = top + Math.random() * down; s.life = 40 + Math.random() * 60; continue; }
      const x = s.x + read(east, row * columns + column) * far, y = s.y - read(north, row * columns + column) * far;
      air.moveTo((s.x - left) * one, (s.y - top) * one); air.lineTo((x - left) * one, (y - top) * one);
      s.x = x; s.y = y;
    }
    air.stroke();
  }
}
