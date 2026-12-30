/**
 * Two drawers. In its world are bars that can be dragged while a swarm learns, and the creature's muscles, which a tap
 * makes weak or slack. In its lesson are the dials of what a walk is paid for and how the swarm is taught.
 */
import type { Body, Frame } from '../core/body.ts';
import { SPEC } from '../core/spec.ts';
import { alike, DIALS, HOME, isHome, STOPS, STRENGTH, TURNS, type Dials, type Limits, type World } from '../core/world.ts';
import { ANIMALS, weightLike } from '../zoo/animals.ts';
import { LAME, type Kind } from '../zoo/lesson.ts';
import { TOUCH } from './look.ts';
import { html, svg } from './make.ts';
import { drawnAs, portrait, shapesOf, skinOf } from './skin.ts';
import { awayFrom } from './solo.ts';
import { triedWords, type Task } from './task.ts';
import { BAR_NAMES, DIAL_GROUPS, dialWord, inShort, LESSON_NAMES, list, OUTSIDE, paceWords, pushesLike, STOP_WORDS, turnedInShort } from './words.ts';

export type Lives = Pick<World, 'limits' | 'pull'>;
export interface Asks {
  /** Something was changed, and the lesson goes on. */
  change(next: Lives): void;
  /** Another recorded lesson was picked. */
  start(kind: Kind): void;
  /** From here on its creatures learn something else than to walk, or only that again. */
  teach(task: Task): void;
}
/** What the panel shows. In a recorded lesson nothing can be changed, so only the choice of a lesson is left: `kinds`, and the one that plays. `hurdles` is whether the room offers them. */
export interface Shown extends Lives { body: Body; frame: Frame; task: Task; hurdles: boolean; recorded: boolean; kinds: readonly Kind[]; kind: Kind }

type Bar = keyof typeof BAR_NAMES;
const BARS = Object.entries(BAR_NAMES) as [Bar, string][], TURNABLE = { ...STOPS, ...DIALS };
/** A tap goes round: whole, weak, slack, and whole again. */
const ROUND = [STRENGTH.whole, STRENGTH.weak, STRENGTH.slack] as const, NAMES = ['whole', 'weak', 'slack'] as const;
/** Where a weight stands on the size bar, as a share of it. Its stops are evenly spaced, and a weight between two stops stands where it does on a scale of ratios. */
function placeOf(weight: number): number { const { weight: stops } = STOPS, at = stops.findLastIndex((stop) => stop <= weight), low = stops[at], high = stops[at + 1]; return low === undefined ? -1 : high === undefined ? (weight > low ? 2 : 1) : (at + Math.log(weight / low) / Math.log(high / low)) / (stops.length - 1); }
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export class WorldPanel {
  /** The bar that was moved last. */
  bar: Bar = 'weight';
  #asks: Asks; #shown: Shown | null = null; #key = ''; #drawn: Body | null = null; #bars = new Map<Bar | keyof Dials, { input: HTMLInputElement; value: HTMLElement; says: HTMLElement }>(); #muscles: SVGGElement[] = [];
  #shoves = $<HTMLInputElement>('shoves'); #course = $<HTMLInputElement>('course-on'); #settings = $('settings'); #picture = $<SVGSVGElement>('muscles'); #animals = html('ul', { class: 'animals', 'aria-label': 'Real animals, where this creature pushes as hard for its weight as they do' });

  constructor(asks: Asks) {
    this.#asks = asks;
    const slider = (bar: Bar | keyof Dials, name: string, about = '') => {
      const id = `bar-${bar}`, value = html('b'), says = html('span', { class: 'soft' }, about), input = html('input', { id, type: 'range', min: 0, max: TURNABLE[bar].length - 1, step: 1 });
      input.addEventListener('input', () => this.#read(bar, Number(input.value)));
      input.addEventListener('change', () => { if (bar in STOPS) this.bar = bar as Bar; this.#set({ [bar]: TURNABLE[bar][Number(input.value)] }); });
      this.#bars.set(bar, { input, value, says }); return html('div', {}, html('label', { for: id }, name), value, input, ...(bar === 'weight' ? [this.#animals] : []), says);
    };
    $('bars').append(...BARS.map(([bar, name]) => slider(bar, name)));
    $('dials').append(...DIAL_GROUPS.map(([title, dials]) => html('section', {}, html('h3', {}, title), html('div', { class: 'bars' }, ...Object.entries(dials).map(([dial, [name, about]]) => slider(dial as keyof Dials, name, about))))));
    this.#shoves.addEventListener('change', () => this.#set({ shoves: this.#shoves.checked }));
    this.#settings.addEventListener('change', (e) => this.#asks.start((e.target as HTMLInputElement).value as Kind));
    this.#course.addEventListener('change', () => this.#asks.teach(this.#course.checked ? 'course' : 'walk'));
    $('home').addEventListener('click', () => { this.#set(Object.fromEntries(OUTSIDE.map((k) => [k, HOME[k]])), null); this.#bars.get(this.bar)!.input.focus(); });
    $('unturned').addEventListener('click', () => { this.#set(Object.fromEntries(TURNS.map((dial) => [dial, 1]))); this.#bars.get('pace')!.input.focus(); });
    $('whole').addEventListener('click', () => { this.#pull(() => 0); this.#muscles[0]?.focus(); });
    const of = (e: Event) => this.#muscles.indexOf((e.target as Element).closest('g')!);
    this.#picture.addEventListener('click', (e) => this.#tap(this.#near(e)));
    // One of the muscles can be reached with the Tab key, and the arrow keys go on from there.
    this.#picture.addEventListener('keydown', (e) => {
      const at = of(e), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (at < 0 || (!step && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault(); if (!step) { this.#tap(at); return; }
      const next = this.#muscles[(at + step + this.#muscles.length) % this.#muscles.length]!; this.#muscles[at]!.setAttribute('tabindex', '-1'); next.setAttribute('tabindex', '0'); next.focus();
    });
  }

  show(now: Shown): void {
    const { body, frame, task, limits, pull, hurdles, recorded, kinds, kind } = now, key = JSON.stringify([body.id, task, limits, pull && [...pull], hurdles, recorded, kinds, kind]); this.#shown = now;
    if (key === this.#key && body === this.#drawn) return;
    this.#key = key; $('world-now').textContent = inShort(now, task); $('alive').hidden = $('lesson').hidden = recorded; $('tasks').hidden = recorded || !hurdles;
    this.#course.checked = task === 'course'; $('course-tried').textContent = triedWords(body.id);
    const same = isHome(limits) && !pull; $('home').hidden = recorded || (alike(limits, HOME, OUTSIDE) && !pull); $('unturned').hidden = alike(limits, HOME, TURNS); $('lesson-now').textContent = turnedInShort(limits); $('paid').textContent = paceWords(limits.pace); this.#settings.hidden = !recorded || kinds.length < 2;
    $('measured').textContent = recorded && kind === 'lame' ? `From generation ${LAME.from} the muscles of one hind foot hang slack, and the swarm has to learn to walk without them.` : '';
    if (!same && !recorded) void import('../core/wobble.ts').then(({ wobble }) => { if (key === this.#key && !wobble(body, limits).ok) $('measured').textContent = 'In this world its body shakes itself apart. Thicker air helps, and so do fewer springs at one point.'; });
    this.#settings.querySelectorAll('label').forEach((l) => l.remove());
    this.#settings.append(...kinds.map((k) => html('label', {}, html('input', { type: 'radio', name: 'setting', value: k, checked: k === kind }), LESSON_NAMES[k])));
    for (const [bar, { input }] of this.#bars) { const at = (TURNABLE[bar] as readonly unknown[]).indexOf(limits[bar]); input.value = String(at); this.#read(bar, at); }
    this.#shoves.checked = limits.shoves;
    this.#animals.replaceChildren(...ANIMALS.map((animal) => ({ ...animal, place: placeOf(weightLike(frame, now, animal)) })).filter(({ place }) => place >= 0 && place <= 1).map(({ name, mass, push, feet, doing, by, at, place }) =>
      html('li', { style: `--at:${(100 * place).toFixed(1)}%` }, html('a', { href: at, target: '_blank', rel: 'noreferrer', title: `${name}${mass ? `, ${mass}` : ''}, ${doing}: ${feet === 2 ? 'both hind feet push' : 'one hind foot pushes'} with ${push} times its weight. ${by}` }, name))));
    if (body !== this.#drawn) this.#draw(body, frame);
    let weak = 0, slack = 0;
    this.#muscles.forEach((g, m) => {
      const at = ROUND.indexOf((pull?.[m] ?? STRENGTH.whole) as 1), name = NAMES[at]!; weak += Number(at === 1); slack += Number(at === 2);
      g.setAttribute('class', name); g.setAttribute('aria-label', `Muscle ${m + 1} of ${this.#muscles.length}, ${name}`);
    });
    $('whole').hidden = !weak && !slack;
    $('muscles-say').textContent = weak || slack ? `Of its ${this.#muscles.length} muscles, ${list([...(weak ? [`${weak} ${weak === 1 ? 'is' : 'are'} weak`] : []), ...(slack ? [`${slack} ${slack === 1 ? 'is' : 'are'} slack`] : [])])}.` : `All ${this.#muscles.length} muscles are whole. Tap one to make it weak, then slack, then whole again.`;
  }

  #read(bar: Bar | keyof Dials, at: number): void {
    const { input, value, says } = this.#bars.get(bar)!; if (!(bar in STOPS)) { input.setAttribute('aria-valuetext', value.textContent = dialWord(bar as keyof Dials, TURNABLE[bar][at] as number)); return; }
    const [word, sentence] = (STOP_WORDS[bar as Bar] as (stop: unknown) => readonly [string, string])(TURNABLE[bar][at]);
    value.textContent = word; says.textContent = bar === 'weight' ? `${sentence} For its weight it pushes ${pushesLike(this.#shown!.frame, { ...this.#shown!, limits: { ...this.#shown!.limits, weight: STOPS.weight[at]! } })}.` : sentence; input.setAttribute('aria-valuetext', word);
  }
  #set(some: Partial<Limits>, pull = this.#shown!.pull): void { this.#asks.change({ limits: { ...this.#shown!.limits, ...some }, pull }); }
  #tap(m: number): void { if (m >= 0) this.#pull((at, i) => (i === m ? (at + 1) % ROUND.length : at)); }
  #pull(to: (at: number, m: number) => number): void {
    const { limits, pull } = this.#shown!, next = Float32Array.from(this.#muscles, (_, m) => ROUND[to(ROUND.indexOf((pull?.[m] ?? STRENGTH.whole) as 1), m)]!);
    this.#asks.change({ limits, pull: next.some((s) => s !== STRENGTH.whole) ? next : null });
  }
  /** The muscle that a finger meant: the nearest one, because many of them cross. */
  #near(e: MouseEvent): number {
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.#picture.getScreenCTM()!.inverse()); let best = -1, least: number = TOUCH.most;
    this.#muscles.forEach((g, m) => {
      // Along its curve, in eight straight steps.
      const line = g.lastElementChild as SVGPathElement, long = line.getTotalLength(), at = Array.from({ length: 9 }, (_, i) => line.getPointAtLength((i / 8) * long)), away = Math.min(...at.slice(1).map((to, i) => awayFrom(x, y, at[i]!.x, at[i]!.y, to.x, to.y)));
      if (away < least) { least = away; best = m; }
    });
    return best;
  }
  /** The creature at rest, its bones and its muscles. A wider line behind each muscle shows where the keyboard is. */
  #draw(body: Body, frame: Frame): void {
    const tall = Math.max(...body.points.map(([, y]) => y)), wide = Math.max(...body.points.map(([x]) => x)), ends = (s: number) => { const [a, b] = [body.points[frame.a[s]!]!, body.points[frame.b[s]!]!]; return { x1: a[0], y1: tall - a[1], x2: b[0], y2: tall - b[1] }; };
    this.#drawn = body; this.#muscles = []; this.#picture.setAttribute('viewBox', `-1 -2.4 ${wide + 2} ${tall + 3.4}`); this.#picture.replaceChildren(svg('g', { class: 'hide', transform: `translate(0 ${tall}) scale(.1)` }, ...drawnAs(portrait(frame))));
    for (let s = 0; s < frame.springs; s++) if (frame.muscle[s]! < 0) this.#picture.append(svg('line', { ...ends(s), class: 'plain' }));
    shapesOf(skinOf(frame), { x: (p) => body.points[p]![0], y: (p) => tall - body.points[p]![1], one: 1 / SPEC.floor.cell }).muscles.forEach(({ d }, m) => { const g = svg('g', { role: 'button', tabindex: m ? -1 : 0 }, svg('path', { d, class: 'reach' }), svg('path', { d, class: 'pull' })); this.#muscles[m] = g; this.#picture.append(g); });
  }
}
