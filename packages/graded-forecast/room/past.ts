/** Ten real days from one city's past. The month is shown, and the date stays hidden until the bet is locked. */
import { oldDays, tally, type Outcome } from '../core/bets.ts';
import type { City, Place } from '../core/pack.ts';
import { html } from './make.ts';
import { scores } from './scores.ts';
import { Thermometer } from './thermometer.ts';
import { degrees, longDay, monthOf } from './words.ts';

export const MANY = 10;

export class PastDays {
  readonly #root: HTMLElement; readonly #load: (id: string) => Promise<City>; readonly #chance: () => number;
  #place: Place; #days: Outcome[] = []; #played: { temp: number; outcome: Outcome }[] = [];

  constructor(root: HTMLElement, place: Place, load: (id: string) => Promise<City>, chance: () => number) { this.#root = root; this.#place = place; this.#load = load; this.#chance = chance; this.#invite(); }

  /** Another city, unless a round is under way. */
  move(place: Place): void { if (this.#days.length && this.#played.length < this.#days.length) return; this.#place = place; this.#invite(); }

  #invite(): void {
    const go = html('button', { type: 'button', class: 'btn fill' }, `Play ten days in ${this.#place.name}`), says = html('p', { role: 'status', class: 'soft' });
    this.#days = []; this.#played = [];
    go.addEventListener('click', () => {
      go.disabled = true; says.textContent = 'Opening the archive.';
      this.#load(this.#place.id).then((city) => { this.#days = oldDays(city, MANY, this.#chance); this.#ask(); }).catch(() => { go.disabled = false; says.textContent = 'The archive could not be loaded. Try again.'; });
    });
    this.#root.replaceChildren(html('p', { class: 'lead' }, 'You see the city, the month and the evening before. Bet on the next evening, and the day is graded at once.'), html('div', { class: 'row' }, go), says);
  }

  #ask(): void {
    const at = this.#played.length, day = this.#days[at];
    if (!day) { this.#end(); return; }
    const where = this.#place.name, meter = new Thermometer(`Your bet for ${where} at 5:30 PM, in degrees`), lock = html('button', { type: 'button', class: 'btn fill' }, 'Lock it'), under = html('div', { class: 'row' }, lock), says = html('p', { class: 'result', role: 'status' });
    const title = html('h3', { tabindex: -1 }, `${where}, a day in ${monthOf(day.day)}`);
    this.#root.replaceChildren(html('p', { class: 'count' }, `Day ${at + 1} of ${this.#days.length}`), title, html('p', {}, `The evening before, the airport read ${degrees(day.before)}. How warm was it at 5:30 PM?`), meter.root, says, under);
    meter.ask({ temp: day.before!, name: 'The evening before' }, day.before!);
    if (at) title.focus({ preventScroll: true });
    lock.addEventListener('click', () => {
      this.#played.push({ temp: meter.temp, outcome: day });
      meter.reveal({ said: day.said, half: day.half, read: day.temp });
      const next = html('button', { type: 'button', class: 'btn fill' }, at + 1 < this.#days.length ? 'Next day' : 'See how you did');
      next.addEventListener('click', () => { this.#ask(); });
      says.textContent = `That was ${longDay(day.day)}. The airport read ${degrees(day.temp)}, and you were off by ${degrees(Math.abs(meter.temp - day.temp!), 1)}.`;
      under.replaceChildren(next);
      const score = tally(this.#played);
      if (score && at) this.#root.append(scores(score));
      next.focus({ preventScroll: true });
    });
  }

  #end(): void {
    const score = tally(this.#played), again = html('button', { type: 'button', class: 'btn' }, 'Ten more');
    again.addEventListener('click', () => { this.#invite(); this.#root.querySelector('button')?.click(); });
    if (!score) { this.#root.replaceChildren(html('p', {}, 'There are not enough past days for this city yet.')); return; }
    const beaten = (['ai', 'physics', 'ours'] as const).filter((r) => score.miss.you < score.miss[r]).length;
    this.#root.replaceChildren(html('h3', { tabindex: -1 }, `You were off by ${degrees(score.miss.you, 1)} on average`), html('p', {}, beaten === 3 ? 'You beat all three forecasters. Ten days is a short run, so try it again.' : beaten ? `You beat ${beaten} of the three forecasters.` : 'All three forecasters did better.'), scores(score), html('div', { class: 'row' }, again));
    this.#root.querySelector('h3')!.focus({ preventScroll: true });
  }
}
