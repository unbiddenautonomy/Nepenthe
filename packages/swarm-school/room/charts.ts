/** The two charts, in the colours of the key under the field. The distance chart is the honest picture of the swarm: one lucky leader cannot hide a field that fell over. */
import { EXAM, passes, type Exam } from '../core/exam.ts';
import { SPEC } from '../core/spec.ts';
import type { Generation } from '../core/run.ts';
import type { Laid } from '../core/world.ts';
import { SIZE } from './look.ts';
import { changes } from './words.ts';

/** How wide a letter on a graph is, in pixels, and a little more. */
const LETTER = 6.7;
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
      for (const at of [0, SPEC.walk, 2 * SPEC.walk]) { const label = make('text', this.#svg, { x: x(at), y: height - 3, 'text-anchor': 'middle' }); label.textContent = at === SPEC.walk ? `${at}, walking` : String(at); }
    }
    return { width, height };
  }
  /** Nothing is on the field yet, so the next drawing lays the frame again. */
  clear(): void { this.#key = ''; this.#svg.replaceChildren(); this.#text.textContent = ''; }
  draw(scores: Float32Array): void {
    const { height } = this.#lay(), counts = distances(scores), most = Math.max(...counts), room = height - PAD - 4;
    counts.forEach((n, i) => { const tall = (n / most) * room; this.#bars[i]!.setAttribute('height', tall.toFixed(1)); this.#bars[i]!.setAttribute('y', (height - PAD - tall).toFixed(1)); });
    let walked = 0; for (const s of scores) if (s >= SPEC.walk) walked++;
    this.#text.textContent = `${walked.toLocaleString('en-GB')} of ${scores.length.toLocaleString('en-GB')} have walked.`;
  }
}

/** One small graph over the generations. A gap in a line stands where a value is null. */
export interface Graph {
  lines: readonly { at: readonly (readonly [generation: number, value: number | null])[]; /** The middle of the swarm, and the lesson before this one. */ soft?: boolean; old?: boolean }[];
  /** The value at the top, the value that gets a dashed line, and what is written beside that line, in one row or two. */
  top: number; line: number; name: readonly string[];
  /** The last generation there is room for, and the one on screen, or 0. */
  last: number; shown: number;
  worlds: readonly Laid[];
}
export function drawGraph(svg: SVGSVGElement, { lines, top, line, name, last, shown, worlds }: Graph): void {
  const { clientWidth: width, clientHeight: height } = svg, floor = height - 2;
  if (!width) return;
  // Room at the left for what the dashed line means, and at the top for what changed, in two rows if it changed twice.
  const marks = worlds.flatMap((world, i) => { const all = i ? changes(worlds[i - 1]!, world) : []; return i && world.from <= last && all.length ? [{ from: world.from, words: all.length > 1 ? `${all[0]} +${all.length - 1}` : all[0]! }] : []; });
  const left = 42, head = marks.length > 1 ? 30 : 18, x = (g: number) => ((g - 1) / (last - 1)) * (width - left - 4) + left, y = (value: number) => floor - (Math.max(0, Math.min(1.02, value / top))) * (floor - head);
  svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  make('line', svg, { x1: left - 4, x2: width, y1: floor, y2: floor, stroke: 'var(--line)' });
  make('line', svg, { x1: left - 4, x2: width, y1: y(line), y2: y(line), stroke: 'var(--soft)', 'stroke-dasharray': '4 3' });
  name.forEach((words, i) => { make('text', svg, { x: left - 8, y: y(line) + 4 + 12 * i, 'text-anchor': 'end' }).textContent = words; });
  // Where the world changed. The last changes get their names first, each in a row that has room for it.
  const free = [width, width];
  for (const { from } of marks) make('line', svg, { x1: x(from), x2: x(from), y1: 0, y2: floor, stroke: 'var(--soft)', 'stroke-width': 1 });
  for (const { from, words } of marks.reverse()) {
    const at = x(from), long = LETTER * words.length + 8, start = at + long > width ? at - long : at, row = free.findIndex((until) => start + long <= until);
    if (row >= 0) { make('text', svg, { class: 'named', x: at === start ? at + 4 : start + long - 4, y: 11 + 12 * row, 'text-anchor': at === start ? 'start' : 'end' }).textContent = words; free[row] = start; }
  }
  if (shown) make('line', svg, { x1: x(shown), x2: x(shown), y1: 0, y2: floor, stroke: 'var(--acc)' });
  for (const { at, soft, old } of lines) make('path', svg, { d: at.map(([g, v], i) => (v === null ? '' : `${i && at[i - 1]![1] !== null ? 'L' : 'M'}${x(g).toFixed(1)} ${y(v).toFixed(1)}h0`)).join(''), fill: 'none', stroke: old ? 'var(--mute)' : soft ? 'var(--soft)' : 'var(--acc)', 'stroke-width': old ? 1.5 : soft ? 2 : 2.5, ...(old ? { opacity: 0.7 } : {}), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
}
/** How many generations a graph has room for. */
export const roomFor = (generations: number): number => Math.max(10, generations);

const places = (n: number) => (Math.abs(n) < 0.05 ? '0.0' : n.toFixed(1)), after = (n: number) => `after ${n} generation${n === 1 ? '' : 's'}`;
/** "stays up on 61 of 64 new starts and goes 34.2 body lengths" */
export const examWords = ({ upright, lengths }: Exam): string => `stays up on ${upright} of ${EXAM.starts} new starts and goes ${places(lengths)} body lengths`;
/** `before` is the lesson before this one, which stays as a pale line. The exam decides, and what the test says stands beside it. */
export function drawCurves(at: { exam: SVGSVGElement; examNow: HTMLElement; test: SVGSVGElement; says: HTMLElement }, curve: readonly Generation[], worlds: readonly Laid[], shown: number, before: readonly Generation[]): void {
  const line = (of: (g: Generation) => number, from = curve) => from.map((g) => [g.generation, of(g)] as const), marked = (from: readonly Generation[]) => line((g) => g.exam!.lengths, from.filter((g) => g.exam)), last = roomFor(Math.max(curve.length, before.length)), both = [...curve, ...before];
  drawGraph(at.exam, { lines: [...(before.length ? [{ at: marked(before), old: true }] : []), { at: marked(curve) }], top: Math.max(EXAM.lengths * 1.2, ...both.map((g) => g.exam?.lengths ?? 0)), line: EXAM.lengths, name: [String(EXAM.lengths), 'good'], last, shown, worlds });
  drawGraph(at.test, { lines: [...(before.length ? [{ at: line((g) => g.champion, before), old: true }] : []), { at: line((g) => g.median), soft: true }, { at: line((g) => g.champion) }], top: Math.max(SPEC.walk * 1.2, ...both.map((g) => g.champion)), line: SPEC.walk, name: [String(SPEC.walk), 'walk'], last, shown, worlds });
  const now = curve.at(-1), was = before.findLast((g) => g.exam), known = curve.findLast((g) => g.exam); at.examNow.textContent = known ? places(known.exam!.lengths) : '';
  at.says.textContent = now ? `${known ? `A${after(known.generation).slice(1)} the champion ${examWords(known.exam!)}${passes(known.exam!) ? ', which makes it a good walker' : ''}. ` : ''}In the test of generation ${now.generation} it went ${places(now.champion)}, and the middle of the swarm ${places(now.median)}.${was ? ` The pale line is the champion of the lesson before, which came to ${places(was.exam!.lengths)} ${after(was.generation)}.` : ''}` : 'No generation has finished.';
}
