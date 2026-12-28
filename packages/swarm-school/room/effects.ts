/** What each bar does to the creature on the field, from the runs behind the bars. It is fetched when somebody opens it. */
import told from '../board/effects.json';
import { besides, MEASURES, type Bar, type Effects, type Measure, type Stop } from '../board/effects.ts';
import type { Middle } from '../board/results.ts';
import { num, type Strips } from '../board/rows.ts';
import type { Body } from '../core/body.ts';
import { STOPS, type World } from '../core/world.ts';
import { likeAnAnimal } from '../zoo/house.ts';
import { LESSON } from '../zoo/lesson.ts';
import { stripChart } from './board-charts.ts';
import { html } from './make.ts';
import { BAR_NAMES, list, STOP_WORDS } from './words.ts';

const known = told as unknown as Effects, { seeds } = known, BARS = Object.keys(BAR_NAMES) as Bar[];
const TITLES: Record<Measure, { title: string; unit: string; places: number; says: string; after: string }> = {
  lengths: { title: 'How far it goes in the exam', unit: 'lengths', places: 0, says: 'its distance in the exam', after: ' body lengths' },
  cost: { title: 'Energy per distance', unit: '', places: 2, says: 'its energy per distance', after: '' },
  air: { title: 'Time with every foot off the ground', unit: '%', places: 0, says: 'its time in the air', after: '%' },
};
/** What the visitor's own champion came to, and the world it did so in. */
export interface Own extends Pick<World, 'limits' | 'pull'> { generation: number; values: Record<Measure, number | null> }
export interface Shown { body: Body; bar: Bar; own: Own | null; /** Why it has no place beside the runs, if it has none. */ why: string }

const wordOf = (bar: Bar, stop: unknown): string => (STOP_WORDS[bar] as (stop: unknown) => readonly [string, string])(stop)[0], apart = (a: Middle, b: Middle) => (a.high ?? Infinity) < (b.low ?? Infinity) || (b.high ?? Infinity) < (a.low ?? Infinity);
/** What the runs say about a bar. Creatures that mostly fall say nothing about how one walks, so the measures are compared between the first and the last stop where at least half of the swarms made a good walker. A change counts once the two intervals stand apart. */
export function effectOf(bar: Bar, stops: readonly Stop[]): string {
  const at = (i: number) => `"${wordOf(bar, STOPS[bar][i])}"`, last = stops.length - 1, firm = [...stops.keys()].filter((i) => stops[i]!.good >= seeds / 2), from = firm[0] ?? 0, to = firm.at(-1) ?? 0, mean = (m: Measure, i: number) => stops[i]![m].middle.mean!;
  const ends = `At the first stop, ${at(0)}, ${stops[0]!.good} of ${seeds} swarms end with a good walker. At the last, ${at(last)}, ${stops[last]!.good} do.`; if (from === to) return ends;
  const moved = MEASURES.filter((m) => apart(stops[from]![m].middle, stops[to]![m].middle)), same = MEASURES.filter((m) => !moved.includes(m)).map((m) => TITLES[m].says), where = from === 0 && to === last ? 'From the first to the last' : `From ${at(from)} to ${at(to)}, between which most swarms walk well`;
  const says = moved.map((m) => { const { says, places, after } = TITLES[m], [a, b] = [mean(m, from), mean(m, to)]; return `${says} ${b < a ? 'falls' : 'rises'} from ${num(a, places)}${after === '%' ? after : ''} to ${num(b, places)}${after}`; });
  return `${ends} ${says.length ? `${where}, ${list(says)}.` : ''}${same.length ? `${says.length ? ' There' : `${where}, there`} is no clear change in ${same.length > 1 ? `${same.slice(0, -1).join(', ')} or ${same.at(-1)}` : same[0]}.` : ''}`;
}

export class EffectsPanel {
  #pick: HTMLElement; #note: HTMLElement; #says = html('p'); #charts = html('div', { class: 'charts' }); #beside = html('p'); #shown: Shown | null = null; #bar: Bar | null = null; #key = '';
  constructor(into: HTMLElement) {
    this.#pick = html('fieldset', { id: 'effects-bar' }, html('legend', {}, 'Bar'), ...BARS.map((bar) => html('label', {}, html('input', { type: 'radio', name: 'effects-bar', value: bar }), BAR_NAMES[bar])));
    this.#pick.addEventListener('change', (e) => { this.#bar = (e.target as HTMLInputElement).value as Bar; this.#draw(); });
    this.#note = html('div', { class: 'soft' }, this.#beside, html('p', {}, `${known.runs.toLocaleString('en-GB')} runs: ${seeds} swarms of ${LESSON.n} at every stop, each taught for ${LESSON.generations} generations. All the other bars stand as they do for an animal. A dot is one run, and the upright mark is the mean of the middle half, with its 95% interval.`)); into.append(this.#pick, this.#says, this.#charts);
  }
  /** Another creature, another champion, or a bar that was moved and that this shows from now on. */
  show(now: Shown): void { if (now.bar !== this.#shown?.bar) this.#bar = now.bar; this.#shown = now; this.#draw(); }
  #draw(): void {
    const { body, own, why } = this.#shown!, bar = this.#bar!, key = JSON.stringify([body.id, bar, own?.generation, own?.values, own?.limits, why]); if (key === this.#key) return;
    this.#key = key; const stops = known.each[body.id]?.[bar]; for (const input of this.#pick.querySelectorAll('input')) input.checked = input.value === bar;
    this.#pick.hidden = this.#charts.hidden = !stops; if (!stops) { this.#says.textContent = 'Nobody has taught a creature like yours at every stop. The runs behind the bars are of the house creatures.'; return; }
    const line = own && besides(body.id, bar, own) ? (STOPS[bar] as readonly unknown[]).indexOf(own.limits[bar]) : -1, home = likeAnAnimal(body.id)[bar], names = STOPS[bar].map((stop) => `${wordOf(bar, stop)}${stop === home ? ', its own' : ''}`);
    this.#says.textContent = effectOf(bar, stops);
    const strips = (m: Measure): Strips => ({ title: `${TITLES[m].title}`, unit: TITLES[m].unit, places: TITLES[m].places, lines: stops.map((stop, i) => ({ name: names[i]!, ...stop[m], series: 0, good: stop.good })) });
    // A champion that has only just begun to move spends many times what the runs did, and its ring would squeeze all of them into a corner.
    const fits = (m: Measure) => { const value = own!.values[m]; return value !== null && value <= 1.5 * Math.max(...stops.flatMap((s) => s[m].values.map((n) => n ?? 0))); }, off = line >= 0 && MEASURES.some((m) => !fits(m));
    this.#charts.replaceChildren(...MEASURES.map((m) => stripChart(strips(m), line < 0 || !fits(m) ? [] : [{ line, value: own!.values[m] }])), this.#note);
    this.#beside.textContent = line >= 0 ? `The ring is your champion on screen, at generation ${own!.generation}.${off ? ' Where there is none, it is still far off the scale.' : ''}` : (why || (own ? 'Your swarm has no ring here, because more than this bar stands elsewhere in its world.' : ''));
  }
}
