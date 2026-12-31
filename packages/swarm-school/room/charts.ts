/** The two charts, in the colours of the key under the field. The distance chart is the honest picture of the swarm: one lucky leader cannot hide a field that fell over. */
import { EXAM, lengthsAt, passes, type Exam } from '../core/exam.ts';
import type { Frame } from '../core/body.ts';
import { SPEC } from '../core/spec.ts';
import type { Generation } from '../core/run.ts';
import type { Laid, Limits } from '../core/world.ts';
import { HURDLES } from '../core/hurdles.ts';
import { SIZE } from './look.ts';
import { WORDS, type Task } from './task.ts';
import { changes } from './words.ts';

/** How wide a letter on a graph is, in pixels, and a little more. */
const LETTER = 6.7;
const NS = 'http://www.w3.org/2000/svg';
/** What the bars stand for: body lengths from, to, and to a bar, then the dashed line and the words on the scale. */
interface Scale { from: number; to: number; step: number; mark: number; at: readonly (readonly [number, string])[] }
/** How far an animal of a creature's height gets in one test at the pace that is paid for, and how much of that counts as walking. */
export const strolled = (frame: Pick<Frame, 'hip' | 'length'>, { weight, pace }: Limits): number => (lengthsAt(frame, weight, Math.sqrt(pace)) * SPEC.world.episode) / EXAM.steps;
const scaleOf = (full: number): Scale => ({ ...SIZE.bar, mark: SPEC.walk * full, at: [[0, '0'], [SPEC.walk * full, 'walking'], [full, `${Math.round(full)}, full pay`]] });
const make = <K extends keyof SVGElementTagNameMap>(name: K, into: SVGElement, set: Record<string, string | number>): SVGElementTagNameMap[K] => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v)); into.append(e); return e; };

/** Counts of creatures by distance. The two end bars also hold everything past them. */
export function distances(scores: Float32Array, { from, to, step }: Pick<Scale, 'from' | 'to' | 'step'> = SIZE.bar): number[] {
  const bars = Math.round((to - from) / step), counts = new Array<number>(bars).fill(0);
  for (const s of scores) { const i = Math.max(0, Math.min(bars - 1, Math.floor((s - from) / step))); counts[i]!++; }
  return counts;
}

const PAD = 18;
export class DistanceChart {
  #svg: SVGSVGElement; #bars: SVGRectElement[] = []; #text: HTMLElement; #key = ''; #scale = scaleOf(1); #full = 0;
  constructor(svg: SVGSVGElement, text: HTMLElement) { this.#svg = svg; this.#text = text; }
  /** How far the pace that is paid for gets a creature like these in one test. */
  set full(lengths: number) { if (lengths === this.#full) return; this.#full = lengths; this.#scale = scaleOf(lengths); this.clear(); }
  /** Draws the frame of the chart again when its size changes. */
  #lay(): { width: number; height: number } {
    const { clientWidth: width, clientHeight: height } = this.#svg, key = `${width} ${height}`, { from, to, step, mark, at } = this.#scale, bars = Math.round((to - from) / step);
    if (key !== this.#key) {
      this.#key = key; this.#svg.replaceChildren(); this.#svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const x = (at: number) => ((at - from) / (to - from)) * width, floor = height - PAD, middle = x(mark);
      this.#bars = Array.from({ length: bars }, (_, i) => make('rect', this.#svg, { x: x(from + i * step) + 1, width: Math.max(1, width / bars - 2), y: floor, height: 0, fill: from + i * step >= mark ? 'var(--acc)' : 'var(--mute)', rx: 1.5 }));
      make('line', this.#svg, { x1: 0, x2: width, y1: floor, y2: floor, stroke: 'var(--line)' });
      make('line', this.#svg, { x1: middle, x2: middle, y1: 0, y2: floor, stroke: 'var(--soft)', 'stroke-dasharray': '4 3' });
      for (const [place, words] of at) make('text', this.#svg, { x: x(place), y: height - 3, 'text-anchor': 'middle' }).textContent = words;
    }
    return { width, height };
  }
  /** Nothing is on the field yet, so the next drawing lays the frame again. */
  clear(): void { this.#key = ''; this.#svg.replaceChildren(); this.#text.textContent = ''; }
  draw(scores: Float32Array): void {
    const { height } = this.#lay(), { mark } = this.#scale, counts = distances(scores, this.#scale), most = Math.max(...counts), room = height - PAD - 4;
    counts.forEach((n, i) => { const tall = (n / most) * room; this.#bars[i]!.setAttribute('height', tall.toFixed(1)); this.#bars[i]!.setAttribute('y', (height - PAD - tall).toFixed(1)); });
    let over = 0; for (const s of scores) if (s >= mark) over++;
    this.#text.textContent = `${over.toLocaleString('en-GB')} of ${scores.length.toLocaleString('en-GB')} have walked.`;
  }
}

/** One small graph over the generations. A gap in a line stands where a value is null. */
export interface Graph {
  lines: readonly { at: readonly (readonly [generation: number, value: number | null])[]; /** The middle of the swarm, and the lesson before this one. */ soft?: boolean; old?: boolean }[];
  /** The value at the top, the value that gets a dashed line, and what is written beside that line, in one row or two. */
  top: number; line: number; name: readonly string[]; /** The value at the foot, if that is not 0. */ foot?: number;
  /** The last generation there is room for, and the one on screen, or 0. */
  last: number; shown: number;
  worlds: readonly Laid[]; /** The generation in which something begins that all lessons of its kind have, and what it is. */ turn?: { from: number; words: string } | undefined;
}
export function drawGraph(svg: SVGSVGElement, { lines, top, line, name, last, shown, worlds, foot = 0, turn }: Graph): void {
  const { clientWidth: width, clientHeight: height } = svg, floor = height - 2;
  if (!width) return;
  // Room at the left for what the dashed line means, and at the top for what changed, in two rows if it changed twice.
  const marks = worlds.flatMap((world, i) => { const all = i ? changes(worlds[i - 1]!, world) : []; return i && world.from <= last && all.length ? [{ from: world.from, words: all.length > 1 ? `${all[0]} +${all.length - 1}` : all[0]! }] : []; });
  if (turn && turn.from <= last) { marks.push(turn); marks.sort((a, b) => a.from - b.from); }
  const left = 42, head = marks.length > 1 ? 30 : 18, x = (g: number) => ((g - 1) / (last - 1)) * (width - left - 4) + left, y = (value: number) => floor - Math.max(0, Math.min(1.02, (value - foot) / (top - foot))) * (floor - head);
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
/** The dashed line stands at a round number with some room above it. */
export const roundUnder = (top: number): number => [0.2, 0.5, 1, 2, 5, 10, 20, 50].findLast((n) => n <= 0.8 * top) ?? 0.1;
/** How many generations a graph has room for. */
export const roomFor = (generations: number): number => Math.max(10, generations);

const places = (n: number) => (Math.abs(n) < 0.05 ? '0.0' : n.toFixed(1)), after = (n: number) => `after ${n} generation${n === 1 ? '' : 's'}`;
/** A share, in whole hundredths. */
export const percent = (share: number): string => `${Math.round(100 * share)}%`;
/** "stays up on 61 of 64 new starts and goes 34.2 body lengths" */
export const examWords = ({ upright, lengths, past }: Exam): string => past ? `climbs ${percent(past.climbs)} of its height and ducks to ${percent(past.ducks)}` : `stays up on ${upright} of ${EXAM.starts} new starts and goes ${places(lengths)} body lengths`;
/** The line of the exam, the grey one beside it if there is one, and how its last value reads. Then the frame that they stand in, and where something begins. */
interface Marked { of: (exam: Exam) => number; beside?: (exam: Exam) => number; says: (exam: Exam) => string; frame: Pick<Graph, 'top' | 'line' | 'name'> | null; turn?: Graph['turn'] }
const MARKED: Readonly<Record<Task, Marked>> = {
  walk: { of: (e) => e.lengths, says: (e) => places(e.lengths), frame: null },
  course: { of: (e) => 100 * e.past!.climbs, beside: (e) => 100 * e.past!.ducks, says: (e) => percent(e.past!.climbs), frame: { top: 140, line: 100, name: ['100%'] }, turn: { from: HURDLES.lesson.walks + 1, words: 'The course begins' } },
};
/** `before` is the lesson before this one, which stays as a pale line. The exam decides, and what the test says stands beside it. */
export function drawCurves(at: { exam: SVGSVGElement; examNow: HTMLElement; test: SVGSVGElement; costs: SVGSVGElement; costNow: HTMLElement; says: HTMLElement }, frame: Frame, curve: readonly Generation[], worlds: readonly Laid[], shown: number, before: readonly Generation[], task: Task): void {
  const { of, beside, says, frame: stands, turn } = MARKED[task], good = lengthsAt(frame, worlds.at(-1)?.limits.weight), line = (of: (g: Generation) => number, from = curve) => from.map((g) => [g.generation, of(g)] as const), marked = (from: readonly Generation[], as = of) => line((g) => as(g.exam!), from.filter((g) => g.exam)), last = roomFor(Math.max(curve.length, before.length)), both = [...curve, ...before];
  drawGraph(at.exam, { lines: [...(before.length ? [{ at: marked(before), old: true }] : []), ...(beside ? [{ at: marked(curve, beside), soft: true }] : []), { at: marked(curve) }], ...(stands ?? { top: Math.max(good * 1.2, ...both.map((g) => g.exam?.lengths ?? 0)), line: good, name: [String(Math.round(good)), 'good'] }), last, shown, worlds, turn });
  drawGraph(at.test, { lines: [...(before.length ? [{ at: line((g) => g.champion, before), old: true }] : []), { at: line((g) => g.median), soft: true }, { at: line((g) => g.champion) }], top: 1, line: SPEC.walk, name: [percent(SPEC.walk), 'walk'], last, shown, worlds, turn });
  // The first champions stumble, and what that costs them would leave no room for the rest.
  const paid = curve.slice(Math.min(curve.length - 1, 10)).map((g) => g.cost), top = Math.max(2, ...paid) * 1.1, round = roundUnder(top);
  drawGraph(at.costs, { lines: [...(before.length ? [{ at: line((g) => g.cost, before), old: true }] : []), { at: line((g) => g.cost) }], top, line: round, name: [String(round)], last, shown, worlds, turn });
  const now = curve.at(-1), was = before.findLast((g) => g.exam), known = curve.findLast((g) => g.exam); at.examNow.textContent = known ? says(known.exam!) : ''; at.costNow.textContent = now ? places(now.cost) : '';
  at.says.textContent = now ? `${known ? `A${after(known.generation).slice(1)} the champion ${examWords(known.exam!)}${passes(known.exam!) ? `, so it ${WORDS[task].does}` : ''}. ` : ''}In the test of generation ${now.generation} it kept up ${percent(now.champion)} of the pace it is paid for, and the middle of the swarm ${percent(now.median)}.${was ? ` The pale line is the champion of the lesson before, which came to ${says(was.exam!)} ${after(was.generation)}.` : ''}` : 'No generation has finished.';
}
