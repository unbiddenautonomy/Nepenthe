/** The Gait: how the champion moves, in numbers that work for any body, and how they changed while the swarm learned. */
import type { Frame } from '../core/body.ts';
import { costParts, COSTS, fallsWhenShoved, feetOf, GAIT, gaitOf, pushOf, type Cost, type Gait } from '../core/gait.ts';
import { SPEC } from '../core/spec.ts';
import { SHOVE, type Laid, type World } from '../core/world.ts';
import trained from '../zoo/gaits.json' with { type: 'json' };
import { lessonId, type Kind } from '../zoo/lesson.ts';
import { drawGraph, roomFor, roundUnder } from './charts.ts';
import { html, svg } from './make.ts';
import { pushesLike } from './words.ts';

const { seen } = GAIT, percent = (share: number) => `${Math.round(100 * share)}%`;
/** Two figures, or one place once a number is small: 34, 5.4, 0.97. */
const figures = (n: number) => (n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2));

/** What the sentence is made from. The gaits of the house creatures' champions are stored with no more than this. */
type Told = Pick<Gait, 'distance' | 'air' | 'dragged' | 'steps' | 'ended'>;
/** Why it moves as it does, in one sentence. The first rule that fits speaks, and none of them knows a creature's name. */
const RULES: readonly [(g: Told) => boolean, (g: Told) => string][] = [
  [(g) => g.distance <= -GAIT.least, () => 'It moves backwards.'],
  [(g) => g.distance < GAIT.least, () => 'It has not learned to move yet.'],
  [(g) => g.dragged >= 0.25, (g) => `It drags itself along, with its body on the floor ${percent(g.dragged)} of the time.`],
  [(g) => g.air >= 0.5, (g) => `It bounds, with every foot off the ground ${percent(g.air)} of the time.`],
  [(g) => g.air >= 0.25, (g) => `It hops, with every foot off the ground ${percent(g.air)} of the time.`],
  [(g) => g.air > 0.02, (g) => `It runs, with every foot off the ground ${percent(g.air)} of the time.`],
  [() => true, () => 'It walks: a foot is on the ground all the time.'],
];
/** And that it fell, if that ended its run. One that falls in the first half of its test has not shown yet how it moves. */
export const sentenceOf = (gait: Told): string => gait.ended && gait.steps < SPEC.world.episode / 2 ? `It sets out, and falls after ${(gait.steps * SPEC.world.dt).toFixed(1)} seconds.` : `${RULES.find(([fits]) => fits(gait))![1](gait)}${gait.ended ? ` It fell after ${(gait.steps * SPEC.world.dt).toFixed(1)} seconds.` : ''}`;

/** What a lesson offers to be measured. */
interface Lesson { readonly brains: ReadonlyMap<number, Float32Array>; readonly worlds: readonly Laid[]; worldAt(g: number): Laid; readonly showing: { generation: number; at: number } | null }
/** Measured on the twin, which takes a few milliseconds for a walk. */
interface Walked { brain: Float32Array; world: World; gait: Gait; /** What each part of its costs comes to, once somebody has looked. */ costs?: Record<Cost, number>; /** In how many of the shoved walks so far it fell. */ shaken: { walks: number; falls: number } }
/** How many walks with shoves are tried, and how many of them at a time, so that no frame waits long for them. */
const SHAKE = { walks: 20, together: 2, rest: 30 } as const;

/** The three graphs beside the exam and the test: a value of the gait, its name with the value in it, and where the dashed line stands. */
const GRAPHS = [
  { id: 'energy', name: 'Energy per distance', of: (g: Gait) => g.cost, says: figures, unit: '' },
  { id: 'air', name: 'Every foot off the ground', of: (g: Gait) => g.air, says: percent, unit: '' },
  { id: 'jolts', name: 'Jolts to the head', of: (g: Gait) => g.jolt, says: figures, unit: ' g' },
] as const;
/** What the graphs are called where one is picked. */
export const GRAPH_NAMES: Readonly<Record<string, string>> = { exam: 'Exam', distance: 'Test', costs: 'Costs', energy: 'Energy', air: 'In the air', jolts: 'Jolts' };
/** What each part of the costs is called, and what it is. */
const COST_NAMES: Readonly<Record<Cost, readonly [string, string]>> = {
  energy: ['Energy', 'The work of its muscles.'], effort: ['Holding on', 'Muscles that pull without a break.'], landing: ['Hard landings', 'A foot that has to carry nearly all of the body, or more.'], scuff: ['Scuffed feet', 'Feet that hit the floor at speed, or slide on it.'], shake: ['Shaking', 'Knocks that go through the whole body.'], haste: ['Haste', 'Muscles that change their mind all the time.'],
};

/** A sentence that goes on from another one's beginning. */
const start = (sentence: string) => sentence[0]!.toLowerCase() + sentence.slice(1);

export class GaitPanel {
  #walks = new Map<number, Walked>(); #frame: Frame | null = null; #says: HTMLElement; #facts: HTMLElement[]; #falls: SVGSVGElement; #cursor = svg('path', { class: 'now' }); #bars: SVGPathElement[] = []; #shown: Gait | null = null; #graphs: { svg: SVGSVGElement; value: HTMLElement }[]; #title: HTMLElement; #costs: { value: HTMLElement; bar: HTMLElement }[];

  constructor({ title, says, facts, costs, falls, graphs }: { title: HTMLElement; says: HTMLElement; facts: HTMLElement; costs: HTMLElement; falls: SVGSVGElement; graphs: HTMLElement }) {
    this.#costs = COSTS.map((cost) => { const [name, is] = COST_NAMES[cost], value = html('b', {}, '–'), bar = html('i', { 'aria-hidden': 'true' }); costs.append(html('div', {}, html('dt', {}, name), html('dd', {}, value, bar, html('span', {}, is)))); return { value, bar }; });
    this.#title = title; this.#says = says; this.#falls = falls;
    this.#facts = ([['Speed for its size', 'An unhurried walk is about 0.2. Animals change from a walk to a run at about 0.5.'], ['Energy per distance', 'A running animal spends less than 0.2, whatever its size.'], ['Jolts to the head', 'In gravities. A steady head has none.'], ['Push for its weight', ''], ['Falls when shoved', `Out of ${SHAKE.walks} walks with ${SHOVE.count} shoves each, at moments it cannot know.`]] as const).map(([name, beside]) => {
      const value = html('b', {}, '–'); facts.append(html('div', {}, html('dt', {}, name), html('dd', {}, value, html('span', {}, beside)))); return value;
    });
    this.#graphs = GRAPHS.map(({ id, name }) => { const value = html('b'), graph = svg('svg', { id: `${id}-graph`, role: 'img', 'aria-labelledby': `${id}-name`, preserveAspectRatio: 'none' }); graphs.append(html('figure', { 'data-graph': id }, html('figcaption', { id: `${id}-name` }, `${name} `, value), graph)); return { svg: graph, value }; });
  }
  /** Another creature stands on the field. */
  begin(frame: Frame, world: World, known: { id: string; kind: Kind }): void { this.#frame = frame; this.#walks.clear(); this.#shown = this.at = null; this.#facts.forEach((f) => { f.textContent = '–'; }); this.#push(frame, world); this.#rows(feetOf(frame).map(() => new Uint8Array(seen))); this.#title.textContent = 'The Gait'; 
    // Before anything runs, the house creatures have a champion from their recorded lesson to speak of.
    const taught = (trained as unknown as Partial<Record<string, Told>>)[lessonId(known.id, known.kind)]; this.#says.textContent = taught ? `In its recorded lesson it came to this. ${sentenceOf(taught)}` : 'Measured as soon as it walks.'; this.#pays(null);
    for (const g of this.#graphs) { g.svg.replaceChildren(); g.value.textContent = ''; } }

  /** The gait of the generation on screen, or of the last one before it that is known. */
  at: { generation: number; gait: Gait } | null = null;
  /** Measures what is new, the generation on screen first and no more than a few at a time, and says whether anything changed. */
  measure(lesson: Lesson): boolean {
    const now = lesson.showing?.generation ?? 0, due = [...lesson.brains.keys()].filter((g) => { const walk = this.#walks.get(g); return walk?.brain !== lesson.brains.get(g) || walk?.world !== lesson.worldAt(g); }).sort((a, b) => Number(b === now) - Number(a === now) || a - b).slice(0, 3);
    for (const g of due) { const world = lesson.worldAt(g), brain = lesson.brains.get(g)!; this.#walks.set(g, { brain, world, gait: gaitOf(this.#frame!, world, 'network', brain), shaken: { walks: 0, falls: 0 } }); }
    for (const g of this.#walks.keys()) if (!lesson.brains.has(g)) this.#walks.delete(g);
    return due.length > 0;
  }
  draw(lesson: Lesson, generations: number): void {
    const known = [...this.#walks].sort(([a], [b]) => a - b), shown = lesson.showing?.generation ?? 0, at = known.findLast(([g]) => g <= shown) ?? known[0];
    if (!at) return;
    const [generation, walked] = at, { gait } = walked; this.at = { generation, gait };
    if (gait !== this.#shown) {
      this.#shown = gait; this.#title.textContent = `The Gait of generation ${generation}`; this.#says.textContent = this.#frame!.sees ? `With nothing in its way, ${start(sentenceOf(gait))}` : sentenceOf(gait);
      this.#pays(walked.costs ??= costParts(this.#frame!, walked.world, 'network', walked.brain));
      [figures(gait.froude), gait.cost === null ? '–' : figures(gait.cost), figures(gait.jolt)].forEach((v, i) => { this.#facts[i]!.textContent = v; });
      this.#push(this.#frame!, walked.world); this.#facts[4]!.textContent = '–'; this.#shake(walked); this.#rows(gait.falls.map((f) => f.subarray(Math.max(0, gait.steps - seen), Math.max(seen, gait.steps))));
    }
    GRAPHS.forEach(({ of, says, unit }, i) => {
      const { svg, value } = this.#graphs[i]!, points = known.map(([g, w]) => [g, of(w.gait)] as const), sizes = points.flatMap(([, v]) => (v === null ? [] : [v])).sort((a, b) => a - b), now = of(gait);
      // A creature that has only just begun to move spends many times what it will spend later, and such a value may leave the graph at the top.
      const top = 1.6 * (sizes[Math.floor(0.7 * (sizes.length - 1))] ?? 1) || 1, line = roundUnder(top);
      value.textContent = now === null ? '–' : `${says(now)}${unit}`;
      drawGraph(svg, { lines: [{ at: points }], top: of === GRAPHS[1].of ? 1 : top, line: of === GRAPHS[1].of ? 0.5 : line, name: [of === GRAPHS[1].of ? '50%' : `${line}${unit}`], last: roomFor(generations), shown, worlds: lesson.worlds });
    });
  }
  /** What its walk costs it, each part beside the largest of them. */
  #pays(costs: Record<Cost, number> | null): void { const most = costs && Math.max(1, ...Object.values(costs)); COSTS.forEach((cost, i) => { const { value, bar } = this.#costs[i]!; value.textContent = costs ? figures(costs[cost]) : '–'; bar.style.width = `${costs ? (100 * costs[cost]) / most! : 0}%`; }); }
  #push(frame: Frame, world: World): void { const fact = this.#facts[3]!; fact.textContent = `${figures(pushOf(frame, world))}×`; fact.nextElementSibling!.textContent = `With its two hind feet. That is ${pushesLike(frame, world)}.`; }
  /** Shoves the walk on screen about, a few times between two frames. */
  #shake(walked: Walked): void {
    const { shaken, gait, brain, world } = walked, frame = this.#frame;
    if (!frame || this.#shown !== gait) return;
    if (shaken.walks >= SHAKE.walks) { this.#facts[4]!.textContent = String(shaken.falls); return; }
    setTimeout(() => {
      if (this.#frame !== frame || this.#shown !== gait) return;
      shaken.falls += fallsWhenShoved(frame, world, 'network', brain, Array.from({ length: SHAKE.together }, (_, i) => shaken.walks + i)); shaken.walks += SHAKE.together; this.#shake(walked);
    }, SHAKE.rest);
  }
  /** The last four seconds of the creature that walks on, written over and over from left to right. The line is where it is now. */
  live(falls: readonly Uint8Array[], at: number): void { this.#fill(falls); this.#cursor.setAttribute('d', `M${at % seen} 0V100`); }

  /** One bar a foot, from hind to fore, filled while that foot is down. */
  #rows(falls: readonly Uint8Array[]): void {
    const high = 100 / falls.length, down = falls.map((f) => f.reduce((n, on) => n + on, 0) / f.length);
    this.#falls.setAttribute('viewBox', `0 0 ${seen} 100`); this.#falls.style.height = `${falls.length * 16}px`; this.#cursor.setAttribute('d', '');
    this.#falls.setAttribute('aria-label', `How long each foot is on the ground, from hind to fore: ${down.map(percent).join(', ')} of the time`);
    this.#bars = falls.map(() => svg('path', { class: 'down' }));
    this.#falls.replaceChildren(...falls.map((_, row) => svg('rect', { class: 'track', x: 0, width: seen, y: row * high + 0.12 * high, height: 0.76 * high })), ...this.#bars, this.#cursor); this.#fill(falls);
  }
  #fill(falls: readonly Uint8Array[]): void {
    const high = 100 / falls.length;
    falls.forEach((f, row) => {
      let d = ''; for (let from = 0, i = 1; i <= f.length; i++) if (i === f.length || f[i] !== f[from]) { if (f[from]) d += `M${from} ${(row * high + 0.12 * high).toFixed(1)}h${i - from}v${(0.76 * high).toFixed(1)}h${from - i}z`; from = i; }
      this.#bars[row]!.setAttribute('d', d);
    });
  }
}
