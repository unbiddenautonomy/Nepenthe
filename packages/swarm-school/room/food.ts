/** Food: the switch that makes a creature eat, its store, what it took of the food ahead of it and behind it, and the blindfold. */
import { FOOD } from '../core/food.ts';
import type { Walker } from '../core/walker.ts';
import eaters from '../zoo/eaters.json' with { type: 'json' };
import { html } from './make.ts';

export interface Eater { good: number; of: number; suits: boolean }
/** How many of each house creature's swarms learned to find their food. `npm run board` settled it. */
const EATERS: Readonly<Record<string, Eater>> = eaters;
/** A drawn creature may always try. */
export const canEat = (id: string): boolean => EATERS[id]?.suits ?? true;
/** What the panel of its world says under the switch. */
export function eaterWords(name: string, id: string): string {
  const known = EATERS[id], tried = known && `${known.good} of ${known.of} swarms of this creature learned to find their food`;
  return !known ? 'Nobody has tried this with a creature like yours.' : known.suits ? `${tried}.` : `The ${name} cannot do this yet: ${tried}.`;
}
/** Seconds, in words that a sentence can hold. */
const { practice, lesson, hunger } = FOOD;
export const isPractice = (eats: boolean, generation: number): boolean => eats && generation <= practice.generations;
/** What a run counts for, under the chart of the test. */
export const worthWords = (generation: number): string => (isPractice(true, generation) ? `In practice the way toward food counts, and ${practice.piece} of a body length for each piece.` : `In life the way ahead counts, less up to ${hunger} body lengths a second for an empty store.`);

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
export class FoodPanel {
  #store = html('i'); #full = html('b'); #cells: HTMLElement[]; #says = $('larder-says'); #key = '';
  /** `cover` is called with whether the creature on the field may sense its food. */
  constructor(cover: (blind: boolean) => void) {
    $('store').append(this.#store); $('store-now').append('Its store is ', this.#full);
    this.#cells = ['Food ahead that it ate', 'Food behind that it ate'].map((name) => { const value = html('b', {}, '–'); $('took').append(html('div', {}, html('dt', {}, name), html('dd', {}, value))); return value; });
    $<HTMLInputElement>('blind').addEventListener('change', (e) => cover((e.target as HTMLInputElement).checked));
  }
  /** Shows the panel for a creature that eats. The blindfold comes off with every new one. */
  begin(eats: boolean): void { $('larder').hidden = !eats; $<HTMLInputElement>('blind').checked = false; this.#key = ''; }
  write(walker: Walker, generation: number): void {
    const { full, eaten: { ahead, behind, ateAhead, ateBehind }, blind } = walker, percent = `${Math.round(100 * full)}% full`, rows = [`${ateAhead} of ${ahead}`, `${ateBehind} of ${behind}`], now = isPractice(true, generation), key = [percent, ...rows, now, blind].join();
    if (key === this.#key) return;
    this.#key = key; this.#store.style.width = `${(100 * full).toFixed(1)}%`; $('store').classList.toggle('low', full < 0.25); this.#full.textContent = percent; this.#cells.forEach((c, i) => { c.textContent = rows[i]!; });
    this.#says.textContent = `${now ? `Until generation ${practice.generations} it practises: its store fills by itself, and there is always food. After that it lives on what it finds.` : `It lives on what it finds. A piece fills half of its store, and being alive empties it. Under a quarter its muscles grow weak.`}${blind ? ' It is blindfolded, so it cannot tell where the food lies.' : ''}`;
  }
}
export const LESSON_LENGTH = lesson.generations;
