/** The Gait: how the champion moves, in numbers that work for any body, and how they changed while the swarm learned. */
import type { Frame } from '../core/body.ts';
import { feetOf, GAIT, gaitOf, pushOf, type Gait } from '../core/gait.ts';
import type { Ground } from '../core/ground.ts';
import { SPEC } from '../core/spec.ts';
import type { Laid } from '../gpu/scheduler.ts';
import { drawGraph, roomFor } from './charts.ts';
import { html, svg } from './make.ts';

const { episode } = SPEC.world, percent = (share: number) => `${Math.round(100 * share)}%`;
/** Two figures, or one place once a number is small: 34, 5.4, 0.97. */
const figures = (n: number) => (n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2));

/** Why it moves as it does, in one sentence. The first rule that fits speaks, and none of them knows a creature's name. */
const FREE = 'because energy, falls and weight cost it nothing';
const RULES: readonly [(g: Gait) => boolean, (g: Gait) => string][] = [
  [(g) => g.distance <= -GAIT.least, () => 'It moves backwards.'],
  [(g) => g.distance < GAIT.least, () => 'It has not learned to move yet.'],
  [(g) => g.dragged >= 0.25, (g) => `It drags itself along, with its body on the floor ${percent(g.dragged)} of the time.`],
  [(g) => g.air >= 0.5, (g) => `It bounds, with every foot off the ground ${percent(g.air)} of the time, ${FREE}.`],
  [(g) => g.air >= 0.25, (g) => `It springs along, with every foot off the ground ${percent(g.air)} of the time, ${FREE}.`],
  [() => true, (g) => `It keeps a foot on the ground ${percent(1 - g.air)} of the time.`],
];
export const sentenceOf = (gait: Gait): string => RULES.find(([fits]) => fits(gait))![1](gait);

/** What a lesson offers to be measured. */
interface Lesson { readonly brains: ReadonlyMap<number, Float32Array>; readonly floors: readonly Laid[]; floorOf(g: number): Laid; readonly showing: { generation: number; at: number } | null }
/** Measured on the twin, which takes a few milliseconds for a walk. */
interface Walked { brain: Float32Array; ground: Ground; gait: Gait }

/** The three graphs beside the distance: a value of the gait, its name with the value in it, and where the dashed line stands. */
const GRAPHS = [
  { id: 'energy', name: 'Energy per distance', of: (g: Gait) => g.cost, says: figures, unit: '' },
  { id: 'air', name: 'Every foot off the ground', of: (g: Gait) => g.air, says: percent, unit: '' },
  { id: 'jolts', name: 'Jolts to the head', of: (g: Gait) => g.jolt, says: figures, unit: ' g' },
] as const;
/** What the graphs are called where one is picked. */
export const GRAPH_NAMES: Readonly<Record<string, string>> = { distance: 'Distance', energy: 'Energy', air: 'In the air', jolts: 'Jolts' };
/** The dashed line stands at a round number with some room above it. */
const mark = (top: number): number => [0.2, 0.5, 1, 2, 5, 10, 20, 50].findLast((n) => n <= 0.8 * top) ?? 0.1;

export class GaitPanel {
  #walks = new Map<number, Walked>(); #frame: Frame | null = null; #says: HTMLElement; #facts: HTMLElement[]; #falls: SVGSVGElement; #cursor = svg('path', { class: 'now' }); #shown: Gait | null = null; #graphs: { svg: SVGSVGElement; value: HTMLElement }[]; #title: HTMLElement;

  constructor({ title, says, facts, falls, graphs }: { title: HTMLElement; says: HTMLElement; facts: HTMLElement; falls: SVGSVGElement; graphs: HTMLElement }) {
    this.#title = title; this.#says = says; this.#falls = falls;
    this.#facts = ([['Speed for its size', 'People change from a walk to a run at about 0.5.'], ['Energy per distance', 'A running animal spends less than 0.2, whatever its size.'], ['Jolts to the head', 'In gravities. A steady head has none.'], ['Push for its weight', 'A real dog that jumps pushes with about 3 times its weight.']] as const).map(([name, beside]) => {
      const value = html('b', {}, '–'); facts.append(html('div', {}, html('dt', {}, name), html('dd', {}, value, html('span', {}, beside)))); return value;
    });
    this.#graphs = GRAPHS.map(({ id, name }) => { const value = html('b'), graph = svg('svg', { id: `${id}-graph`, role: 'img', 'aria-labelledby': `${id}-name`, preserveAspectRatio: 'none' }); graphs.append(html('figure', { 'data-graph': id }, html('figcaption', { id: `${id}-name` }, `${name} `, value), graph)); return { svg: graph, value }; });
  }
  /** Another creature stands on the field. */
  begin(frame: Frame): void { this.#frame = frame; this.#walks.clear(); this.#shown = this.at = null; this.#facts.forEach((f, i) => { f.textContent = i === 3 ? `${figures(pushOf(frame))}×` : '–'; }); this.#rows(feetOf(frame).map(() => new Uint8Array(episode))); this.#title.textContent = 'The Gait'; this.#says.textContent = 'Measured as soon as it walks.'; for (const g of this.#graphs) { g.svg.replaceChildren(); g.value.textContent = ''; } }

  /** The gait of the generation on screen, or of the last one before it that is known. */
  at: { generation: number; gait: Gait } | null = null;
  /** Measures what is new, the generation on screen first and no more than a few at a time, and says whether anything changed. */
  measure(lesson: Lesson): boolean {
    const now = lesson.showing?.generation ?? 0, due = [...lesson.brains.keys()].filter((g) => { const walk = this.#walks.get(g); return walk?.brain !== lesson.brains.get(g) || walk?.ground !== lesson.floorOf(g).ground; }).sort((a, b) => Number(b === now) - Number(a === now) || a - b).slice(0, 3);
    for (const g of due) { const { ground } = lesson.floorOf(g), brain = lesson.brains.get(g)!; this.#walks.set(g, { brain, ground, gait: gaitOf(this.#frame!, ground, 'network', brain) }); }
    for (const g of this.#walks.keys()) if (!lesson.brains.has(g)) this.#walks.delete(g);
    return due.length > 0;
  }
  draw(lesson: Lesson, generations: number): void {
    const known = [...this.#walks].sort(([a], [b]) => a - b), shown = lesson.showing?.generation ?? 0, at = known.findLast(([g]) => g <= shown) ?? known[0];
    if (!at) return;
    const [generation, { gait }] = at; this.at = { generation, gait };
    if (gait !== this.#shown) {
      this.#shown = gait; this.#title.textContent = `The Gait of generation ${generation}`; this.#says.textContent = sentenceOf(gait);
      [figures(gait.froude), gait.cost === null ? '–' : figures(gait.cost), figures(gait.jolt)].forEach((v, i) => { this.#facts[i]!.textContent = v; });
      this.#rows(gait.falls);
    }
    GRAPHS.forEach(({ of, says, unit }, i) => {
      const { svg, value } = this.#graphs[i]!, points = known.map(([g, w]) => [g, of(w.gait)] as const), sizes = points.flatMap(([, v]) => (v === null ? [] : [v])).sort((a, b) => a - b), now = of(gait);
      // A creature that has only just begun to move spends many times what it will spend later, and such a value may leave the graph at the top.
      const top = 1.6 * (sizes[Math.floor(0.7 * (sizes.length - 1))] ?? 1) || 1, line = mark(top);
      value.textContent = now === null ? '–' : `${says(now)}${unit}`;
      drawGraph(svg, { lines: [{ at: points }], top: of === GRAPHS[1].of ? 1 : top, line: of === GRAPHS[1].of ? 0.5 : line, name: [of === GRAPHS[1].of ? '50%' : `${line}${unit}`], last: roomFor(generations), shown, floors: lesson.floors });
    });
  }
  /** A line through the footfalls, where the champion on the field is now. */
  follow(showing: { generation: number; at: number } | null): void { const on = showing && this.at?.generation === showing.generation; this.#cursor.setAttribute('d', on ? `M${showing.at} 0V100` : ''); }

  /** One bar a foot, from hind to fore, filled while that foot is down. */
  #rows(falls: readonly Uint8Array[]): void {
    const high = 100 / falls.length, down = falls.map((f) => f.reduce((n, on) => n + on, 0) / f.length);
    this.#falls.setAttribute('viewBox', `0 0 ${episode} 100`); this.#falls.style.height = `${falls.length * 16}px`;
    this.#falls.setAttribute('aria-label', `How long each foot is on the ground, from hind to fore: ${down.map(percent).join(', ')} of the time`);
    this.#falls.replaceChildren(...falls.flatMap((f, row) => {
      let d = ''; for (let from = 0, i = 1; i <= f.length; i++) if (i === f.length || f[i] !== f[from]) { if (f[from]) d += `M${from} ${(row * high + 0.12 * high).toFixed(1)}h${i - from}v${(0.76 * high).toFixed(1)}h${from - i}z`; from = i; }
      return [svg('rect', { class: 'track', x: 0, width: episode, y: row * high + 0.12 * high, height: 0.76 * high }), svg('path', { class: 'down', d })];
    }), this.#cursor);
  }
}
