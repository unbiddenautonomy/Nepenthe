/** Why one of our models says what it says: where it starts, what each clue adds, where it ends, and what it would say if it had been told something else. */
import { behind, chance, explain, inputsOf, type Opened, type Parts, type Topic } from '../core/explain.ts';
import type { Place, Today } from '../core/pack.ts';
import { calledOf, CHANGES, isLarge, toldOf } from './about.ts';
import { byId, html, say } from './make.ts';
import type { Look } from './scene.ts';
import { dayText, degrees, num, percent, signed } from './words.ts';
import { dayOf } from '../core/days.ts';

/** How many clues get a row of their own. */
const KEEP: Record<Topic, number> = { temperature: 7, rain: 5 };

export class Why {
  readonly #places: readonly Place[]; readonly #today: Today;
  #files: Opened | null = null; #look: Look | null = null; #given: number[] = []; #inputs: number[] = [];

  constructor(places: readonly Place[], today: Today) {
    this.#places = places; this.#today = today;
    byId('changes').addEventListener('input', (e) => { this.#change(e.target as HTMLInputElement); });
    byId('changes').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) { this.#inputs = [...this.#given]; this.#sliders(); this.#draw(); byId('changes').querySelector('input')?.focus({ preventScroll: true }); } });
  }

  show(files: Opened, look: Look): void {
    this.#files = files; this.#look = look;
    const { topic, opens, city } = look, dry = topic === 'rain' && !this.#places[city]!.rain;
    // The large trees speak some hours after ECMWF's files are out, so what they were told may be of the run before.
    this.#given = !dry && (!isLarge(topic, opens) || files.grove.run === this.#today.run) ? inputsOf(files, topic, opens, look) : [];
    this.#inputs = [...this.#given];
    if (dry) this.#silent(`Rain is not graded in ${this.#places[city]!.name}, because its airport does not report round the clock. Pick another city.`); else { this.#sliders(); this.#draw(); }
  }

  #silent(text: string): void { say(byId('why-title'), text); say(byId('why-says'), ''); byId('stairs').replaceChildren(); byId('changes').replaceChildren(); }
  #names(): readonly string[] { return behind(this.#files!, this.#look!.topic, this.#look!.opens).inputs; }

  #sliders(): void {
    const { topic, opens } = this.#look!, names = this.#names(), may = this.#given.length ? CHANGES[topic][opens] ?? [] : [];
    byId('changes').replaceChildren(...(may.length ? [html('h3', {}, 'What if it had been told something else?', html('button', { type: 'button', class: 'text' }, 'Put back'))] : []), ...may.map((what) => {
      const i = names.indexOf(what), told = toldOf(topic, what, opens), x = this.#inputs[i]!, [min, max, step] = told.reach!(this.#given[i]!), id = `told-${what}`, input = html('input', { id, type: 'range', min, max, step, value: x, 'data-what': what, 'aria-valuetext': told.reads!(x) });
      return html('label', { for: id }, html('span', {}, told.name), html('output', { for: id }, told.reads!(x)), input);
    }));
  }

  #change(input: HTMLInputElement): void {
    const { topic, opens } = this.#look!, names = this.#names(), what = input.dataset['what']!, told = toldOf(topic, what, opens), x = Number(input.value), at = (n: string) => names.indexOf(n);
    this.#inputs[at(what)] = x;
    // An input that is the gap between two others moves with them.
    for (const [gap, one, two] of [['difference', 'physics', 'ai'], ['momentum', 'week', 'month']] as const) if (at(gap) >= 0) this.#inputs[at(gap)] = Math.round((this.#inputs[at(one)]! - this.#inputs[at(two)]!) * 1000) / 1000;
    input.setAttribute('aria-valuetext', told.reads!(x));
    say(input.previousElementSibling!, told.reads!(x));
    this.#draw();
  }

  #draw(): void {
    const { topic, opens, city, lead, evening } = this.#look!, parts = explain(this.#files!, topic, opens, this.#look!, this.#inputs, this.#today[evening ? 'pm' : 'am'].net[city]?.[lead - 1]);
    if (parts) this.#steps(parts); else this.#silent('It has not spoken for this day yet. It waits for the other five weather models, which come about 13 hours after the run starts.');
  }

  /** The forecast as a stair: each clue takes it from where the last one left it. */
  #steps({ start, steps, end }: Parts): void {
    const { topic, opens, city, lead, evening } = this.#look!, rain = topic === 'rain', names = this.#names(), day = dayText(dayOf(this.#today.run) + lead), place = this.#places[city]!.name, keep = steps.length > KEEP[topic] + 2 ? KEEP[topic] + Number(!rain) : steps.length, small = steps.slice(keep);
    const shown = [...steps.slice(0, keep), ...(small.length ? [{ what: 'small', by: small.reduce((sum, s) => sum + s.by, 0) }] : [])], see = rain ? chance : (x: number) => x, stands = [start.at];
    for (const s of shown) stands.push(stands.at(-1)! + s.by);
    const at = stands.map(see), pad = rain ? 0 : Math.max(0.25, (Math.max(...at) - Math.min(...at)) * 0.06), low = rain ? 0 : Math.min(...at) - pad, high = rain ? Math.max(0.25, ...at) * 1.02 : Math.max(...at) + pad, x = (v: number) => ((v - low) / (high - low)) * 100;
    const reads = (v: number) => (rain ? percent(v) : degrees(v, 1)), changed = this.#inputs.some((v, i) => !Object.is(v, this.#given[i]));
    const line = (label: string, under: string, a: number, b: number, value: string, kind: string) => {
      const bar = html('i');
      bar.style.left = `${Math.min(x(a), x(b)).toFixed(2)}%`; bar.style.width = `max(3px, ${Math.abs(x(a) - x(b)).toFixed(2)}%)`;
      return html('li', { class: kind }, html('span', {}, label, ...(under ? [html('small', {}, under)] : [])), html('div', {}, bar), html('b', {}, value));
    };
    const label = (what: string): [string, string] => {
      const told = toldOf(topic, what, opens), i = names.indexOf(what);
      if (what === 'small') return [`${small.length} weaker clues`, 'added up'];
      if (what === 'miss') return [told.name, 'over the last 30 days'];
      if (what === 'season') return [told.name, day.replace(/^\w+ /, '')];
      if (what === 'place') return [told.name, place];
      return [told.name, i >= 0 && told.reads && !Number.isNaN(this.#inputs[i]) ? told.reads(this.#inputs[i]!) : i >= 0 ? 'not known' : ''];
    };
    const [from, first] = { middle: ['Middle of ECMWF’s two models', 'the middle of ECMWF’s two models'], average: ['Average of the 7 weather models', 'the average of the seven weather models'], ai: ['ECMWF’s AI model says', 'what ECMWF’s AI model says'], usual: rain && opens === 'trees' ? ['Usual in all rain cities', 'how often it rains in all rain cities'] : ['Usual here at this hour', 'what is usual here'] }[start.what] as [string, string], whole = see(end), gap = whole - see(start.at), called = calledOf(topic, opens);
    say(byId('why-title'), changed ? `Then it would say ${reads(whole)}` : `Why ${reads(whole)}${rain ? ' for rain' : ''} in ${place}?`);
    say(byId('why-says'), `${day}${rain ? '' : evening ? ', 5:30 PM' : ', 5:30 AM'}. ${called.replace(/^./, (c) => c.toUpperCase())} ${/trees/.test(called) ? 'start' : 'starts'} from ${first}, ${reads(see(start.at))}. ${Math.abs(rain ? gap * 100 : gap * 10) < 0.5 ? 'The clues cancel out, and the number stays there' : `The clues take that ${gap > 0 ? 'up' : 'down'} by ${rain ? `${num(Math.abs(gap) * 100)} points` : degrees(Math.abs(gap), 1)}`}. Each bar is one clue, the strongest first.`);
    byId('stairs').replaceChildren(html('ol', { class: 'stairs' }, line(from, '', at[0]!, at[0]!, reads(at[0]!), 'end'),
      ...shown.map((s, i) => line(...label(s.what), at[i]!, at[i + 1]!, rain ? signed((at[i + 1]! - at[i]!) * 100) : `${signed(s.by, 2)}°`, s.by >= 0 ? 'up' : 'down')), line(changed ? 'With your changes' : 'Its forecast', '', at.at(-1)!, at.at(-1)!, reads(whole), 'end')));
  }
}
