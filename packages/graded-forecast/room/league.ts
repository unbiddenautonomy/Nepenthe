/** The league: every forecaster's average miss on the same days, by a judge that the visitor picks. Any row can be worked out again here. */
import type { Topic } from '../core/explain.ts';
import { headline, HEADLINE, type City, type Judge, type League as Grades, type Period, type Place, type RainName, type Name, type Table } from '../core/pack.ts';
import { pool, rain, row, temperature, type Row } from '../core/score.ts';
import { calledOf, kindOf, SHORT, type Any } from './about.ts';
import { crowdSays } from './crowd.ts';
import { byId, html, say } from './make.ts';
import { num } from './words.ts';

export interface Asks { topic: Topic; lead: number; judge: Judge; /** A city's number, or null for all of them. */ city: number | null; name: Any }
const JUDGE: Record<Judge, string> = { airport: 'by airport thermometers', analysis: 'by ECMWF’s own analysis' };
type Gap = { gap: number; low: number; high: number };

export class League {
  readonly #grades: Grades; readonly #period: Period; readonly #places: readonly Place[]; readonly #load: (id: string) => Promise<City>; readonly #still: () => boolean;
  readonly #rows = new Map<Any, { button: HTMLButtonElement; place: HTMLElement; bar: HTMLElement; value: HTMLElement }>();
  #asks: Asks | null = null; #topic: Topic | null = null; #here: { of: string; row: Row } | null = null;

  constructor(o: { grades: Grades; places: readonly Place[]; load: (id: string) => Promise<City>; still: () => boolean; pick: (name: Any) => void }) {
    this.#grades = o.grades; this.#period = headline(o.grades); this.#places = o.places; this.#load = o.load; this.#still = o.still;
    byId('ranks').addEventListener('click', (e) => { const name = (e.target as HTMLElement).closest<HTMLElement>('[data-name]')?.dataset['name']; if (name) o.pick(name as Any); });
    byId('again').addEventListener('click', () => { void this.#again(); });
  }

  #table(): Table<Name | RainName> { const { topic, judge } = this.#asks!; return (topic === 'temperature' ? this.#grades.temperature[this.#period][judge] : this.#grades.rain[this.#period]) as Table<Name | RainName>; }
  #key(): string { const { topic, lead, judge, city } = this.#asks!; return [topic, lead, topic === 'rain' ? '' : judge, city].join(); }
  /** The averages in the order of the table's forecasters. */
  #averages(): (number | null)[] { const t = this.#table(), { lead, city } = this.#asks!; return city === null ? t.average[lead - 1] ?? t.forecasters.map(() => null) : t.cities.average.map((of) => of[lead - 1]?.[city] ?? null); }

  show(asks: Asks): void {
    this.#asks = asks;
    const table = this.#table(), { topic, lead, city, name, judge } = asks, average = this.#averages(), warm = topic === 'temperature', most = Math.max(...average.map((x) => x ?? 0), 1e-9), at = byId('ranks');
    if (this.#topic !== topic) {
      this.#topic = topic; this.#rows.clear();
      for (const who of table.forecasters) {
        const [title, by] = SHORT[topic][who]!, place = html('i', { class: 'place' }), bar = html('i'), value = html('em'), button = html('button', { type: 'button', 'data-name': who, class: kindOf(who) }, place, html('b', {}, title), html('small', {}, by), value, html('span', { class: 'bar-of' }, bar));
        this.#rows.set(who, { button, place, bar, value });
      }
      at.replaceChildren(...[...this.#rows.values()].map((r) => r.button));
    }
    const was = new Map([...this.#rows].map(([who, { button }]) => [who, button.offsetTop])), focus = document.activeElement;
    const order = table.forecasters.map((who, i) => ({ who, x: average[i] ?? Infinity, place: city === null ? table.rank[lead - 1]?.[i] : this.#here?.of === this.#key() ? this.#here.row.rank?.[i] : undefined })).sort((a, b) => a.x - b.x);
    order.forEach(({ who, x, place }) => {
      const r = this.#rows.get(who)!, there = Number.isFinite(x);
      at.append(r.button);
      r.bar.style.width = `${there ? (x / most) * 100 : 0}%`;
      say(r.value, there ? `${num(x, warm ? 2 : 3)}${warm ? '°' : ''}` : '–');
      say(r.place, place ? String(place) : '');
      r.button.setAttribute('aria-pressed', String(who === name));
    });
    if (focus instanceof HTMLElement && at.contains(focus)) focus.focus({ preventScroll: true });
    // Each row slides from where it stood, so that a new order can be followed by eye.
    if (!this.#still()) for (const [who, { button }] of this.#rows) { const far = was.get(who)! - button.offsetTop; if (far) button.animate([{ transform: `translateY(${far}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }); }

    const n = city === null ? table.n[lead - 1] ?? 0 : table.cities.n[lead - 1]?.[city] ?? 0, where = city === null ? (warm ? 'in 30 cities' : `in ${this.#places.filter((p) => p.rain).length} cities whose rain is graded`) : `in ${this.#places[city]!.name}`;
    say(byId('rank'), n ? `${warm ? `Average miss ${JUDGE[judge]}` : 'Brier score for rain, from 0 to 1'}, ${lead} ${lead > 1 ? 'days' : 'day'} ahead, over ${n.toLocaleString('en-GB')} forecasts ${where}. Shorter is better. ${this.#record()}` : `Rain is not graded in ${this.#places[city!]!.name}, because its airport does not report round the clock.`);
    this.#verdict();
    say(byId('crowd'), crowdSays(this.#grades, topic));
    const again = byId<HTMLButtonElement>('again');
    again.hidden = !n;
    say(again, city === null ? `Work it out here, from ${warm ? 60 : 2 * this.#places.filter((p) => p.rain).length} files (${warm ? 4 : 2} MB)` : 'Work it out here');
    if (this.#here?.of !== this.#key()) say(byId('again-says'), '');
  }

  /** Replays and live days are never mixed, so the page says which of them it shows. */
  #record(): string {
    const days = this.#grades.temperature.live.airport.days[0] ?? 0;
    return this.#period === 'live' ? `All of them were saved before the weather came, on ${days} days.` : `These are replays from June 2025 on. The live record has ${days} ${days === 1 ? 'day' : 'days'} so far, and takes over at ${HEADLINE}.`;
  }

  /** The gap between two forecasters, above zero when the first misses by more. It is known for all cities, and for one city once it has been worked out here. */
  #gap(a: string, b: string): Gap | null {
    const { lead, city } = this.#asks!, all = city === null ? this.#table().gaps[lead - 1] : this.#here?.of === this.#key() ? this.#here.row.gaps : null;
    for (const [x, y, gap, low, high] of all ?? []) { if (x === a && y === b) return { gap, low, high }; if (x === b && y === a) return { gap: -gap, low: -high, high: -low }; }
    return null;
  }

  /** ECMWF's two models set against each other, and the chosen one against the best of the others. */
  #verdict(): void {
    const { topic, lead, city, name } = this.#asks!, table = this.#table(), average = this.#averages(), unit = topic === 'temperature' ? '°' : '', words: string[] = [];
    const set = (a: Any, b: Any): string | null => {
      const g = this.#gap(a, b), i = table.forecasters.indexOf(a as Name), j = table.forecasters.indexOf(b as Name), one = calledOf(topic, a), two = calledOf(topic, b), called = one.replace(/^./, (c) => c.toUpperCase());
      if (!g) { const better = city === null || a !== 'ai' ? undefined : table.cities.better['physics-ai']?.[lead - 1]?.[city]; return better === undefined || better === null ? null : better ? `Here ${better === 1 ? two : one} is reliably closer than ${better === 1 ? one : two}.` : `Here ${one} and ${two} are too close to call.`; }
      if ((average[i] ?? 0) > (average[j] ?? 0)) return set(b, a);
      const [low, high] = [-g.high, -g.low], places = topic === 'rain' || g.gap > -0.02 ? 3 : 2, size = `${num(-g.gap, places)}${unit}`;
      return low > 0 ? `${called} ${/trees/.test(one) ? 'are' : 'is'} closer than ${two} by ${size} (95% range ${num(low, places)} to ${num(high, places)}).` : `${called} and ${two} are too close to call. They are ${size} apart, and chance alone can do that.`;
    };
    const rival = table.forecasters.map((who, i) => ({ who, x: average[i] ?? Infinity })).filter((r) => r.who !== name).sort((a, b) => a.x - b.x)[0]!, first = this.#gap(name, rival.who) ? set(name, rival.who) : null, second = set('ai', 'physics');
    for (const said of new Set([first, second])) if (said) words.push(said);
    say(byId('verdict'), words.join(' '));
  }

  /** Works the open row out again, from the raw numbers of its cities. */
  async #again(): Promise<void> {
    const asks = this.#asks!, key = this.#key(), { topic, lead, judge, city } = asks, says = byId('again-says'), button = byId<HTMLButtonElement>('again');
    button.disabled = true;
    say(says, 'Reading the raw numbers.');
    try {
      const which = city === null ? this.#places.filter((p) => topic === 'temperature' || p.rain) : [this.#places[city]!], cities = await Promise.all(which.map((p) => this.#load(p.id))), began = performance.now();
      const got = row(pool(cities.map((c, i) => (topic === 'temperature' ? temperature(c, which[i]!, judge, this.#period, lead) : rain(c, which[i]!, this.#period, lead)))));
      if (!got) { say(says, 'There is nothing to grade here.'); return; }
      const took = Math.max(1, Math.round(performance.now() - began)), theirs = this.#averages(), off = Math.max(...got.average.map((x, i) => Math.abs(x - (theirs[i] ?? NaN))));
      this.#here = { of: key, row: got };
      if (this.#key() !== key) return;
      this.show(this.#asks!);
      say(says, `Worked out in your browser in ${took} milliseconds, from ${got.n.toLocaleString('en-GB')} forecasts. ${off <= 0.002 ? `Every average is the job’s own, to within ${off < 0.001 ? '0.001' : '0.002'}.` : `The furthest average is ${num(off, 3)} away from the job’s.`}`);
    } catch { say(says, 'The raw numbers could not be loaded. Try again.'); } finally { button.disabled = false; }
  }
}
