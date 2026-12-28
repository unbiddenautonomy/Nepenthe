/** The city that is open: a guess for tomorrow evening, and then the next five days, the forecast hour by hour, and why our model says what it says. */
import { betOn, keepBet, sawForecast } from './keep.ts';
import { lastOutcome, spoken, type Bet } from '../core/bets.ts';
import { dayOf, openDay } from '../core/days.ts';
import { ALL_LEADS } from '../core/score.ts';
import { headline, TEMPERATURE, WEATHER, type League, type Name, type Place, type Today } from '../core/pack.ts';
import { HOUR, LAST, startOf, wettest, widest, type Forecast, type Shown } from '../core/weather.ts';
import { kindOf, SHORT } from './about.ts';
import { Charts, STRIPS, type Ours } from './charts.ts';
import { byId, choice, html, say, tabs } from './make.ts';
import { tint } from './map.ts';
import type { Scene } from './scene.ts';
import type { Setting } from './setting.ts';
import { Thermometer } from './thermometer.ts';
import { dayText, degrees, moment, NAMES, num, percent } from './words.ts';

export interface CityAround {
  today: Today; forecast: Forecast; places: readonly Place[]; setting: Setting; scene: Scene; now: () => number; league: () => League | null;
  may: (city: number) => boolean;
  /** Moves the map to an hour of the run, when it is asked to from here. */
  turn: (hour: number) => void;
  /** A guess has been locked. */
  locked: (bet: Bet) => void;
  /** Opens a model where they are compared. */
  meet: (name: Name) => void;
  /** The visitor wants to know why. */
  asked: () => void;
}
type Part = 'guess' | 'days' | 'hours' | 'why';
const EVENING = 12;
/** The first of the day's runs has the evening's readings. */
export const GRADED = '7 AM';

export class CityPanel {
  readonly #o: CityAround; readonly #charts: Charts; readonly #tab: (part: Part) => void;
  #part: Part = 'days'; #reach = 5; #hour = 0; #open = false;

  constructor(o: CityAround) {
    this.#o = o;
    this.#charts = new Charts(byId('strips'), o.forecast, (hour) => { o.turn(hour); });
    this.#tab = tabs<Part>(byId('city-tabs'), [['guess', 'Your guess'], ['days', 'Next 5 days'], ['hours', 'Hour by hour'], ['why', 'Why?']], 'days', (part) => { this.#part = part; if (this.#open) this.#fill(); });
    choice<Shown>(byId('strip'), STRIPS.map(({ field, name }) => [field, name] as const), 'temperature', (field) => { this.#charts.pick(field); this.#showLegend(field); });
    const reach = byId<HTMLSelectElement>('reach');
    reach.addEventListener('change', () => { this.#reach = Number(reach.value); const [from, to] = this.#window(); if (this.#hour < from || this.#hour > to) o.turn(from); this.#showHours(); });
    this.#showLegend('temperature');
    o.scene.hear((was) => { if (was.city !== o.scene.now.city) this.show(); else if (this.#open) this.#fill(); });
  }

  /** The run that our models speak from, as days after the start of the forecast that is drawn. */
  get #late(): number { return dayOf(this.#o.today.run) - dayOf(this.#o.forecast.run); }
  get #place(): Place { return this.#o.places[this.#o.scene.now.city]!; }
  /** The hour of the forecast that is picked, counted from the start of the run. */
  get chosen(): number { const { lead, evening } = this.#o.scene.now; return (this.#late + lead) * 24 + (evening ? EVENING : 0); }
  #window(): [number, number] { const hours = (this.#o.now() - startOf(this.#o.forecast)) / HOUR, from = Math.max(0, Math.min(hours, LAST - this.#reach * 24)); return [from, from + this.#reach * 24]; }

  /** Another city, or another day to guess. */
  show(): void {
    const { today, scene, now, may } = this.#o, { city } = scene.now, day = openDay(now()), place = this.#place, bet = betOn(day, place.id), said = spoken(today, city, now());
    this.#open = may(city);
    byId('city-tabs').hidden = !this.#open;
    if (!said) byId('guess').replaceChildren(html('p', { class: 'soft' }, 'The newest forecast here is too old to guess against. You can still play the past evenings, under Play.')); else if (bet) this.#showLocked(bet); else this.#ask();
    if (this.#open) this.#tab(this.#part); else for (const part of ['guess', 'days', 'hours', 'why'] as const) byId(part).hidden = part !== 'guess';
  }
  /** Shows one part of an open city. */
  go(part: Part): void { this.#part = part; this.show(); }
  league(): void { if (this.#open && this.#part === 'days') this.#showDays(); }
  at(hour: number): void { this.#hour = hour; this.#charts.at(hour); }

  #fill(): void { if (this.#part === 'days') this.#showDays(); if (this.#part === 'hours') this.#showHours(); if (this.#part === 'why') this.#o.asked(); }

  // --- The guess ---------------------------------------------------------------------------------------------------------------
  #ask(): void {
    const { today, now, scene, setting } = this.#o, { city } = scene.now, day = openDay(now()), place = this.#place, open = this.#open, meter = new Thermometer(`Your guess for ${place.name} at 5:30 PM tomorrow, in degrees`), last = lastOutcome(today, city), before = last?.temp ?? null, when = !last ? '' : last.day === day - 1 ? 'today' : last.day === day - 2 ? 'yesterday' : `on ${dayText(last.day)}`;
    const lock = html('button', { type: 'button', class: 'btn fill' }, 'Lock my guess'), skip = html('button', { type: 'button', class: 'btn' }, 'Skip to the forecast'), chance = html('input', { type: 'range', min: 0, max: 100, step: 5, value: 20, id: 'chance' }), told = html('output', { for: 'chance' }, '20%');
    chance.addEventListener('input', () => { say(told, `${chance.value}%`); });
    // The scale is laid around the last reading, or where there is none around 26°, so that it gives no forecast away.
    meter.ask(before === null ? null : { temp: before, name: `It was ${degrees(before)} ${when}` }, before ?? 26);
    byId('guess').replaceChildren(
      html('h2', {}, `${open ? 'How' : 'Guess first. How'} warm will it be tomorrow at 5:30 PM?`),
      html('p', { class: 'soft' }, `${place.name}, ${dayText(day)}. Drag the marker. Then you see what fourteen models say, and tomorrow the airport’s thermometer decides who was closest.`),
      meter.root,
      ...(place.rain ? [html('div', { class: 'rain-bet' }, html('label', { for: 'chance' }, 'How likely is rain that day?'), told, chance)] : []),
      html('div', { class: 'row' }, lock, ...(open ? [] : [skip])),
      html('p', { class: 'soft' }, !setting.crowd ? 'A locked guess stays as it is, on this device.' : open ? 'You have seen the forecast, so this guess counts for you and not for the crowd.' : 'A locked guess stays as it is. It joins the other visitors’, with a random number and nothing about you.'));
    skip.addEventListener('click', () => { sawForecast(day, '*'); this.go('days'); scene.set({}); });
    lock.addEventListener('click', () => {
      // Midnight may have passed while the page stood open.
      if (openDay(now()) !== day) { this.show(); return; }
      const bet: Bet = { day, city: place.id, temp: meter.temp, rain: place.rain ? Number(chance.value) / 100 : null, saw: open };
      keepBet(bet);
      this.#o.locked(bet);
      this.go('guess'); scene.set({});
      byId('guess').querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    });
  }

  #showLocked(bet: Bet): void {
    const { today, scene, now } = this.#o, { city } = scene.now, said = spoken(today, city, now())!, meter = new Thermometer('Your guess, which is locked'), off = (r: 'ai' | 'physics' | 'best') => (said.said[r] === null ? Infinity : Math.abs(bet.temp - said.said[r]!)), near = (['best', 'ai', 'physics'] as const).reduce((a, b) => (off(b) < off(a) ? b : a)), on = html('button', { type: 'button', class: 'btn fill' }, 'See the next 5 days');
    meter.ask(null, bet.temp);
    meter.reveal({ said: said.said, half: said.half });
    on.addEventListener('click', () => { this.go('days'); });
    const wet = bet.rain === null ? '' : ` You put rain at ${percent(bet.rain)}, and ECMWF’s 50 runs at ${percent(today.rain.ensemble[city]?.[said.ahead - 1])}.`;
    byId('guess').replaceChildren(html('h2', { tabindex: -1 }, `Locked: ${degrees(bet.temp, 1)} in ${this.#place.name}`), html('p', {}, `${off(near) < Infinity ? `You are closest to ${near === 'best' ? 'our best model' : `the ${NAMES[near]}`}, ${degrees(off(near), 1)} apart.` : ''}${wet} The airport decides on ${dayText(bet.day)} at 5:30 PM, and the result is here the next morning, from about ${GRADED}.`), meter.root, html('div', { class: 'row' }, on));
  }

  // --- The next five days --------------------------------------------------------------------------------------------------------
  #showDays(): void {
    const { today, forecast, scene, now } = this.#o, { city, lead, evening } = scene.now, place = this.#place, run = dayOf(today.run), slot = today[evening ? 'pm' : 'am'], best = slot.best[city]?.[lead - 1] ?? null, half = slot.half[city]?.[lead - 1] ?? null, day = run + lead, bet = evening ? betOn(day, place.id) : undefined;
    const wet = (l: number) => { const ours = place.rain ? today.rain.trees[city]?.[l - 1] : null, theirs = forecast.ensemble.wet[city]?.[this.#late + l]; return ours ?? (theirs === null || theirs === undefined ? null : theirs / 100); }, name = (d: number) => dayText(d).replace(/ \w+$/, '');
    const cell = (l: number, pm: boolean) => {
      const x = today[pm ? 'pm' : 'am'].best[city]?.[l - 1] ?? null, b = html('button', { type: 'button', 'aria-pressed': l === lead && pm === evening, 'aria-label': `${dayText(run + l)}, ${pm ? '5:30 PM' : '5:30 AM'}: ${degrees(x)}` }, degrees(x));
      if (x !== null) b.style.setProperty('--tint', tint(x));
      b.addEventListener('click', () => { scene.set({ lead: l, evening: pm }); this.#o.turn(this.chosen); byId('days').querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true }); });
      return html('td', {}, b);
    };
    const row = (title: string, of: (l: number) => HTMLElement) => html('tr', {}, html('th', { scope: 'row' }, title), ...ALL_LEADS.map(of));
    byId('days').replaceChildren(
      html('p', { class: 'when' }, `${day === openDay(now()) ? 'Tomorrow, ' : ''}${dayText(day)}, ${evening ? '5:30 PM' : '5:30 AM'}`),
      html('div', { class: 'answer' }, html('b', {}, degrees(best, 1)), html('p', {}, 'Our best model’s forecast', html('small', {}, half === null || best === null ? '' : `Four times in five it ends up between ${degrees(best - half, 1)} and ${degrees(best + half, 1)}`)), html('b', {}, percent(wet(lead))), html('p', {}, 'Chance of rain', html('small', {}, 'in the whole day'))),
      html('div', { class: 'wide' }, html('table', { class: 'week' }, html('caption', { class: 'unseen' }, 'Our best model’s forecast for the next five days. Press a number to open it.'), html('thead', {}, html('tr', {}, html('th', {}), ...ALL_LEADS.map((l) => html('th', { scope: 'col' }, name(run + l))))), html('tbody', {}, row('5:30 AM', (l) => cell(l, false)), row('5:30 PM', (l) => cell(l, true)), row('Rain chance', (l) => html('td', {}, percent(wet(l))))))),
      ...this.#models(bet?.temp ?? null), this.#last());
  }

  /** What each model says of the hour that is picked, on one scale, and how far off each one usually is here. */
  #models(mine: number | null): HTMLElement[] {
    const { today, scene } = this.#o, { city, lead, evening } = scene.now, slot = today[evening ? 'pm' : 'am'], league = this.#o.league(), t = league?.temperature[headline(league)].airport;
    const usual = (who: Name) => t?.cities.average[TEMPERATURE.indexOf(who)]?.[lead - 1]?.[city] ?? null;
    const all = (['team', ...WEATHER] as const).map((who) => ({ who, x: (who === 'team' ? slot.best : slot[who])[city]?.[lead - 1] ?? null, usual: usual(who) })).sort((a, b) => (a.usual ?? 9) - (b.usual ?? 9)), there = [...all.flatMap(({ x }) => (x === null ? [] : [x])), ...(mine === null ? [] : [mine])];
    if (!there.length) return [];
    const low = Math.floor(Math.min(...there)), high = Math.max(low + 1, Math.ceil(Math.max(...there))), at = (x: number) => `${(((x - low) / (high - low)) * 100).toFixed(1)}%`;
    const line = (kind: string, title: HTMLElement | string, by: string, x: number | null, off: string) => { const dot = html('i', { class: kind }); if (x !== null) dot.style.left = at(x); return html('tr', { class: kind }, html('th', { scope: 'row' }, title, html('small', {}, by)), html('td', { class: 'track' }, html('div', {}, ...(x === null ? [] : [dot]))), html('td', {}, x === null ? 'not in yet' : degrees(x, 1)), html('td', {}, off)); };
    const said = all.map(({ who, x, usual }) => { const [name, by] = SHORT.temperature[who]!, open = html('button', { type: 'button', class: 'text' }, name); open.addEventListener('click', () => { this.#o.meet(who); }); return line(kindOf(who), open, who === 'team' ? '' : by, x, usual === null ? '–' : degrees(usual, 1)); });
    return [html('h3', {}, 'What each model says'), html('table', { id: 'said' }, html('caption', {}, `Those that are usually closest in ${this.#place.name} come first. Press a name to see its record.`),
      html('thead', {}, html('tr', {}, html('th', { scope: 'col' }, 'Model'), html('th', { scope: 'col', class: 'ends' }, html('span', {}, degrees(low)), html('span', {}, degrees(high))), html('th', { scope: 'col' }, 'Says'), html('th', { scope: 'col' }, 'Usually off by'))),
      html('tbody', {}, ...(mine === null ? [] : [line('you', 'You', '', mine, '')]), ...said))];
  }

  #last(): HTMLElement {
    const last = lastOutcome(this.#o.today, this.#o.scene.now.city);
    return html('p', { class: 'soft' }, last && last.temp !== null && last.said.best !== null ? `Graded last: on ${dayText(last.day)} at 5:30 PM the airport read ${degrees(last.temp)}. A day before, our best model had said ${degrees(last.said.best, 1)}, ECMWF’s AI model ${degrees(last.said.ai, 1)} and its physics model ${degrees(last.said.physics, 1)}.` : '');
  }

  // --- Hour by hour -----------------------------------------------------------------------------------------------------------------
  #showHours(): void {
    const { forecast: f, today, scene } = this.#o, { city } = scene.now, [from, to] = this.#window(), ours: Ours[] = [], place = this.#place, bet = betOn(openDay(this.#o.now()), place.id);
    for (const [slot, hour] of [['am', 0], ['pm', EVENING]] as const) today[slot].best[city]?.forEach((temp, l) => { if (temp !== null) ours.push({ hour: (this.#late + l + 1) * 24 + hour, temp, half: today[slot].half[city]?.[l] ?? null }); });
    this.#charts.show({ city, name: place.name, from, to, ours, bet: bet ? { hour: (bet.day - dayOf(f.run)) * 24 + EVENING, temp: bet.temp } : null });
    this.#charts.at(this.#hour);
    const apart = widest(f, city, from, to), wet = wettest(f, city, from, to), days = this.#reach === 2 ? 'two days' : `${this.#reach} days`;
    const one = !apart ? '' : Math.abs(apart.ai - apart.physics) < 1.5 ? `ECMWF’s two models agree to within 1.5° for the next ${days}.` : `ECMWF’s two models differ most on ${moment(startOf(f) + apart.hour * HOUR)}: physics says ${degrees(apart.physics)} and AI says ${degrees(apart.ai)}.`;
    say(byId('says'), one + (!wet ? '' : wet.chance < 15 ? ` Rain is unlikely: ${wet.chance}% at most on any day.` : ` Rain is likeliest on ${dayText(dayOf(f.run) + Math.floor(wet.hour / 24))}, at ${wet.chance}%.`));
  }

  #showLegend(field: Shown): void {
    say(byId('legend'), { temperature: 'A black dot is our best model, with the range that holds four times in five. A grey bar holds the middle 80% of ECMWF’s 50 other runs.', rain: 'Rain in each six hours. The number under a day is its chance of rain, from ECMWF’s 50 other runs.', wind: 'The dotted line is the strongest gust in the physics model. An arrow points to where the AI model’s wind blows.', humidity: 'How full of water the air is, near the ground.', cloud: 'The share of the sky that is covered.', pressure: `Falling pressure often comes before rain. ${num(1013)} hPa is usual at sea level.` }[field]);
  }
}
