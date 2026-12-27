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

export function drawCurve(svg: SVGSVGElement, text: HTMLElement, curve: readonly Generation[], floors: readonly Laid[], shown: number): void {
  const { clientWidth: width, clientHeight: height } = svg, top = Math.max(SPEC.walk * 1.2, ...curve.map((g) => g.champion)), floor = height - 2, last = Math.max(10, curve.length);
  const x = (g: number) => ((g - 1) / (last - 1)) * (width - 8) + 4, y = (lengths: number) => floor - (Math.max(0, lengths) / top) * (floor - 6), path = (of: 'champion' | 'median') => curve.map((g, i) => `${i ? 'L' : 'M'}${x(g.generation).toFixed(1)} ${y(g[of]).toFixed(1)}`).join('');
  svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  make('line', svg, { x1: 0, x2: width, y1: floor, y2: floor, stroke: 'var(--line)' });
  make('line', svg, { x1: 0, x2: width, y1: y(SPEC.walk), y2: y(SPEC.walk), stroke: 'var(--soft)', 'stroke-dasharray': '4 3' }); make('text', svg, { x: 0, y: y(SPEC.walk) - 5 }).textContent = `${SPEC.walk}, walking`;
  // Where the floor changed. Two changes close together share the room, so only the last one's name is written.
  const changes = floors.filter((f) => f.from > 1 && f.from <= last);
  changes.forEach(({ from, ground }, i) => {
    const next = changes[i + 1], end = x(from) > width - 60;
    make('line', svg, { x1: x(from), x2: x(from), y1: 0, y2: floor, stroke: 'var(--soft)', 'stroke-width': 1 });
    if (!next || x(next.from) - x(from) > 60) make('text', svg, { x: x(from) + (end ? -4 : 4), y: 11, 'text-anchor': end ? 'end' : 'start' }).textContent = floorWords(ground.floor);
  });
  if (shown) make('line', svg, { x1: x(shown), x2: x(shown), y1: 0, y2: floor, stroke: 'var(--acc)' });
  make('path', svg, { d: path('median'), fill: 'none', stroke: 'var(--soft)', 'stroke-width': 2 });
  make('path', svg, { d: path('champion'), fill: 'none', stroke: 'var(--acc)', 'stroke-width': 2.5 });
  const now = curve.at(-1);
  text.textContent = now ? `After ${now.generation} generations the champion moves ${now.champion.toFixed(1)} body lengths and the middle of the swarm ${now.median.toFixed(1)}.` : 'No generation has finished.';
}
