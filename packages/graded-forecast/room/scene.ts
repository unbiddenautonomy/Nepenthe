/** What the whole room is looking at. Every page reads it, and a change on one page is a change on all of them. */
import { OPENS, type Topic } from '../core/explain.ts';
import type { Judge, Place, Today } from '../core/pack.ts';
import { dayOf } from '../core/days.ts';
import { ALL_LEADS } from '../core/score.ts';
import { SHORT, type Any } from './about.ts';
import { html } from './make.ts';
import { dayText } from './words.ts';

export interface Look {
  city: number; topic: Topic; /** Days after the run began. */ lead: number; evening: boolean; judge: Judge;
  /** Whether the models are compared over all cities, or in the one that is open. */
  all: boolean;
  /** The model that stands out where they are compared, and the one whose forecast is taken apart. */
  name: Any; opens: Any;
}

export class Scene {
  readonly #ears = new Set<(was: Look) => void>(); #now: Look;
  constructor(now: Look) { this.#now = now; }
  get now(): Look { return this.#now; }
  hear(ear: (was: Look) => void): void { this.#ears.add(ear); }
  set(change: Partial<Look>): void {
    const was = this.#now, best: Partial<Look> = change.topic && change.topic !== was.topic ? { name: OPENS[change.topic][0]!, opens: OPENS[change.topic][0]! } : {};
    this.#now = { ...was, ...best, ...change };
    for (const ear of this.#ears) ear(was);
  }
}

/** A list to choose from, with its name above it. It follows the scene. */
type Field = (scene: Scene) => HTMLElement;
function field<T extends string | number>(name: string, id: string, of: (s: Look) => readonly (readonly [T, string])[], get: (s: Look) => T, set: (v: T) => Partial<Look>, when: (s: Look) => boolean = () => true): Field {
  return (scene) => {
    const list = html('select', { class: 'btn', 'data-of': id }), root = html('label', { class: 'field' }, html('span', {}, name), list);
    let had = '';
    const show = () => {
      const all = of(scene.now), key = all.map(([, text]) => text).join();
      if (key !== had) { had = key; list.replaceChildren(...all.map(([v, text]) => html('option', { value: v }, text))); }
      list.value = String(get(scene.now)); root.hidden = !when(scene.now);
    };
    list.addEventListener('change', () => { scene.set(set(of(scene.now).find(([v]) => String(v) === list.value)![0])); });
    scene.hear(show); show();
    return root;
  };
}

export function fields(places: readonly Place[], today: Today): Record<'city' | 'where' | 'day' | 'ahead' | 'hour' | 'topic' | 'judge' | 'model', Field> {
  const cities = places.map((p, n) => [n, p.name] as const).sort(([, a], [, b]) => a.localeCompare(b)), warm = (s: Look) => s.topic === 'temperature';
  return {
    city: field<number>('City', 'city', () => cities, (s) => s.city, (city) => ({ city })),
    where: field<number>('Where', 'where', (s) => [[-1, warm(s) ? `All ${places.length} cities` : `All ${places.filter((p) => p.rain).length} rain cities`], ...cities], (s) => (s.all ? -1 : s.city), (city) => (city < 0 ? { all: true } : { all: false, city })),
    day: field<number>('Day', 'day', () => ALL_LEADS.map((l) => [l, dayText(dayOf(today.run) + l)] as const), (s) => s.lead, (lead) => ({ lead })),
    ahead: field<number>('How far ahead', 'ahead', () => ALL_LEADS.map((l) => [l, `${l} ${l > 1 ? 'days' : 'day'} ahead`] as const), (s) => s.lead, (lead) => ({ lead })),
    hour: field<number>('Time', 'hour', () => [[1, '5:30 PM'], [0, '5:30 AM']], (s) => Number(s.evening), (x) => ({ evening: x === 1 }), warm),
    topic: field<Topic>('Forecast of', 'topic', () => [['temperature', 'Temperature'], ['rain', 'Chance of rain']], (s) => s.topic, (topic) => ({ topic })),
    judge: field<Judge>('Checked against', 'judge', () => [['airport', 'Airport thermometers'], ['analysis', 'ECMWF’s own analysis']], (s) => s.judge, (judge) => ({ judge }), warm),
    model: field<Any>('Model', 'model', (s) => OPENS[s.topic].map((name) => [name, SHORT[s.topic][name]![0]] as const), (s) => s.opens, (opens) => ({ opens })),
  };
}
