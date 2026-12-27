/** The two charts, in the colours of the key under the field. The distance chart is the honest picture of the swarm: one lucky leader cannot hide a field that fell over. */
import type { Floor } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import type { Generation } from '../core/run.ts';
import type { Laid } from '../gpu/scheduler.ts';
import { FLOOR_NAMES, SIZE } from './look.ts';

const NS = 'http://www.w3.org/2000/svg', { from, to, step } = SIZE.bar, BARS = Math.round((to - from) / step);
const make = <K extends keyof SVGElementTagNameMap>(name: K, into: SVGElement, set: Record<string, string | number>): SVGElementTagNameMap[K] => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v)); into.append(e); return e; };

/** Counts of creatures by distance. The two end bars also hold everything past them. */
export function distances(scores: Float32Array): number[] {
  const counts = new Array<number>(BARS).fill(0);
  for (const s of scores) { const i = Math.max(0, Math.min(BARS - 1, Math.floor((s - from) / step))); counts[i]!++; }
  return counts;
}

const PAD = 18;
export class DistanceChart {
  #svg: SVGSVGElement; #bars: SVGRectElement[] = []; #text: HTMLElement; #key = '';
  constructor(svg: SVGSVGElement, text: HTMLElement) { this.#svg = svg; this.#text = text; }
  /** Draws the frame of the chart again when its size changes. */
  #lay(): { width: number; height: number } {
    const { clientWidth: width, clientHeight: height } = this.#svg, key = `${width} ${height}`;
    if (key !== this.#key) {
      this.#key = key; this.#svg.replaceChildren(); this.#svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const x = (at: number) => ((at - from) / (to - from)) * width, floor = height - PAD;
      this.#bars = Array.from({ length: BARS }, (_, i) => make('rect', this.#svg, { x: x(from + i * step) + 1, width: Math.max(1, width / BARS - 2), y: floor, height: 0, fill: from + i * step >= SPEC.walk ? 'var(--acc)' : 'var(--mute)', rx: 1.5 }));
      make('line', this.#svg, { x1: 0, x2: width, y1: floor, y2: floor, stroke: 'var(--line)' });
      make('line', this.#svg, { x1: x(SPEC.walk), x2: x(SPEC.walk), y1: 0, y2: floor, stroke: 'var(--soft)', 'stroke-dasharray': '4 3' });
      for (const at of [0, SPEC.walk, 10]) { const label = make('text', this.#svg, { x: x(at), y: height - 3, 'text-anchor': 'middle' }); label.textContent = at === SPEC.walk ? '5, walking' : String(at); }
    }
    return { width, height };
  }
  draw(scores: Float32Array): void {
    const { height } = this.#lay(), counts = distances(scores), most = Math.max(...counts), room = height - PAD - 4;
    counts.forEach((n, i) => { const tall = (n / most) * room; this.#bars[i]!.setAttribute('height', tall.toFixed(1)); this.#bars[i]!.setAttribute('y', (height - PAD - tall).toFixed(1)); });
    let walked = 0; for (const s of scores) if (s >= SPEC.walk) walked++;
    this.#text.textContent = `${walked} of ${scores.length} have walked.`;
  }
}

/** A floor in a word or two, such as "Tilt 5° up". */
export const floorWords = ({ kind, degrees = 0 }: Floor): string => (kind === 'tilt' ? `Tilt ${Math.abs(degrees)}°${degrees ? (degrees > 0 ? ' up' : ' down') : ''}` : FLOOR_NAMES[kind]);

/** One small graph over the generations. A gap in a line stands where a value is null. */
export interface Graph {
  lines: readonly { at: readonly (readonly [generation: number, value: number | null])[]; soft?: boolean }[];
  /** The value at the top, the value that gets a dashed line, and what is written beside that line, in one row or two. */
  top: number; line: number; name: readonly string[];
  /** The last generation there is room for, and the one on screen, or 0. */
  last: number; shown: number;
  floors: readonly Laid[];
}
export function drawGraph(svg: SVGSVGElement, { lines, top, line, name, last, shown, floors }: Graph): void {
  const { clientWidth: width, clientHeight: height } = svg, floor = height - 2;
  if (!width) return;
  // Room at the left for what the dashed line means, and at the top for the names of the floors.
  const left = 36, x = (g: number) => ((g - 1) / (last - 1)) * (width - left - 4) + left, y = (value: number) => floor - (Math.max(0, Math.min(1.02, value / top))) * (floor - 18);
  svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  make('line', svg, { x1: left - 4, x2: width, y1: floor, y2: floor, stroke: 'var(--line)' });
  make('line', svg, { x1: left - 4, x2: width, y1: y(line), y2: y(line), stroke: 'var(--soft)', 'stroke-dasharray': '4 3' });
  name.forEach((words, i) => { make('text', svg, { x: left - 8, y: y(line) + 4 + 12 * i, 'text-anchor': 'end' }).textContent = words; });
  // Where the floor changed. Two changes close together share the room, so only the last one's name is written.
  const changes = floors.filter((f) => f.from > 1 && f.from <= last);
  changes.forEach(({ from, ground }, i) => {
    const next = changes[i + 1], end = x(from) > width - 60;
    make('line', svg, { x1: x(from), x2: x(from), y1: 0, y2: floor, stroke: 'var(--soft)', 'stroke-width': 1 });
    if (!next || x(next.from) - x(from) > 60) make('text', svg, { x: x(from) + (end ? -4 : 4), y: 11, 'text-anchor': end ? 'end' : 'start' }).textContent = floorWords(ground.floor);
  });
  if (shown) make('line', svg, { x1: x(shown), x2: x(shown), y1: 0, y2: floor, stroke: 'var(--acc)' });
  for (const { at, soft } of lines) make('path', svg, { d: at.map(([g, v], i) => (v === null ? '' : `${i && at[i - 1]![1] !== null ? 'L' : 'M'}${x(g).toFixed(1)} ${y(v).toFixed(1)}h0`)).join(''), fill: 'none', stroke: soft ? 'var(--soft)' : 'var(--acc)', 'stroke-width': soft ? 2 : 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
}
/** How many generations a graph has room for. */
export const roomFor = (generations: number): number => Math.max(10, generations);

export function drawCurve(svg: SVGSVGElement, text: HTMLElement, curve: readonly Generation[], floors: readonly Laid[], shown: number): void {
  const line = (of: 'median' | 'champion') => curve.map((g) => [g.generation, g[of]] as const);
  drawGraph(svg, { lines: [{ at: line('median'), soft: true }, { at: line('champion') }], top: Math.max(SPEC.walk * 1.2, ...curve.map((g) => g.champion)), line: SPEC.walk, name: [String(SPEC.walk), 'walk'], last: roomFor(curve.length), shown, floors });
  const now = curve.at(-1);
  text.textContent = now ? `After ${now.generation} generations the champion moves ${now.champion.toFixed(1)} body lengths and the middle of the swarm ${now.median.toFixed(1)}.` : 'No generation has finished.';
}
