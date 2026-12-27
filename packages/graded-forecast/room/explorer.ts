/** One model opened up: what it is, what it says for a city, what moved that forecast, and what it would say if it had been told something else. */
import { behind, chance, explain, inputsOf, type Opened, type Parts, type Topic, type Which } from '../core/explain.ts';
import { headline, type Judge, type League, type Place, type Today } from '../core/pack.ts';
import { about, CHANGES, isLarge, kindOf, lean, toldOf, type Any } from './about.ts';
import { byId, html, say } from './make.ts';
import { dayText, degrees, num, percent, signed } from './words.ts';
import { dayOf } from '../core/days.ts';

export interface Opens extends Which { topic: Topic; name: Any; judge: Judge; /** False while the visitor has not bet on this city and has not asked to see its forecast. */ may: boolean }
/** How many inputs get a row of their own. */
const KEEP = { temperature: 7, rain: 5 };

export class Explorer {
  readonly #places: readonly Place[]; readonly #today: Today; readonly #league: League; readonly #changed: (inputs: readonly number[] | null) => void;
  #files: Opened | null = null; #opens: Opens | null = null; #given: number[] = []; #inputs: number[] = [];

  /** `changed` hears the inputs of an open forecast each time that they change, and null when none is open. */
  constructor(o: { places: readonly Place[]; today: Today; league: League; see: () => void; changed: (inputs: readonly number[] | null) => void }) {
    this.#places = o.places; this.#today = o.today; this.#league = o.league; this.#changed = o.changed;
    byId('see').addEventListener('click', o.see);
    byId('changes').addEventListener('input', (e) => { this.#change(e.target as HTMLInputElement); });
    byId('changes').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) { this.#inputs = [...this.#given]; this.#sliders(); this.#draw(); byId('changes').querySelector('input')?.focus({ preventScroll: true }); } });
  }

  give(files: Opened): void { this.#files = files; if (this.#opens) this.show(this.#opens); }

  /** What the model said of this evening, as the job saved it. */
  #said(): number | null {
    const { topic, name, city, lead, evening } = this.#opens!, t = this.#today;
    return (topic === 'rain' ? t.rain[name as keyof Today['rain']]?.[city]?.[lead - 1] : t[evening ? 'pm' : 'am'][name as 'ai']?.[city]?.[lead - 1]) ?? null;
  }

  show(opens: Opens): void {
    this.#opens = opens;
    const { topic, name, city, lead, evening, may } = opens, place = this.#places[city]!, a = about(topic, name, this.#files), day = dayText(dayOf(this.#today.run) + lead), dry = topic === 'rain' && !place.rain;
    say(byId('model-name'), a.name); say(byId('how'), a.how);
    byId('facts').replaceChildren(...a.facts.map(([what, is]) => html('div', {}, html('dt', {}, what), html('dd', {}, is))));
    say(byId('chosen'), `${place.name}, ${day}${topic === 'temperature' ? (evening ? ', 5:30 PM' : ', 5:30 AM') : ''}`);
    byId('gate').hidden = may || dry;
    say(byId('see'), `Open its forecast for ${place.name}`);
    byId('why').hidden = byId('changes').hidden = !may && !dry;
    // The big trees speak some hours after ECMWF's files are out, so what they were told may be of the run before.
    this.#given = this.#files && !dry && (!isLarge(topic, name) || this.#files.grove.run === this.#today.run) ? inputsOf(this.#files, topic, name, opens) : [];
    this.#inputs = [...this.#given];
    if (!may || dry) { say(byId('model-says'), ''); byId('changes').replaceChildren(); byId('why').replaceChildren(...(dry ? [html('p', { class: 'soft' }, `Rain is not graded in ${place.name}, because its airport does not report round the clock. Pick another city.`)] : [])); this.#changed(null); return; }
    this.#sliders();
    this.#draw();
  }

  #names(): readonly string[] { return this.#files ? behind(this.#files, this.#opens!.topic, this.#opens!.name).inputs : []; }

  #sliders(): void {
    const { topic, name } = this.#opens!, names = this.#names(), may = this.#given.length ? CHANGES[topic][name] ?? [] : [];
    byId('changes').replaceChildren(...(may.length ? [html('h3', {}, 'What if it had been told something else?', html('button', { type: 'button', class: 'text' }, 'Put back'))] : []), ...may.map((what) => {
      const i = names.indexOf(what), told = toldOf(topic, what, name), x = this.#inputs[i]!, [min, max, step] = told.reach!(this.#given[i]!), id = `told-${what}`, input = html('input', { id, type: 'range', min, max, step, value: x, 'data-what': what, 'aria-valuetext': told.reads!(x) });
      return html('label', { for: id }, html('span', {}, told.name), html('output', { for: id }, told.reads!(x)), input);
    }));
  }

  #change(input: HTMLInputElement): void {
    const { topic, name } = this.#opens!, names = this.#names(), what = input.dataset['what']!, told = toldOf(topic, what, name), x = Number(input.value), at = (n: string) => names.indexOf(n);
    this.#inputs[at(what)] = x;
    // An input that is the gap between two others moves with them.
    for (const [gap, one, two] of [['difference', 'physics', 'ai'], ['momentum', 'week', 'month']] as const) if (at(gap) >= 0) this.#inputs[at(gap)] = Math.round((this.#inputs[at(one)]! - this.#inputs[at(two)]!) * 1000) / 1000;
    input.setAttribute('aria-valuetext', told.reads!(x));
    say(input.previousElementSibling!, told.reads!(x));
    this.#draw();
  }

  #draw(): void {
    const { topic, name, city, lead, evening } = this.#opens!, parts = this.#files ? explain(this.#files, topic, name, this.#opens!, this.#inputs, this.#today[evening ? 'pm' : 'am'].net[city]?.[lead - 1]) : null;
    if (parts) this.#steps(parts); else this.#record();
    this.#changed(this.#given.length ? this.#inputs : null);
  }

  /** The forecast as a stair: each input takes it from where the last one left it. */
  #steps({ start, steps, end }: Parts): void {
    const { topic, name, city, lead, evening } = this.#opens!, rain = topic === 'rain', names = this.#names(), keep = steps.length > KEEP[topic] + 2 ? KEEP[topic] + Number(!rain) : steps.length, small = steps.slice(keep);
    const shown = [...steps.slice(0, keep), ...(small.length ? [{ what: 'small', by: small.reduce((sum, s) => sum + s.by, 0) }] : [])], see = rain ? chance : (x: number) => x, stands = [start.at];
    for (const s of shown) stands.push(stands.at(-1)! + s.by);
    const at = stands.map(see), pad = rain ? 0 : Math.max(0.25, (Math.max(...at) - Math.min(...at)) * 0.06), low = rain ? 0 : Math.min(...at) - pad, high = rain ? Math.max(0.25, ...at) * 1.02 : Math.max(...at) + pad, x = (v: number) => ((v - low) / (high - low)) * 100;
    const reads = (v: number) => (rain ? percent(v) : degrees(v, 1)), changed = this.#inputs.some((v, i) => !Object.is(v, this.#given[i])), half = topic === 'temperature' && name === (this.#today[evening ? 'pm' : 'am'].team[city]?.[lead - 1] == null ? 'ours' : 'team') ? this.#today[evening ? 'pm' : 'am'].half[city]?.[lead - 1] : null;
    byId('model-says').replaceChildren(reads(see(end)), html('small', {}, changed ? 'if it had been told that' : half ? `give or take ${num(half, 1)}°, four times in five` : ''));
    const line = (label: string, under: string, a: number, b: number, value: string, kind: string) => {
      const bar = html('i');
      bar.style.left = `${Math.min(x(a), x(b)).toFixed(2)}%`; bar.style.width = `max(3px, ${Math.abs(x(a) - x(b)).toFixed(2)}%)`;
      return html('li', { class: kind }, html('span', {}, label, ...(under ? [html('small', {}, under)] : [])), html('div', {}, bar), html('b', {}, value));
    };
    const label = (what: string): [string, string] => {
      if (what === 'small') return [`${small.length} smaller ones`, ''];
      if (what === 'miss') return [toldOf(topic, what, name).name, 'over the last 30 days'];
      if (what === 'season') return [toldOf(topic, what, name).name, dayText(dayOf(this.#today.run) + lead).replace(/^\w+ /, '')];
      if (what === 'place') return [toldOf(topic, what, name).name, this.#places[city]!.name];
      const told = toldOf(topic, what, name), i = names.indexOf(what);
      return [told.name, i >= 0 && told.reads && !Number.isNaN(this.#inputs[i]) ? told.reads(this.#inputs[i]!) : i >= 0 ? 'not known' : ''];
    };
    const from = start.what === 'middle' ? 'Middle of the two models' : start.what === 'average' ? 'Average of the seven models' : start.what === 'ai' ? 'AI model says' : topic === 'rain' && name === 'trees' ? 'Usual in all rain cities' : 'Usual here at this hour';
    byId('why').replaceChildren(html('h3', {}, rain ? 'What moved it, in points of chance' : 'What moved it'), html('ol', { class: 'stairs' }, line(from, '', at[0]!, at[0]!, reads(at[0]!), 'end'),
      ...shown.map((s, i) => line(...label(s.what), at[i]!, at[i + 1]!, rain ? signed((at[i + 1]! - at[i]!) * 100) : `${signed(s.by, 2)}°`, s.by >= 0 ? 'up' : 'down')), line(changed ? 'With your changes' : 'Its forecast', '', at.at(-1)!, at.at(-1)!, reads(see(end)), 'end')));
  }

  /** ECMWF's models are too large to open in a page, and the simple ones have nothing to open. Their record is what can be seen. */
  #record(): void {
    const { topic, name, city, evening, judge } = this.#opens!, said = this.#said(), table = topic === 'temperature' ? this.#league.temperature[headline(this.#league)][judge] : this.#league.rain[headline(this.#league)], warm = topic === 'temperature', place = this.#places[city]!;
    byId('model-says').replaceChildren(warm ? degrees(said, 1) : percent(said));
    const own = table.cities.average[(table.forecasters as readonly Any[]).indexOf(name)]?.map((of) => of[city] ?? null) ?? [], most = Math.max(...own.map((x) => x ?? 0), 1e-9), bars = html('ol', { class: 'stairs' });
    own.forEach((x, l) => { const bar = html('i'); bar.style.left = '0'; bar.style.width = `${((x ?? 0) / most) * 100}%`; bars.append(html('li', {}, html('span', {}, `${l + 1} ${l ? 'days' : 'day'} ahead`), html('div', {}, bar), html('b', {}, warm ? degrees(x, 2) : num(x, 3)))); });
    const big = ['ai', 'physics'].includes(kindOf(name)), runs = this.#today[evening ? 'pm' : 'am'].recent?.[`${name}_30`]?.[city]?.[0], words: string[] = [];
    if (said === null) words.push('It has not spoken for this day yet. It waits for the other five weather models, which come about 13 hours after the run starts.');
    if (big) words.push('This one cannot be opened here: it works on the whole globe at once. What can be seen is its record.');
    if (warm && runs !== null && runs !== undefined) words.push(`Over the last 30 known days it ran ${lean(runs) === 'none' ? 'neither too warm nor too cold' : lean(runs)} here, a day ahead.`);
    byId('why').replaceChildren(...(words.length ? [html('p', { class: 'soft' }, words.join(' '))] : []), html('h3', {}, `Its ${warm ? 'average miss' : 'Brier score'} in ${place.name}${warm && judge === 'analysis' ? ', by ECMWF’s analysis' : ''}`), bars);
  }
}

