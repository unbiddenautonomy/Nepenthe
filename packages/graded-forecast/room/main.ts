/** The room: a map and a city's forecast that share one time, a bet on tomorrow, ten old days, and the visitor's own record. */
import type { ToProject } from '../../../src/lib/messages.ts';
import placesFile from '../places.json' with { type: 'json' };
import { lastOutcome, outcomeOf, spoken, tally, type Bet, type Outcome } from '../core/bets.ts';
import { cityOfDay, closesAt, dayOf, indiaDay, openDay, textOf } from '../core/days.ts';
import { openFiles, type Files } from '../core/files.ts';
import { both, headline, readCity, type City, type Columns, type Judge, type League, type Place, type Today } from '../core/pack.ts';
import { HOUR, hourAt, LAST, readLayer, startOf, wettest, widest, type Forecast, type Model } from '../core/weather.ts';
import { Charts, type Ours } from './charts.ts';
import { allBets, betOn, hasSeen, keepBet, sawForecast } from './keep.ts';
import { sendBets } from './crowd.ts';
import { Lab } from './lab.ts';
import { byId, choice, html, say } from './make.ts';
import { spreads, winners, type Compared } from './marks.ts';
import { WeatherMap, type Colour } from './map.ts';
import { Panels } from './panels.ts';
import { PastDays } from './past.ts';
import { scores } from './scores.ts';
import { fetchSetting, type Setting } from './setting.ts';
import { closest, joined, type Tell } from './site.ts';
import { Thermometer } from './thermometer.ts';
import { dayText, degrees, moment, NAMES, percent } from './words.ts';

const places: readonly Place[] = placesFile, still = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
/** The site passes on that the visitor asked for less motion. */
let calm = false;
const quiet = (): boolean => calm || still.matches;
/** On the builder's own machine the time can be set, so that a test can come back the next day. */
const set = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search).get('now') : null, began = Date.now();
const now = (): number => (set ? Date.parse(set) + Date.now() - began : Date.now());
const STALE = 36 * HOUR, EVENING = 12;
/** The first of the day's runs has the evening's readings. */
const GRADED = '7 AM';

async function open(): Promise<void> {
  // The site greets the room as soon as the page has loaded. Its look is taken up at once, and the rest waits until the room is ready.
  const waiting: ToProject[] = [];
  let room: Room | null = null;
  const tell = joined((message) => {
    if (message.type === 'hello') { calm = message.reducedMotion; root.dataset['theme'] = message.theme; } else if (room) room.obey(message); else waiting.push(message);
  });
  addEventListener('storage', ({ key, newValue }) => { if ((key === 'theme' || key === 'accent') && newValue) root.dataset[key] = newValue; });
  const setting = await fetchSetting(), files = await openFiles(setting.level === 'recorded' ? 'copy' : 'store'), [today, forecast] = await Promise.all([files.json<Today>('today.json'), files.json<Forecast>('forecast.json')]);
  room = new Room(files, today, forecast, setting, tell);
  waiting.forEach((message) => { room!.obey(message); });
}

class Room {
  readonly #files: Files; readonly #today: Today; readonly #forecast: Forecast; readonly #map: WeatherMap; readonly #charts: Charts; readonly #past: PastDays; readonly #histories = new Map<string, Promise<City>>(); readonly #wholes = new Map<string, Promise<City>>();
  readonly #setting: Setting; readonly #tell: Tell; #judge: Judge; #resting = false;
  #league: League | null = null; #lab: Lab | null = null; #panels: Panels | null = null; #city: number; #hour: number; #days = 5; #compares: 'seven' | 'wins' | null = null; #ahead = 1; #among: 'weather' | 'all' = 'weather'; #compared: Compared | null = null; #playing = false; #last = 0;

  constructor(files: Files, today: Today, forecast: Forecast, setting: Setting, tell: Tell) {
    this.#setting = setting; this.#tell = tell; this.#judge = setting.judge;
    this.#files = files; this.#today = today; this.#forecast = forecast;
    const asked = places.findIndex((p) => p.id === new URLSearchParams(location.search).get('city'));
    this.#city = asked < 0 ? cityOfDay(openDay(now()), places.length) : asked;
    this.#hour = Math.round(hourAt(forecast, now()));
    this.#map = new WeatherMap(byId('map'), { places, forecast, still: quiet, open: this.#visit, layer: async (model, layer) => readLayer(forecast, await files.bytes(`map/${model}-${layer}.bin`)) });
    this.#charts = new Charts(byId('strips'), forecast, (hour) => { this.#stop(); this.#at(hour); });
    this.#past = new PastDays(byId('past-body'), this.#place, (id) => this.#history(id), Math.random);

    choice<Colour>(byId('colour'), [['temperature', 'Temperature'], ['rain', 'Rain'], ['wind', 'Wind']], 'temperature', (colour) => { this.#map.set({ colour }); });
    choice<Model | 'gap' | 'seven' | 'wins'>(byId('model'), [['ai', 'AI model'], ['physics', 'Physics model'], ['gap', 'Where they differ'], ['seven', 'All seven'], ['wins', 'Who wins']], 'ai', (model) => {
      if (model === 'seven' || model === 'wins') { this.#compares = model; this.#compare(); } else { this.#compares = null; this.#compare(); this.#map.set({ model }); }
    });
    choice<'weather' | 'all'>(byId('among'), [['weather', 'The weather models'], ['all', 'With ours']], this.#among, (among) => { this.#among = among; this.#compare(); });
    choice<number>(byId('ahead-on'), [1, 2, 3, 4, 5].map((l) => [l, l > 1 ? `${l} days` : '1 day'] as const), this.#ahead, (l) => { this.#ahead = l; this.#compare(); });
    choice<number>(byId('ahead'), [2, 5, 10, 15].map((d) => [d, `${d} days`] as const), this.#days, (days) => { this.#days = days; const [from, to] = this.#window(); if (this.#hour < from || this.#hour > to) this.#at(from); this.#showForecast(); });
    const pick = byId<HTMLSelectElement>('pick'), hour = byId<HTMLInputElement>('hour');
    pick.append(...places.map((p, n) => [p.name, n] as const).sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => html('option', { value: n }, name)));
    pick.addEventListener('change', () => { this.#visit(Number(pick.value)); });
    hour.addEventListener('input', () => { this.#stop(); this.#at(Number(hour.value), true); });
    byId('play').addEventListener('click', () => { if (this.#playing) this.#stop(); else { this.#playing = true; say(byId('play'), 'Pause'); if (this.#hour >= LAST - 1) this.#at(this.#now()); } });
    byId('go').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const city = byId('city'); city.focus({ preventScroll: true }); city.scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth' }); });
    new MutationObserver(() => { this.#map.recolour(); this.#lab?.recolour(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    this.#welcome();
    this.#open(this.#city);
    this.#at(this.#hour);
    this.#map.set({ hour: this.#hour });
    requestAnimationFrame((time) => { this.#last = time; this.#tick(time); });
    void Promise.all([files.json<League>('league.json'), files.json<Pick<League, 'rain'>>('league-rain.json')]).then(([most, { rain }]) => {
      const grades = { ...most, rain };
      this.#league = grades;
      this.#compare();
      this.#lab = new Lab({ files, today, grades, places, city: this.#city, judge: this.#judge, now, still: quiet, history: (id) => this.#history(id), whole: (id) => this.#whole(id), open: this.#visit, may: (n) => this.#may(n), see: (n) => { sawForecast(openDay(now()), places[n]!.id); this.#open(n); }, moved: () => { this.#panels?.moved(); } });
      const lab = this.#lab;
      byId('crowd').hidden = !this.#setting.crowd;
      this.#panels = new Panels({ files, today, grades, places, still: quiet, scene: () => lab.scene(), see: (n) => { sawForecast(openDay(now()), places[n]!.id); this.#open(n); }, models: () => lab.models() });
    }).catch((error: unknown) => { console.warn('The league could not be shown.', error); });
    this.#workshop();
    void this.#record();
    this.#send();
    root.dataset['ready'] = '';
  }

  /** The workshop brings its own files, so it waits to be asked. */
  #workshop(): void {
    const row = byId('workshop-open'), button = row.querySelector('button')!, note = row.querySelector('span')!;
    button.addEventListener('click', async () => {
      button.disabled = true; say(note, 'Loading.');
      try { await (await import('./workshop.ts')).open(byId('workshop-body'), { files: this.#files, places }); row.hidden = true; } catch (error) { console.warn(error); button.disabled = false; say(note, 'The workshop could not be loaded. Try again.'); }
    });
  }

  /** What the site may ask for. */
  obey(message: ToProject): void {
    if (message.type === 'pause') this.#resting = true;
    if (message.type === 'resume' && this.#resting) { this.#resting = false; requestAnimationFrame((time) => { this.#last = time; this.#tick(time); }); }
    if (message.type !== 'control') return;
    const { name, value } = message, city = places.findIndex((p) => p.id === value);
    if (name === 'city' && city >= 0) this.#visit(city);
    if (name === 'truth' && (value === 'airport' || value === 'analysis')) { this.#judge = value; this.#lab?.setJudge(value); }
  }

  get #place(): Place { return places[this.#city]!; }
  readonly #visit = (n: number): void => { this.#open(n); this.#map.near(n); };
  readonly #now = (): number => hourAt(this.#forecast, now());
  #window(): [number, number] { const from = Math.max(0, Math.min(this.#now(), LAST - this.#days * 24)); return [from, from + this.#days * 24]; }
  /** Reads something of a city once. After a failure it can be asked for again. */
  #once(kept: Map<string, Promise<City>>, id: string, read: () => Promise<City>): Promise<City> {
    const had = kept.get(id) ?? read();
    kept.set(id, had);
    had.catch(() => { kept.delete(id); });
    return had;
  }
  #file(id: string, columns: string, folder: string): Promise<City> { return Promise.all([this.#files.json<Columns>(columns), this.#files.bytes(`${folder}/${id}.bin`)]).then(([about, bytes]) => readCity(about, bytes)); }
  #history(id: string): Promise<City> { return this.#once(this.#histories, id, () => this.#file(id, 'columns.json', 'city')); }
  /** With the forecasters that only the league asks for. */
  #whole(id: string): Promise<City> { return this.#once(this.#wholes, id, () => Promise.all([this.#history(id), this.#file(id, 'others.json', 'others')]).then(([city, others]) => both(city, others))); }

  /** The map without its weather, and on each city what tells the models apart. */
  #compare(): void {
    const how = this.#compares, league = this.#league;
    if (how) this.#stop();
    byId('colour').hidden = byId('time').hidden = !!how; byId('ahead-on').hidden = !how; byId('among').hidden = how !== 'wins';
    this.#compared = how === 'seven' ? spreads(this.#today, this.#ahead) : how && league ? winners(league, headline(league), this.#ahead, this.#among) : null;
    this.#map.set({ marks: this.#compared });
    byId('won').replaceChildren(...(this.#compared?.won ?? []));
    this.#trust();
  }

  /** Who was right on the last graded evening, in the city that opens. */
  #welcome(): void {
    const last = lastOutcome(this.#today, this.#city), saved = Date.parse(this.#today.saved_at ?? this.#today.made_at), recorded = this.#setting.level === 'recorded', old = now() - Date.parse(this.#today.saved_at ?? this.#forecast.run) > STALE;
    if (last?.temp !== null && last?.temp !== undefined && last.said.ai !== null && last.said.physics !== null) {
      const when = last.day === indiaDay(now()) - 1 ? 'Yesterday' : `On ${dayText(last.day)}`;
      say(byId('lead'), `${when} at 5:30 PM, ${this.#place.name} airport read ${degrees(last.temp)}. The AI model had said ${degrees(last.said.ai, 1)}, and the physics model ${degrees(last.said.physics, 1)}. What will tomorrow bring?`);
    }
    byId('notice').hidden = !old && !recorded && !this.#today.sample;
    say(byId('notice'), this.#today.sample ? `A small sample from ${moment(saved)}, kept for tests. Only Delhi and Mumbai have their old days here.` : recorded ? `Recorded on ${moment(saved)}. New forecasts are switched off for now.` : `Last updated on ${moment(saved)}. Newer forecasts have not arrived yet.`);
  }

  #open(n: number): void {
    this.#city = n;
    byId<HTMLSelectElement>('pick').value = String(n);
    say(byId('go'), betOn(openDay(now()), this.#place.id) || this.#seen(openDay(now())) ? `${this.#place.name}’s forecast` : `Bet on ${this.#place.name}`);
    this.#map.set({ city: n });
    this.#past.move(this.#place);
    this.#showBet();
    this.#lab?.move(n);
    this.#trust();
    const last = lastOutcome(this.#today, n), best = last && closest(last);
    if (best) { this.#tell('closest', best); this.#tell('reading', last.temp!); }
  }

  #at(hour: number, typed = false): void {
    this.#hour = Math.max(0, Math.min(LAST, hour));
    const slider = byId<HTMLInputElement>('hour'), time = moment(startOf(this.#forecast) + Math.round(this.#hour) * HOUR);
    if (!typed) slider.value = String(this.#hour);
    slider.setAttribute('aria-valuetext', time);
    say(byId('when'), time);
    this.#map.set({ hour: this.#hour });
    this.#charts.at(this.#hour);
    // From the midnight on which tomorrow begins, the map shows every city's forecast for the day that is open.
    const tomorrow = openDay(now());
    if (startOf(this.#forecast) + this.#hour * HOUR >= closesAt(tomorrow)) sawForecast(tomorrow, '*');
  }

  #stop(): void { this.#playing = false; say(byId('play'), 'Play'); }

  readonly #tick = (time: number): void => {
    const passed = time - this.#last;
    this.#last = time;
    if (this.#playing) this.#at(this.#hour >= LAST ? this.#now() : this.#hour + (Math.min(60, passed) / 1000) * 7);
    this.#map.frame(passed);
    if (!this.#resting) requestAnimationFrame(this.#tick);
  };

  /** Whether the visitor has the forecast of a day, in the city that is open, or may have it without asking. */
  #seen(day: number): boolean { return !this.#setting.hide || hasSeen(day, this.#place.id); }
  #send(): void { if (this.#setting.crowd) void sendBets(now()); }

  /** Whether what is said of a city's tomorrow may be on screen. With no bet to place there is nothing to keep back. */
  #may(n: number): boolean { const day = openDay(now()), id = places[n]!.id; return !this.#setting.hide || hasSeen(day, id) || !!betOn(day, id) || !spoken(this.#today, n, now()); }

  // --- The bet on tomorrow -----------------------------------------------------------------------------------------------
  #showBet(): void {
    const day = openDay(now()), place = this.#place, bet = betOn(day, place.id), said = spoken(this.#today, this.#city, now()), at = byId('bet');
    byId('look').hidden = !bet && !!said && !this.#seen(day);
    if (!byId('look').hidden) { sawForecast(day, place.id); this.#showForecast(); }
    if (!said) { at.replaceChildren(html('p', { class: 'soft' }, 'The newest forecast here is too old to bet against. The old days below still work.')); return; }
    if (bet) { this.#showLocked(bet); return; }
    if (this.#seen(day)) {
      const more = html('button', { type: 'button', class: 'btn' }, `Bet on ${place.name} tomorrow`);
      more.addEventListener('click', () => { this.#ask(true); });
      at.replaceChildren(html('div', { class: 'row' }, more));
      return;
    }
    this.#ask(false);
  }

  #ask(saw: boolean): void {
    const day = openDay(now()), place = this.#place, city = this.#city, meter = new Thermometer(`Your bet for ${place.name} at 5:30 PM tomorrow, in degrees`), last = lastOutcome(this.#today, city), before = last?.temp ?? null, when = !last ? '' : last.day === day - 1 ? 'Today' : last.day === day - 2 ? 'Yesterday' : dayText(last.day);
    const lock = html('button', { type: 'button', class: 'btn fill' }, 'Lock my bet'), skip = html('button', { type: 'button', class: 'btn' }, 'Just show me the forecast'), chance = html('input', { type: 'range', min: 0, max: 100, step: 5, value: 20, id: 'chance' }), told = html('output', { for: 'chance' }, '20%');
    chance.addEventListener('input', () => { say(told, `${chance.value}%`); });
    // The scale is laid around the last reading, or where there is none around 26°, so that it gives no forecast away.
    meter.ask(before === null ? null : { temp: before, name: `${when} at 5:30 PM` }, before ?? 26);
    byId('bet').replaceChildren(
      html('h2', {}, `How warm will ${place.name} be tomorrow at 5:30 PM?`),
      html('p', { class: 'soft' }, `${dayText(day)}.${before === null ? '' : ` ${last!.day < day - 2 ? 'On ' : ''}${when} at that hour the airport read ${degrees(before)}.`} A locked bet stays as it is.`),
      meter.root,
      ...(place.rain ? [html('div', { class: 'rain-bet' }, html('label', { for: 'chance' }, 'How likely is rain?'), told, chance)] : []),
      html('div', { class: 'row' }, lock, ...(saw ? [] : [skip])),
      html('p', { class: 'soft' }, !this.#setting.crowd ? 'Your bet stays on this device.' : saw ? 'You have seen the forecast, so this bet counts for you and not for the crowd.' : 'Your bet joins the crowd’s, with a random number and nothing about you.'));
    skip.addEventListener('click', () => { sawForecast(day, place.id); this.#showBet(); this.#lab?.move(city); });
    lock.addEventListener('click', () => {
      // Midnight may have passed while the page stood open.
      if (openDay(now()) !== day) { this.#showBet(); return; }
      const bet: Bet = { day, city: place.id, temp: meter.temp, rain: place.rain ? Number(chance.value) / 100 : null, saw: saw || this.#seen(day) };
      keepBet(bet);
      this.#send();
      this.#tell('bet', textOf(day));
      this.#showBet();
      this.#lab?.move(city);
      byId('bet').querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
      void this.#record();
    });
  }

  #showLocked(bet: Bet): void {
    const said = spoken(this.#today, this.#city, now())!, meter = new Thermometer('Your bet, which is locked'), gap = { ai: said.said.ai === null ? null : bet.temp - said.said.ai, physics: said.said.physics === null ? null : bet.temp - said.said.physics };
    const near = (['ai', 'physics'] as const).filter((r) => gap[r] !== null).sort((a, b) => Math.abs(gap[a]!) - Math.abs(gap[b]!))[0];
    meter.ask(null, bet.temp);
    meter.reveal({ said: said.said, half: said.half });
    const wet = bet.rain === null ? '' : ` You put the chance of rain at ${percent(bet.rain)}, and ECMWF’s ensemble at ${percent(this.#today.rain.ensemble[this.#city]?.[said.ahead - 1])}.`;
    byId('bet').replaceChildren(html('h2', { tabindex: -1 }, `Locked: ${degrees(bet.temp, 1)} in ${this.#place.name}`), html('p', { class: 'soft' }, `${near ? `You are closest to the ${NAMES[near]}.` : ''}${wet} Their forecasts started at 5:30 AM on ${dayText(bet.day - said.ahead)}, so you knew more than they did. The airport grades it on ${dayText(bet.day + 1)}, from about ${GRADED}.`), meter.root);
  }

  // --- The city's forecast ----------------------------------------------------------------------------------------------
  #showForecast(): void {
    const [from, to] = this.#window(), f = this.#forecast, run = dayOf(this.#today.run) - dayOf(f.run), ours: Ours[] = [], city = this.#city;
    for (const [slot, hour] of [['am', 0], ['pm', EVENING]] as const) this.#today[slot].best[city]?.forEach((temp, l) => { if (temp !== null) ours.push({ hour: (run + l + 1) * 24 + hour, temp, half: this.#today[slot].half[city]?.[l] ?? null }); });
    const bet = betOn(openDay(now()), this.#place.id);
    this.#charts.show({ city, name: this.#place.name, from, to, ours, bet: bet ? { hour: (bet.day - dayOf(f.run)) * 24 + EVENING, temp: bet.temp } : null });
    this.#charts.at(this.#hour);
    const apart = widest(f, city, from, to), wet = wettest(f, city, from, to), days = this.#days === 2 ? 'two days' : `${this.#days} days`, when = (hour: number) => moment(startOf(f) + hour * HOUR);
    const one = !apart ? '' : Math.abs(apart.ai - apart.physics) < 1.5 ? `Both models agree to within 1.5° for the next ${days}.` : `The models differ most on ${when(apart.hour)}: physics says ${degrees(apart.physics)} and AI says ${degrees(apart.ai)}.`;
    const two = !wet ? '' : wet.chance < 15 ? ` Rain is unlikely: ${wet.chance}% at most on any day.` : ` Rain is likeliest on ${dayText(dayOf(f.run) + Math.floor(wet.hour / 24))}, at ${wet.chance}%.`;
    say(byId('says'), one + two);
  }

  #trust(): void {
    if (this.#compared) { say(byId('trust'), this.#compared.says); return; }
    if (!this.#league) return;
    const period = headline(this.#league), t = this.#league.temperature[period].airport;
    const of = (name: 'physics' | 'ai' | 'team', lead: number) => degrees(t.cities.average[t.forecasters.indexOf(name)]?.[lead - 1]?.[this.#city], 1);
    say(byId('trust'), `How far to trust it in ${this.#place.name}, by ${period === 'live' ? 'the live record' : 'replays since June 2025'}: one day ahead, the physics model has missed the temperature by ${of('physics', 1)} on average, the AI model by ${of('ai', 1)} and our best model by ${of('team', 1)}. Five days ahead it is ${of('physics', 5)}, ${of('ai', 5)} and ${of('team', 5)}. Only temperature and rain are graded, up to five days ahead.`);
  }

  // --- The visitor's own record -------------------------------------------------------------------------------------------
  async #record(): Promise<void> {
    const bets = [...allBets()].sort((a, b) => b.day - a.day), at = byId('mine');
    at.hidden = !bets.length;
    if (!bets.length) return;
    const lasted = this.#today.last ? dayOf(this.#today.last.day) : 0;
    const known = await Promise.all(bets.map(async (bet) => {
      const n = places.findIndex((p) => p.id === bet.city);
      if (n < 0 || bet.day > lasted) return { bet, outcome: null as Outcome | null };
      return { bet, outcome: await this.#history(bet.city).then((city) => outcomeOf(city, bet.day), () => null) };
    }));
    const graded = known.flatMap(({ bet, outcome }) => (outcome && outcome.temp !== null ? [{ temp: bet.temp, outcome }] : [])), score = tally(graded);
    const line = ({ bet, outcome }: (typeof known)[number]) => {
      const n = places.findIndex((p) => p.id === bet.city), name = places[n]?.name ?? bet.city, crowd = bet.day === lasted ? this.#today.last?.crowd : null, middle = crowd?.temp[n] ?? null;
      const rain = bet.rain === null || !outcome || outcome.rain === null ? '' : ` You put rain at ${percent(bet.rain)}, and it ${outcome.rain ? 'rained' : 'stayed dry'}.`;
      return html('li', {}, html('b', {}, `${dayText(bet.day)}, ${name}. `), outcome?.temp !== null && outcome?.temp !== undefined ? `You said ${degrees(bet.temp, 1)} and the airport read ${degrees(outcome.temp)}: off by ${degrees(Math.abs(bet.temp - outcome.temp), 1)}. The AI model was off by ${degrees(outcome.said.ai === null ? null : Math.abs(outcome.said.ai - outcome.temp), 1)}${middle === null ? '' : `, and the crowd of ${crowd!.n[n]} by ${degrees(Math.abs(middle - outcome.temp), 1)}`}.${rain}${bet.day === lasted && this.#today.last?.state === 'early' ? ' This is the early grade. The final one follows in two to four days.' : ''}`
        : bet.day <= lasted ? `You said ${degrees(bet.temp, 1)}. The airport sent no report for this hour, so nobody is graded.` : `You said ${degrees(bet.temp, 1)}. It is graded on ${dayText(bet.day + 1)}, from about ${GRADED}.`);
    };
    byId('mine-body').replaceChildren(html('ul', { class: 'bets' }, ...known.slice(0, 12).map(line)), ...(score ? [scores(score)] : []), html('p', { class: 'soft' }, 'This list is kept on your device only.'));
  }
}

open().catch((error: unknown) => {
  console.error(error);
  byId('notice').hidden = false;
  say(byId('notice'), 'The forecast could not be loaded. Reload the page to try again.');
});
