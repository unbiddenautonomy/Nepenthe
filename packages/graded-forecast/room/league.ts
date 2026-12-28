/** The ranking: every forecaster's average miss on the same days, by a judge that the visitor picks. Any row can be worked out again here. */
import type { Topic } from '../core/explain.ts';
import { headline, HEADLINE, type City, type Judge, type League as Grades, type Period, type Place, type RainName, type Name, type Table } from '../core/pack.ts';
import { pool, rain, row, temperature, type Row } from '../core/score.ts';
import { calledOf, kindOf, SHORT, type Any } from './about.ts';
import { crowdSays } from './crowd.ts';
import { byId, html, say } from './make.ts';
import type { Look } from './scene.ts';
import { num } from './words.ts';

interface Asks { topic: Topic; lead: number; judge: Judge; /** A city's number, or null for all of them. */ city: number | null; name: Any }
type Gap = { gap: number; low: number; high: number };

export class League {
  readonly #grades: Grades; readonly #period: Period; readonly #places: readonly Place[]; readonly #load: (id: string) => Promise<City>; readonly #still: () => boolean;
  readonly #rows = new Map<Any, { button: HTMLButtonElement; place: HTMLElement; bar: HTMLElement; value: HTMLElement }>(); #places_ = new Map<Any, number>();
  #asks: Asks | null = null; #look: Look | null = null; #topic: Topic | null = null; #spare = false; readonly #swap: () => void; #here: { of: string; row: Row } | null = null;

  constructor(o: { grades: Grades; places: readonly Place[]; load: (id: string) => Promise<City>; still: () => boolean; pick: (name: Any) => void; swap: () => void }) {
    this.#grades = o.grades; this.#period = headline(o.grades); this.#places = o.places; this.#load = o.load; this.#still = o.still; this.#swap = o.swap;
    byId('ranks').addEventListener('click', (e) => { const name = (e.target as HTMLElement).closest<HTMLElement>('[data-name]')?.dataset['name']; if (name) o.pick(name as Any); });
    byId('more').addEventListener('click', () => { this.#spare = !this.#spare; this.#showSpare(); });
    byId('again').addEventListener('click', () => { void this.#again(); });
  }

  #table(): Table<Name | RainName> { const { topic, judge } = this.#asks!; return (topic === 'temperature' ? this.#grades.temperature[this.#period][judge] : this.#grades.rain[this.#period]) as Table<Name | RainName>; }
  #key(): string { const { topic, lead, judge, city } = this.#asks!; return [topic, lead, topic === 'rain' ? '' : judge, city].join(); }
  /** The averages in the order of the table's forecasters. */
  #averages(): (number | null)[] { const t = this.#table(), { lead, city } = this.#asks!; return city === null ? t.average[lead - 1] ?? t.forecasters.map(() => null) : t.cities.average.map((of) => of[lead - 1]?.[city] ?? null); }

  show(look: Look): void {
    const asks = { ...look, city: look.all ? null : look.city };
    this.#asks = asks; this.#look = look;
    const table = this.#table(), { topic, lead, city, name, judge } = asks, average = this.#averages(), warm = topic === 'temperature', most = Math.max(...average.map((x) => x ?? 0), 1e-9), at = byId('ranks');
    if (this.#topic !== topic) {
      this.#topic = topic; this.#rows.clear();
      for (const who of table.forecasters) {
        const [title, by, what] = SHORT[topic][who]!, place = html('i', { class: 'place' }), bar = html('i'), value = html('em'), button = html('button', { type: 'button', 'data-name': who, class: kindOf(who) }, place, html('b', {}, title, html('small', {}, what)), html('small', { class: 'by' }, by), html('span', { class: 'bar-of' }, bar), value);
        this.#rows.set(who, { button, place, bar, value });
      }
      at.replaceChildren(...[...this.#rows.values()].map((r) => r.button));
    }
    const was = new Map([...this.#rows].map(([who, { button }]) => [who, button.offsetTop])), focus = document.activeElement;
    const order = table.forecasters.map((who, i) => ({ who, x: average[i] ?? Infinity, place: city === null ? table.rank[lead - 1]?.[i] : this.#here?.of === this.#key() ? this.#here.row.rank?.[i] : undefined })).sort((a, b) => a.x - b.x);
    order.forEach(({ who, x }) => {
      const r = this.#rows.get(who)!, there = Number.isFinite(x);
      at.append(r.button);
      r.bar.style.width = `${there ? (x / most) * 100 : 0}%`;
      say(r.value, there ? `${num(x, warm ? 2 : 3)}${warm ? '°' : ''}` : '–');
      r.button.setAttribute('aria-pressed', String(who === name));
    });
    this.#places_ = new Map(order.flatMap(({ who, place }) => (place ? [[who, place] as const] : [])));
    this.#showSpare();
    if (focus instanceof HTMLElement && at.contains(focus)) focus.focus({ preventScroll: true });
    // Each row slides from where it stood, so that a new order can be followed by eye.
    if (!this.#still()) for (const [who, { button }] of this.#rows) { const far = was.get(who)! - button.offsetTop; if (far) button.animate([{ transform: `translateY(${far}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }); }

    const n = city === null ? table.n[lead - 1] ?? 0 : table.cities.n[lead - 1]?.[city] ?? 0, where = city === null ? (warm ? 'in 30 cities' : `in ${this.#places.filter((p) => p.rain).length} cities`) : `in ${this.#places[city]!.name}`;
    // What comes out, in one sentence.
    const outside = order.find(({ who }) => !this.#ours(who) && kindOf(who) !== 'before'), first = order[0]!, off = (x: number) => (warm ? `${num(x, 2)}°` : num(x, 3)), start = calledOf(topic, first.who).replace(/^./, (c) => c.toUpperCase());
    say(byId('verdict'), !n ? `Rain is not graded in ${this.#places[city!]!.name}, because its airport does not report round the clock.` : `${start} ${/trees/.test(start) ? 'are' : 'is'} ${warm ? `off by ${off(first.x)} on average` : `closest, at ${off(first.x)}`}${city === null ? '' : ` ${where}`}. ${outside && outside !== first ? `The closest weather model, ${SHORT[topic][outside.who]![0]}, is ${warm ? 'off by' : 'at'} ${off(outside.x)}.` : 'No model of ours comes closer.'}`);
    say(byId('heads').lastElementChild!, warm ? 'How far off, on average' : 'Rain score: 0 is perfect, 1 is always wrong');
    say(byId('rank'), n ? `${warm ? 'The averages' : 'The scores (called Brier scores)'} are over ${n.toLocaleString('en-GB')} forecasts ${where}, made ${lead} ${lead > 1 ? 'days' : 'day'} ahead. Models that share a place are too close to call. ${this.#record()}` : '');
    this.#gaps();
    // The other judge, and whom it puts first.
    const other = judge === 'airport' ? 'analysis' : 'airport', theirs = warm && city === null ? this.#grades.temperature[this.#period][other] : null, their = theirs?.average[lead - 1], note = byId('other-judge');
    note.hidden = !their;
    if (their) {
      const best = theirs!.forecasters[their.indexOf(Math.min(...their))]!, swap = html('button', { type: 'button', class: 'text' }, judge === 'airport' ? 'Check against ECMWF instead' : 'Back to thermometers');
      swap.addEventListener('click', () => { this.#swap(); });
      note.replaceChildren(html('p', {}, html('b', {}, 'Change the judge, and the winner changes. '), judge === 'airport' ? `Checked against ECMWF’s own map of the air instead of thermometers, ${calledOf(topic, best)} comes first, at ${num(Math.min(...their), 2)}°.` : `This judge is ECMWF’s own map of the air, which the weather models learned from. A real thermometer puts ${calledOf(topic, best)} first, at ${num(Math.min(...their), 2)}°.`), swap);
    }
    say(byId('crowd'), crowdSays(this.#grades, topic));
    const again = byId<HTMLButtonElement>('again');
    byId('sure').hidden = !n;
    say(again, city === null ? `Work these numbers out here, from ${warm ? 60 : 2 * this.#places.filter((p) => p.rain).length} files (${warm ? 4 : 2} MB)` : 'Work these numbers out here');
    if (this.#here?.of !== this.#key()) say(byId('again-says'), '');
  }

  #ours(who: Any): boolean { return kindOf(who) === 'best'; }
  /** Our other models wait behind a button, so that the ranking starts short. One that is open is always there. */
  #showSpare(): void {
    const { topic, name } = this.#asks!, more = byId('more'), spare = [...this.#rows].filter(([who]) => topic === 'temperature' && this.#ours(who) && who !== 'team');
    for (const [who, { button }] of spare) button.hidden = !this.#spare && who !== name;
    // A place counts only the models that are shown. Two that are too close to call share one.
    const shown = [...this.#places_].filter(([who]) => !this.#rows.get(who)!.button.hidden).map(([, place]) => place);
    for (const [who, r] of this.#rows) { const place = this.#places_.get(who); say(r.place, place ? String(1 + shown.filter((p) => p < place).length) : ''); }
    more.hidden = !spare.length;
    more.setAttribute('aria-expanded', String(this.#spare));
    say(more, this.#spare ? 'Hide our other models' : `Show our ${spare.length} other models`);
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
  #gaps(): void {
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
    say(byId('gaps'), words.join(' '));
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
      this.show({ ...this.#look! });
      say(says, `Worked out in your browser in ${took} milliseconds, from ${got.n.toLocaleString('en-GB')} forecasts. ${off <= 0.002 ? `Every average is the job’s own, to within ${off < 0.001 ? '0.001' : '0.002'}.` : `The furthest average is ${num(off, 3)} away from the job’s.`}`);
    } catch { say(says, 'The raw numbers could not be loaded. Try again.'); } finally { button.disabled = false; }
  }
}
