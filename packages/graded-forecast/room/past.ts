/** Ten real evenings from one city's past. The month is shown, and the date stays hidden until the guess is locked. */
import { oldDays, tally, type Outcome } from '../core/bets.ts';
import type { City, Place } from '../core/pack.ts';
import { byId, html } from './make.ts';
import { scores } from './scores.ts';
import { Thermometer } from './thermometer.ts';
import { degrees, longDay, monthOf } from './words.ts';

export { showMine } from './mine.ts';

const MANY = 10;

export class PastDays {
  readonly #root = byId('past'); readonly #load: (id: string) => Promise<City>; readonly #chance: () => number;
  #place: Place; #days: Outcome[] = []; #played: { temp: number; outcome: Outcome }[] = [];

  constructor(place: Place, load: (id: string) => Promise<City>, chance: () => number) { this.#load = load; this.#chance = chance; this.#place = place; void this.#begin(); }

  /** Another city starts another round. */
  move(place: Place): void { if (place !== this.#place) { this.#place = place; void this.#begin(); } }

  async #begin(): Promise<void> {
    const place = this.#place;
    this.#days = []; this.#played = [];
    this.#root.replaceChildren(html('p', { class: 'soft' }, 'Opening the archive.')); this.#score();
    try { const city = await this.#load(place.id); if (place !== this.#place) return; this.#days = oldDays(city, MANY, this.#chance); this.#ask(false); } catch {
      const again = html('button', { type: 'button', class: 'btn' }, 'Try again');
      again.addEventListener('click', () => { void this.#begin(); });
      this.#root.replaceChildren(html('p', {}, 'The archive could not be loaded.'), again);
    }
  }

  /** One mark for each evening: played, being played, or still to come. */
  #steps(at: number): HTMLElement { return html('div', { class: 'ten', role: 'img', 'aria-label': `Evening ${at + 1} of ${this.#days.length}` }, ...this.#days.map((_, n) => html('i', { class: n < at ? 'done' : n === at ? 'on' : '' }))); }
  #score(): void { const score = tally(this.#played); byId('tally').replaceChildren(score ? scores(score) : html('p', { class: 'soft' }, 'After your first guess, this shows how far off you are on average, next to the models.')); }

  #ask(focus = true): void {
    const at = this.#played.length, day = this.#days[at];
    if (!day) { this.#end(); return; }
    const where = this.#place.name, meter = new Thermometer(`Your guess for ${where} at 5:30 PM, in degrees`), lock = html('button', { type: 'button', class: 'btn fill' }, 'Lock my guess'), under = html('div', { class: 'row' }, lock), says = html('p', { class: 'result', role: 'status' });
    const title = html('h3', { tabindex: -1 }, `${where}, an evening in ${monthOf(day.day)}`);
    this.#root.replaceChildren(this.#steps(at), html('p', { class: 'count' }, `Evening ${at + 1} of ${this.#days.length}`), title, html('p', {}, `The evening before, it was ${degrees(day.before)} at the airport. How warm was it a day later, at 5:30 PM?`), meter.root, says, under);
    meter.ask({ temp: day.before!, name: 'The evening before' }, day.before!);
    if (focus) title.focus({ preventScroll: true });
    lock.addEventListener('click', () => {
      this.#played.push({ temp: meter.temp, outcome: day });
      meter.reveal({ said: day.said, half: day.half, read: day.temp });
      const next = html('button', { type: 'button', class: 'btn fill' }, at + 1 < this.#days.length ? 'Next evening' : 'See how you did');
      next.addEventListener('click', () => { this.#ask(); });
      says.textContent = `That was ${longDay(day.day)}. The airport read ${degrees(day.temp)}, and you were off by ${degrees(Math.abs(meter.temp - day.temp!), 1)}.`;
      under.replaceChildren(next);
      this.#score();
      next.focus({ preventScroll: true });
    });
  }

  #end(): void {
    const score = tally(this.#played), again = html('button', { type: 'button', class: 'btn fill' }, 'Play ten more');
    again.addEventListener('click', () => { void this.#begin(); });
    if (!score) { this.#root.replaceChildren(html('p', {}, 'There are not enough past days for this city yet. Pick another one.')); return; }
    const beaten = (['ai', 'physics', 'best'] as const).filter((r) => score.miss.you < score.miss[r]).length;
    this.#root.replaceChildren(html('h3', { tabindex: -1 }, `You were off by ${degrees(score.miss.you, 1)} on average`), html('p', {}, beaten === 3 ? 'You beat all three models. Ten evenings is a short run, so try it again.' : beaten ? `You beat ${beaten} of the three models.` : 'All three models did better.'), html('div', { class: 'row' }, again));
    this.#root.querySelector('h3')!.focus({ preventScroll: true });
  }
}
