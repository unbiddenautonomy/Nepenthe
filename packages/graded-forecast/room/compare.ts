/** The page that sets the models side by side: six questions, one at a time, over the same days, cities and judge. */
import { dayOf } from '../core/days.ts';
import { behind, explain, inputsOf, OPENS, type Opened, type Topic } from '../core/explain.ts';
import { headline, type City, type League as Grades, type Place, type Today } from '../core/pack.ts';
import { about, kindOf, lean, toldOf, type Any } from './about.ts';
import { Differ } from './differ.ts';
import { League } from './league.ts';
import { byId, choice, html, say, tabs } from './make.ts';
import { spreads, winners, type Compared } from './marks.ts';
import type { fields, Scene } from './scene.ts';
import { Swarm } from './swarm.ts';
import { dayText, degrees, num } from './words.ts';

export interface CompareAround {
  today: Today; grades: Grades; places: readonly Place[]; scene: Scene; still: () => boolean; fields: ReturnType<typeof fields>;
  whole: (id: string) => Promise<City>; models: () => Promise<Opened>; may: (city: number) => boolean; /** Whether the site takes the visitors' guesses. */ crowd: boolean;
  /** Puts these marks on the map and brings it here, or gives it back. */
  map: (marks: Compared | null) => void;
  /** Goes to the city's forecast, and to why it is so. */
  explain: () => void;
}
type View = 'ranking' | 'winners' | 'fades' | 'everywhere' | 'alikes' | 'inside';
const ASKED = ['topic', 'ahead', 'where', 'judge'] as const, FILTERS: Record<View, readonly (typeof ASKED)[number][]> = { ranking: ASKED, winners: ['ahead'], fades: ['judge'], everywhere: ['ahead', 'judge'], alikes: ['ahead'], inside: ['topic'] };

export class Compare {
  readonly #o: CompareAround; readonly #league: League; readonly #differ: Differ; readonly #swarm = new Swarm(byId<HTMLCanvasElement>('swarm')); readonly #view_: (view: View) => void;
  #view: View = 'ranking'; #files: Opened | null = null; #among: 'weather' | 'all' = 'weather'; #marks: 'wins' | 'seven' = 'wins';

  constructor(o: CompareAround) {
    this.#o = o;
    const { scene } = o;
    byId('crowd').hidden = !o.crowd;
    this.#league = new League({ grades: o.grades, places: o.places, load: o.whole, still: o.still, pick: (name) => { scene.set({ name }); }, swap: () => { scene.set({ judge: scene.now.judge === 'airport' ? 'analysis' : 'airport' }); } });
    this.#differ = new Differ(o.grades, o.places, (city) => { scene.set({ city }); });
    byId('filters').append(...ASKED.map((f) => o.fields[f](scene)));
    choice<'wins' | 'seven'>(byId('marks'), [['wins', 'Who is closest'], ['seven', 'How far apart they are']], 'wins', (marks) => { this.#marks = marks; this.show(); });
    choice<'weather' | 'all'>(byId('among'), [['weather', 'Weather models'], ['all', 'Ours too']], 'weather', (among) => { this.#among = among; this.show(); });
    this.#view_ = tabs<View>(byId('views'), [['ranking', 'Ranking', 'Who is closest overall?'], ['winners', 'Map', 'Who wins in which city?'], ['fades', 'Days ahead', 'Who gets worse fastest?'], ['everywhere', 'City by city', 'How does each one do in each city?'], ['alikes', 'Look-alikes', 'Which ones say the same?'], ['inside', 'Inside our model', 'Which clues does it use?']], 'ranking', (view) => { this.#view = view; this.show(); });
    o.models().then((files) => { this.#files = files; this.show(); }, () => { say(byId('swarm-says'), 'Our models could not be loaded, so they cannot be opened. Everything else still works.'); });
  }

  open(view: View): void { this.#view_(view); }
  /** The map is given back while another page is open. */
  leave(): void { this.#o.map(null); }
  recolour(): void { this.#swarm.draw(); }

  show(): void {
    const look = this.#o.scene.now, view = this.#view, warm = look.topic === 'temperature';
    // Only the ranking and the clues are there for rain.
    for (const id of ['winners', 'fades', 'everywhere', 'alikes'] as const) byId(`${id}-tab`).hidden = !warm;
    if (!warm && view !== 'ranking' && view !== 'inside') { this.open('ranking'); return; }
    // A picture shows only the filters that change it.
    [...byId('filters').children].forEach((filter, i) => { (filter as HTMLElement).hidden = !FILTERS[view].includes(ASKED[i]!) || (!warm && ASKED[i] === 'judge'); });
    if (view === 'ranking') { this.#league.show(look); this.#showModel(); }
    if (view === 'winners') this.#showMap(); else this.#o.map(null);
    if (view === 'fades' || view === 'everywhere' || view === 'alikes') this.#differ.show(view, { lead: look.lead, judge: look.judge, name: look.name, city: look.city });
    if (view === 'inside') this.#showInside();
  }

  #showMap(): void {
    const { today, grades, scene } = this.#o, { lead } = scene.now, got = this.#marks === 'wins' ? winners(grades, headline(grades), lead, this.#among) : spreads(today, lead);
    byId('among-field').hidden = this.#marks !== 'wins';
    say(byId('winners-title'), got.title); say(byId('trust'), got.says);
    byId('won').replaceChildren(...got.won);
    this.#o.map(got);
  }

  /** The model that is picked: what it is, how it does as the days go on, and the way to its forecast. */
  #showModel(): void {
    const { scene, grades, places, today, may } = this.#o, { topic, name, city, all, lead, judge } = scene.now, a = about(topic, name, this.#files), warm = topic === 'temperature', period = headline(grades), table = warm ? grades.temperature[period][judge] : grades.rain[period], i = (table.forecasters as readonly Any[]).indexOf(name);
    const by = table.average.map((of, l) => (all ? of?.[i] : table.cities.average[i]?.[l]?.[city]) ?? null), most = Math.max(...by.map((x) => x ?? 0), 1e-9), bars = html('ol', { class: 'stairs' });
    by.forEach((x, l) => { const bar = html('i'); bar.style.width = `${((x ?? 0) / most) * 100}%`; bars.append(html('li', { class: l + 1 === lead ? 'here' : '' }, html('span', {}, `${l + 1} ${l ? 'days' : 'day'} ahead`), html('div', { class: kindOf(name) }, bar), html('b', {}, warm ? degrees(x, 2) : num(x, 3)))); });
    const runs = warm ? today.pm.recent?.[`${name}_30`]?.[city]?.[0] : null, on = html('button', { type: 'button', class: 'btn fill' }, `See why it says what it says`);
    on.addEventListener('click', () => { scene.set({ opens: name }); this.#o.explain(); });
    byId('open-model').replaceChildren(
      html('p', { class: 'by' }, html('i', { class: `dot ${kindOf(name)}` }), `${a.what}. Made by ${a.by === 'This project' ? 'this project' : a.by}.`), html('h3', { tabindex: -1 }, a.name), html('p', {}, a.how),
      html('dl', { class: 'told' }, ...a.facts.map(([what, is]) => html('div', {}, html('dt', {}, what), html('dd', {}, is)))),
      html('h4', {}, `${warm ? 'How far off it is' : 'Its rain score'}, ${all ? 'in all cities' : `in ${places[city]!.name}`}`), bars,
      ...(runs === null || runs === undefined ? [] : [html('p', { class: 'soft' }, `Over the last 30 known days in ${places[city]!.name} it ran ${lean(runs) === 'none' ? 'neither too warm nor too cold' : lean(runs)}.`)]),
      ...(OPENS[topic].includes(name) ? [html('div', { class: 'row' }, on), html('p', { class: 'soft' }, may(city) ? `Its forecast for ${places[city]!.name} on ${dayText(dayOf(today.run) + lead)}, clue by clue.` : `It opens the forecast page, where you can guess for ${places[city]!.name} first.`)] : warm && kindOf(name) !== 'best' && name !== 'same' ? [html('p', { class: 'soft' }, 'This one works on the whole globe at once, and is too large to open in a page.')] : []));
  }

  /** What the trees listen to, over five hundred forecasts. */
  #showInside(): void {
    const files = this.#files, { scene, may } = this.#o, look = scene.now, topic: Topic = look.topic, name: Any = topic === 'rain' ? 'trees' : 'grove';
    if (!files) return;
    const given = may(look.city) ? inputsOf(files, topic, name, look) : [], parts = given.length ? explain(files, topic, name, look, given) : null;
    byId('ring').hidden = !parts;
    const [first, second] = this.#swarm.show(files, topic, name, parts ? new Map(parts.steps.map((s) => [s.what, s.by])) : null).map((what) => `“${toldOf(topic, what, name).name}”`);
    say(byId('swarm-says'), `Our ${behind(files, topic, name).forest.trees.length} ${topic === 'rain' ? 'trees for rain' : 'trees'} listen most to ${first} and ${second}`);
  }
}
