/** The second half of the room: the league, the model that is open, five hundred past forecasts, and the bench. They share one city, one day ahead and one model. */
import { dayOf, openDay } from '../core/days.ts';
import { explain, OPENS, type Models, type Topic } from '../core/explain.ts';
import type { Files } from '../core/files.ts';
import { ALL_LEADS } from '../core/score.ts';
import type { City, Judge, League as Grades, Place, Today } from '../core/pack.ts';
import type { Trees } from '../core/trees.ts';
import { SHORT, type Any } from './about.ts';
import { CorrectionBench } from './bench.ts';
import { Explorer, type Opens } from './explorer.ts';
import { League } from './league.ts';
import { byId, choice, html, say } from './make.ts';
import { Swarm } from './swarm.ts';
import { dayText } from './words.ts';

export interface Around {
  files: Files; today: Today; grades: Grades; places: readonly Place[]; city: number; judge: Judge; now: () => number; still: () => boolean; history: (id: string) => Promise<City>;
  /** Opens a city everywhere on the page. */
  open: (city: number) => void;
  /** Whether a city's forecast may be on screen: the visitor has bet on it, or has asked to see it. */
  may: (city: number) => boolean; see: (city: number) => void;
  /** Hears each time that something else is open. */
  moved: () => void;
}

export class Lab {
  readonly #o: Around; readonly #league: League; readonly #explorer: Explorer; readonly #swarm = new Swarm(byId<HTMLCanvasElement>('swarm')); readonly #bench = new CorrectionBench(); readonly #everywhere: (where: 'all' | 'one') => void; readonly #days: (lead: number) => void; readonly #judges: (judge: Judge) => void;
  #files: { models: Models; trees: Trees } | null = null; #reading: Promise<{ models: Models; trees: Trees }> | null = null; #inputs: readonly number[] | null = null; #inView = false;
  #topic: Topic = 'temperature'; #lead: number; #judge: Judge; #all = true; #evening = true; #name: Any = 'ours'; #city: number;

  constructor(o: Around) {
    this.#o = o; this.#city = o.city; this.#judge = o.judge;
    // It opens on the evening that can be bet on.
    const ahead = openDay(o.now()) - dayOf(o.today.run);
    this.#lead = ahead >= 1 && ahead <= 5 ? ahead : 1;
    this.#league = new League({ grades: o.grades, places: o.places, load: o.history, still: o.still, open: o.open, pick: (name) => { this.#name = name; this.#show(); } });
    this.#explorer = new Explorer({ places: o.places, today: o.today, league: o.grades, see: () => { o.see(this.#city); byId('model-name').focus({ preventScroll: true }); }, changed: (inputs) => { this.#inputs = inputs; this.#drawSwarm(); } });
    choice<Topic>(byId('topic'), [['temperature', 'Temperature'], ['rain', 'Rain']], this.#topic, (topic) => { this.#topic = topic; if (!SHORT[topic][this.#name] || topic === 'rain') this.#name = 'ours'; this.#show(); });
    this.#days = choice<number>(byId('lead-of'), ALL_LEADS.map((l) => [l, dayText(dayOf(o.today.run) + l).replace(/ \w+$/, '')] as const), this.#lead, (lead) => { this.#lead = lead; this.#show(); });
    this.#judges = choice<Judge>(byId('judge'), [['airport', 'Airport thermometers'], ['analysis', 'ECMWF’s analysis']], this.#judge, (judge) => { this.#judge = judge; this.#show(); });
    this.#everywhere = choice<'all' | 'one'>(byId('where-of'), [['all', 'All cities'], ['one', o.places[o.city]!.name]], 'all', (where) => { this.#all = where === 'all'; this.#show(); });
    choice<number>(byId('hour-of'), [[0, '5:30 AM'], [1, '5:30 PM']], 1, (hour) => { this.#evening = hour === 1; this.#show(); });
    const pick = byId<HTMLSelectElement>('lab-city');
    pick.append(...o.places.map((p, n) => [p.name, n] as const).sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => html('option', { value: n }, name)));
    pick.addEventListener('change', () => { o.open(Number(pick.value)); });
    // The models are a third of a megabyte, so they are read when somebody gets here.
    const lab = byId('lab'), watch = new IntersectionObserver((seen) => { if (!seen.some((s) => s.isIntersecting)) return; watch.disconnect(); this.#inView = true; void this.#read(); void this.#showBench(); }, { rootMargin: '300px' });
    lab.hidden = byId('bench').hidden = false;
    this.move(o.city);
    watch.observe(lab);
  }

  move(city: number): void {
    this.#city = city;
    byId<HTMLSelectElement>('lab-city').value = String(city);
    say(byId('where-of').querySelectorAll('button')[1]!, this.#o.places[city]!.name);
    this.#everywhere(this.#all ? 'all' : 'one'); this.#days(this.#lead);
    this.#show();
  }

  setJudge(judge: Judge): void { this.#judge = judge; this.#judges(judge); this.#show(); }

  /** Draws the plot again, after the theme has changed. */
  recolour(): void { this.#swarm.draw(); }

  /** Our own models, read once. After a failure they can be asked for again. */
  models(): Promise<{ models: Models; trees: Trees }> {
    this.#reading ??= Promise.all([this.#o.files.json<Models>('models.json'), this.#o.files.json<Trees>('trees.json')]).then(([models, trees]) => ({ models, trees }));
    this.#reading.catch(() => { this.#reading = null; });
    return this.#reading;
  }

  scene(): Opens { return { topic: this.#topic, name: this.#name, city: this.#city, lead: this.#lead, evening: this.#evening, judge: this.#judge, may: this.#o.may(this.#city) }; }

  async #read(): Promise<void> {
    try {
      this.#files = await this.models();
      this.#explorer.give(this.#files);
    } catch { say(byId('swarm-says'), 'The models could not be loaded, so they cannot be opened. The league still works.'); }
  }

  #show(): void {
    const topic = this.#topic;
    byId('judge').hidden = topic === 'rain'; byId('hour-of').hidden = topic === 'rain';
    this.#league.show({ topic, lead: this.#lead, judge: this.#judge, city: this.#all ? null : this.#city, name: this.#name });
    this.#explorer.show(this.scene());
    void this.#showBench();
    this.#o.moved();
  }

  #drawSwarm(): void {
    const files = this.#files, trees: Any = this.#topic === 'temperature' ? 'ours' : 'trees', open = this.#name === trees;
    if (!files) return;
    byId('big-picture').hidden = false;
    const which = { city: this.#city, lead: this.#lead, evening: this.#evening }, parts = open && this.#inputs ? explain(files.models, files.trees, this.#topic, trees as (typeof OPENS)[Topic][number], which, this.#inputs) : null;
    byId('ring').hidden = !parts;
    say(byId('swarm-says'), `Which inputs our ${files.trees[this.#topic].trees.length} trees for ${this.#topic} listen to, strongest first.`);
    this.#swarm.show(files.models, this.#topic, parts ? new Map(parts.steps.map((s) => [s.what, s.by])) : null);
  }

  async #showBench(): Promise<void> {
    if (!this.#inView) return;
    const n = this.#city, lead = this.#lead, place = this.#o.places[n]!;
    try { const city = await this.#o.history(place.id); if (n === this.#city && lead === this.#lead) this.#bench.show(city, place, lead); } catch { say(byId('bench-says'), 'The city’s history could not be loaded. Pick the city again to try once more.'); }
  }
}
