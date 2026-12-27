/** The league: every forecaster's average miss on the same days, by a judge that the visitor picks. Any row can be worked out again here. */
import type { Topic } from '../core/explain.ts';
import { headline, HEADLINE, type City, type Judge, type League as Grades, type Period, type Place, type RainName, type Name, type Table } from '../core/pack.ts';
import { pool, rain, row, temperature, type Row } from '../core/score.ts';
import { SHORT, type Any } from './about.ts';
import { crowdSays } from './crowd.ts';
import { byId, html, say } from './make.ts';
import { num } from './words.ts';

export interface Asks { topic: Topic; lead: number; judge: Judge; /** A city's number, or null for all of them. */ city: number | null; name: Any }
const JUDGE: Record<Judge, string> = { airport: 'by airport thermometers', analysis: 'by ECMWF’s own analysis' };
type Gap = { gap: number; low: number; high: number };

export class League {
  readonly #grades: Grades; readonly #period: Period; readonly #places: readonly Place[]; readonly #load: (id: string) => Promise<City>; readonly #still: () => boolean;
  readonly #rows = new Map<Any, { button: HTMLButtonElement; place: HTMLElement; bar: HTMLElement; value: HTMLElement }>(); readonly #dots: HTMLButtonElement[];
  #asks: Asks | null = null; #topic: Topic | null = null; #here: { of: string; row: Row } | null = null;

  constructor(o: { grades: Grades; places: readonly Place[]; load: (id: string) => Promise<City>; still: () => boolean; pick: (name: Any) => void; open: (city: number) => void }) {
    this.#grades = o.grades; this.#period = headline(o.grades); this.#places = o.places; this.#load = o.load; this.#still = o.still;
    this.#dots = o.places.map((p, n) => { const b = html('button', { type: 'button' }); b.append(html('i'), html('span', { class: 'unseen' }, p.name)); b.title = p.name; b.addEventListener('click', () => { o.open(n); }); return b; });
    byId('each-dots').replaceChildren(...this.#dots);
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
        const [title, by] = SHORT[topic][who]!, place = html('i', { class: 'place' }), bar = html('i'), value = html('em'), button = html('button', { type: 'button', 'data-name': who }, place, html('b', {}, title), html('small', {}, by), value, html('span', { class: 'bar-of' }, bar));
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
    this.#each(table);
    say(byId('crowd'), crowdSays(this.#grades, topic));
    const again = byId<HTMLButtonElement>('again');
    again.hidden = !n;
    say(again, city === null ? `Work it out here, from ${warm ? 30 : this.#places.filter((p) => p.rain).length} files (2 MB)` : 'Work it out here');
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

  /** The two ECMWF models set against each other, and then the chosen one against the best of the others. */
  #verdict(): void {
    const { topic, lead, city, name } = this.#asks!, table = this.#table(), average = this.#averages(), unit = topic === 'temperature' ? '°' : '', places = topic === 'temperature' ? 2 : 3, words: string[] = [];
    const inside = (who: Any) => (topic === 'temperature' ? { ours: 'our trees', trees: '' } : { ours: 'the logistic fit', trees: 'our trees' })[who as 'ours'] ?? { ai: 'the AI model', physics: 'the physics model', line: 'the straight-line fit', running: 'the 30-day fix', same: 'repeating the last day', usual: 'the usual for the season', ensemble: 'the count of 50 runs' }[who as 'ai'], called = (who: Any) => inside(who).replace(/^./, (c) => c.toUpperCase());
    const set = (a: Any, b: Any): string | null => {
      const g = this.#gap(a, b), many = inside(a) === 'our trees', i = table.forecasters.indexOf(a as Name), j = table.forecasters.indexOf(b as Name);
      if (!g) { const better = city === null ? undefined : table.cities.better['physics-ai']?.[lead - 1]?.[city]; return (a === 'ai' || a === 'physics') && (b === 'ai' || b === 'physics') && better !== undefined && better !== null ? (better ? `Here the ${better === 1 ? 'physics' : 'AI'} model is reliably closer than the ${better === 1 ? 'AI' : 'physics'} model.` : 'Here the AI model and the physics model are too close to call.') : null; }
      if ((average[i] ?? 0) > (average[j] ?? 0)) return set(b, a);
      const [low, high] = [-g.high, -g.low], size = `${num(-g.gap, places)}${unit}`;
      return low > 0 ? `${called(a)} ${many ? 'are' : 'is'} closer than ${inside(b)} by ${size} (95% range ${num(low, places)} to ${num(high, places)}).` : `${called(a)} and ${inside(b)} are too close to call. They are ${size} apart, and chance alone can do that.`;
    };
    const first = set('ai', 'physics');
    if (first) words.push(first);
    if (name !== 'ai' && name !== 'physics') {
      const rival = table.forecasters.map((who, i) => ({ who, x: average[i] ?? Infinity })).filter((r) => r.who !== name).sort((a, b) => a.x - b.x)[0]!, second = this.#gap(name, rival.who) ? set(name, rival.who) : null;
      if (second) words.push(second);
    }
    say(byId('verdict'), words.join(' '));
  }

  #each(table: Table<Name | RainName>): void {
    const { lead, city } = this.#asks!, better = table.cities.better['physics-ai']?.[lead - 1] ?? [], many = (x: number) => better.filter((b) => b === x).length, KINDS = ['tie', 'physics', 'ai'] as const, WORDS = ['too close to call', 'the physics model is closer', 'the AI model is closer'];
    say(byId('each-says'), `City by city, the AI model is closer in ${many(2)}, the physics model in ${many(1)}, and ${many(0)} are too close to call.`);
    this.#dots.forEach((dot, n) => {
      const b = better[n];
      dot.hidden = b === null || b === undefined;
      if (b === null || b === undefined) return;
      dot.className = KINDS[b]!; dot.title = `${this.#places[n]!.name}: ${WORDS[b]!}`;
      say(dot.querySelector('.unseen')!, dot.title);
      dot.setAttribute('aria-pressed', String(n === city));
    });
    // Those of one kind stand together.
    byId('each-dots').append(...this.#dots.map((dot, n) => ({ dot, kind: [2, 1, 0][better[n] ?? 0]! })).sort((a, b) => a.kind - b.kind).map(({ dot }) => dot));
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
