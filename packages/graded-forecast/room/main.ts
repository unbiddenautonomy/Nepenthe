/** The room: five pages that look at one scene, the map that two of them share, and the line to the site. */
import type { ToProject } from '../../../src/lib/messages.ts';
import placesFile from '../places.json' with { type: 'json' };
import { lastOutcome, spoken } from '../core/bets.ts';
import { cityOfDay, closesAt, dayOf, openDay, textOf } from '../core/days.ts';
import type { Grove, Models, Opened } from '../core/explain.ts';
import { openFiles, type Files } from '../core/files.ts';
import { both, readCity, type City, type Columns, type League, type Place, type Today } from '../core/pack.ts';
import type { Trees } from '../core/trees.ts';
import { HOUR, hourAt, LAST, readLayer, startOf, type Forecast, type Model } from '../core/weather.ts';
import { CityPanel } from './city.ts';
import type { Compare } from './compare.ts';
import { sendBets } from './crowd.ts';
import { allBets, betOn, hasSeen, sawForecast } from './keep.ts';
import { byId, choice, html, say, tabs } from './make.ts';
import { WeatherMap, type Colour } from './map.ts';
import type { Compared } from './marks.ts';
import type { Panels } from './panels.ts';
import { fields, Scene } from './scene.ts';
import { fetchSetting, type Setting } from './setting.ts';
import { closest, joined, type Tell } from './site.ts';
import { dayText, moment } from './words.ts';
import type { Why } from './why.ts';

const places: readonly Place[] = placesFile, still = matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement;
/** The site passes on that the visitor asked for less motion. */
let calm = false;
const quiet = (): boolean => calm || still.matches;
/** On the builder's own machine the time can be set, so that a test can come back the next day. */
const set = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search).get('now') : null, began = Date.now();
const now = (): number => (set ? Date.parse(set) + Date.now() - began : Date.now());
const STALE = 36 * HOUR;

const PAGES = [['forecast', 'Forecast'], ['compare', 'Compare models'], ['build', 'Build a model'], ['play', 'Play'], ['about', 'How it works']] as const;
type Page = (typeof PAGES)[number][0];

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
  readonly #files: Files; readonly #today: Today; readonly #forecast: Forecast; readonly #setting: Setting; readonly #tell: Tell;
  readonly #scene: Scene; readonly #fields: ReturnType<typeof fields>; readonly #map: WeatherMap; readonly #panel: CityPanel; readonly #page_: (page: Page) => void;
  readonly #kept = new Map<string, Promise<unknown>>();
  #league: League | null = null; #compare: Compare | null = null; #panels: Panels | null = null; #why: Why | null = null;
  #page: Page = 'forecast'; #hour: number; #running = false; #resting = false; #last = 0;

  constructor(files: Files, today: Today, forecast: Forecast, setting: Setting, tell: Tell) {
    this.#files = files; this.#today = today; this.#forecast = forecast; this.#setting = setting; this.#tell = tell;
    const asked = places.findIndex((p) => p.id === new URLSearchParams(location.search).get('city')), ahead = openDay(now()) - dayOf(today.run);
    // It opens on the evening that can be guessed.
    this.#scene = new Scene({ city: asked < 0 ? cityOfDay(openDay(now()), places.length) : asked, topic: 'temperature', lead: ahead >= 1 && ahead <= 5 ? ahead : 1, evening: true, judge: setting.judge, all: true, name: 'team', opens: 'team' });
    this.#fields = fields(places, today);
    this.#hour = Math.round(hourAt(forecast, now()));

    // --- The map, and the time on it ---
    this.#map = new WeatherMap(byId('map'), { places, forecast, still: quiet, open: this.#visit, layer: async (model, layer) => readLayer(forecast, await files.bytes(`map/${model}-${layer}.bin`)) });
    choice<Colour>(byId('colour'), [['temperature', 'Temperature'], ['rain', 'Rain'], ['wind', 'Wind']], 'temperature', (colour) => { this.#map.set({ colour }); });
    const model = byId<HTMLSelectElement>('model');
    model.addEventListener('change', () => { this.#map.set({ model: model.value as Model | 'gap' }); });
    const time = byId<HTMLInputElement>('time-of'), first = dayOf(forecast.run);
    time.addEventListener('input', () => { this.#stop(); this.#at(Number(time.value), true); });
    byId('dates').append(...Array.from({ length: LAST / 24 }, (_, d) => html('span', {}, dayText(first + d).split(' ')[0]!)));
    byId('run').addEventListener('click', () => { if (this.#running) this.#stop(); else { this.#running = true; say(byId('run'), 'Pause'); if (this.#hour >= LAST - 1) this.#at(hourAt(forecast, now())); } });
    byId('go').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const city = byId('city'); city.focus({ preventScroll: true }); city.scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth' }); });
    new MutationObserver(() => { this.#map.recolour(); this.#compare?.recolour(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    // --- The city ---
    const pick = byId<HTMLSelectElement>('pick');
    pick.append(...places.map((p, n) => [p.name, n] as const).sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => html('option', { value: n }, name)));
    pick.addEventListener('change', () => { this.#visit(Number(pick.value)); });
    this.#panel = new CityPanel({
      today, forecast, places, setting, scene: this.#scene, now, league: () => this.#league, may: this.#may, turn: (hour) => { this.#stop(); this.#at(hour); },
      locked: (bet) => { this.#send(); this.#tell('bet', textOf(bet.day)); void this.#mine(); },
      meet: (name) => { this.#scene.set({ topic: 'temperature' }); this.#scene.set({ name }); this.#page_('compare'); this.#compare?.open('ranking'); },
      asked: () => { void this.#explain(); },
    });
    this.#scene.hear((was) => { if (was.city !== this.#scene.now.city) this.#moved(); this.#lead(); this.#compare?.show(); this.#panels?.moved(); });

    this.#moved();
    this.#panel.show();
    this.#at(this.#hour);
    const asks = (): Page => PAGES.find(([id]) => id === location.hash.slice(1))?.[0] ?? 'forecast';
    this.#page_ = tabs<Page>(byId('pages'), PAGES, asks(), this.#turned);
    addEventListener('hashchange', () => { if (asks() !== this.#page) this.#page_(asks()); });
    requestAnimationFrame((t) => { this.#last = t; this.#tick(t); });
    this.#grades().then(() => { this.#panel.league(); }, (error: unknown) => { console.warn('The league could not be loaded.', error); });
    void this.#mine();
    this.#send();
    root.dataset['ready'] = '';
  }

  // --- The pages -----------------------------------------------------------------------------------------------------------------
  readonly #turned = (page: Page): void => {
    const top = byId('pages').getBoundingClientRect().top;
    if (this.#page === 'compare') this.#compare?.leave();
    if (page !== 'forecast') this.#stop();
    this.#page = page;
    this.#welcome();
    history.replaceState(null, '', `${location.pathname}${location.search}${page === 'forecast' ? '' : `#${page}`}`);
    // A page starts at its top. The tabs stay where they are.
    if (top <= 0) byId('pages').scrollIntoView();
    if (page !== 'forecast') this.#fill(page).catch((error: unknown) => { console.warn(error); this.#kept.delete(page); byId('notice').hidden = false; say(byId('notice'), 'This page could not be loaded. Open another one and come back to try again.'); });
  };

  /** Each page brings its own code and files, once, when it is opened. */
  async #fill(page: Exclude<Page, 'forecast'>): Promise<void> {
    const scene = this.#scene, all = this.#fields, files = this.#files, today = this.#today, setting = this.#setting;
    if (page === 'compare') {
      await this.#once(page, async () => {
        const [{ Compare }, grades] = await Promise.all([import('./compare.ts'), this.#grades()]);
        this.#compare = new Compare({
          today, grades, places, scene, still: quiet, fields: all, whole: (id) => this.#whole(id), models: () => this.#models(), may: this.#may, crowd: setting.crowd,
          map: (marks) => { this.#lend(marks); }, explain: () => { this.#page_('forecast'); this.#panel.go('why'); },
        });
      });
      if (this.#page === 'compare') this.#compare!.show();
    }
    if (page === 'build') await this.#once(page, async () => {
      const load = { workshop: async () => { await (await import('./workshop.ts')).open(byId('workshop'), { files, places }); }, bench: async () => {
        const bench = new (await import('./bench.ts')).CorrectionBench(), show = async () => { const { city, lead } = scene.now, whole = await this.#whole(places[city]!.id); if (scene.now.city === city && scene.now.lead === lead) bench.show(whole, places[city]!, lead); };
        byId('bench-of').append(all.city(scene), all.ahead(scene));
        scene.hear(() => { show().catch(() => { say(byId('bench-says'), 'The city’s history could not be loaded. Pick the city again to try once more.'); }); });
        await show();
      } };
      await new Promise<void>((good, bad) => { tabs<'workshop' | 'bench'>(byId('ways'), [['workshop', 'Pick features'], ['bench', 'Tune one correction']], 'workshop', (way) => { this.#once(way, load[way]).then(good, (error: unknown) => { this.#kept.delete(way); bad(error as Error); }); }); });
    });
    if (page === 'play') await this.#once(page, async () => {
      const past = new (await import('./past.ts')).PastDays(places[scene.now.city]!, (id) => this.#history(id), Math.random);
      byId('play-of').append(all.city(scene));
      scene.hear(() => { past.move(places[scene.now.city]!); });
    });
    if (page === 'about') await this.#once(page, async () => {
      const [{ Panels }, grades] = await Promise.all([import('./panels.ts'), this.#grades()]);
      this.#panels = new Panels({ files, today, grades, places, still: quiet, fields: all, scene, look: () => ({ ...scene.now, may: this.#may(scene.now.city) }), see: () => { sawForecast(openDay(now()), '*'); this.#panel.show(); scene.set({}); }, models: () => this.#models() });
    });
  }

  /** The map goes to the page that compares the models, with their marks on it, and comes back. */
  #lend(marks: Compared | null): void {
    const map = byId('map'), at = marks ? byId('winners-map') : byId('where');
    if (map.parentElement !== at) { if (marks) at.append(map); else byId('time').before(map); }
    this.#map.set({ marks });
  }

  async #explain(): Promise<void> {
    try {
      const [{ Why }, files] = await Promise.all([import('./why.ts'), this.#models()]);
      if (!this.#why) { this.#why = new Why(places, this.#today); byId('why-of').append(...(['day', 'hour', 'topic', 'model'] as const).map((f) => this.#fields[f](this.#scene))); }
      this.#why.show(files, this.#scene.now);
    } catch (error) { console.warn(error); say(byId('why-says'), 'Our models could not be loaded. Open another part and come back to try once more.'); }
  }

  /** The visitor's own guesses, and how they did. */
  async #mine(): Promise<void> { if (allBets().length) try { await (await import('./past.ts')).showMine(this.#today, places, (id) => this.#history(id)); } catch (error) { console.warn(error); } }

  // --- The files, each read once. After a failure one can be asked for again ---------------------------------------------------------
  #once<T>(id: string, read: () => Promise<T>): Promise<T> {
    const had = (this.#kept.get(id) as Promise<T> | undefined) ?? read();
    this.#kept.set(id, had);
    had.catch(() => { this.#kept.delete(id); });
    return had;
  }
  #file(id: string, columns: string, folder: string): Promise<City> { return Promise.all([this.#files.json<Columns>(columns), this.#files.bytes(`${folder}/${id}.bin`)]).then(([about, bytes]) => readCity(about, bytes)); }
  #history(id: string): Promise<City> { return this.#once(`city/${id}`, () => this.#file(id, 'columns.json', 'city')); }
  /** With the forecasters that only the league asks for. */
  #whole(id: string): Promise<City> { return this.#once(`whole/${id}`, () => Promise.all([this.#history(id), this.#file(id, 'others.json', 'others')]).then(([city, others]) => both(city, others))); }
  #grades(): Promise<League> { return this.#once('league', () => Promise.all([this.#files.json<League>('league.json'), this.#files.json<Pick<League, 'rain'>>('league-rain.json')]).then(([league, { rain }]) => (this.#league = { ...league, rain }))); }
  #models(): Promise<Opened> { return this.#once('models', () => Promise.all([this.#files.json<Models>('models.json'), this.#files.json<Trees>('trees.json'), this.#files.json<Grove>('grove.json')]).then(([models, trees, grove]) => ({ models, trees, grove }))); }

  // --- What the site may ask for ---------------------------------------------------------------------------------------------------
  obey(message: ToProject): void {
    if (message.type === 'pause') this.#resting = true;
    if (message.type === 'resume' && this.#resting) { this.#resting = false; requestAnimationFrame((time) => { this.#last = time; this.#tick(time); }); }
    if (message.type !== 'control') return;
    const { name, value } = message, city = places.findIndex((p) => p.id === value);
    if (name === 'city' && city >= 0) this.#visit(city);
    if (name === 'truth' && (value === 'airport' || value === 'analysis')) this.#scene.set({ judge: value });
  }

  /** What there is to know before any page: how old the forecast is, and whether it is a copy. */
  #welcome(): void {
    const { saved_at: at, made_at, sample } = this.#today, saved = Date.parse(at ?? made_at), recorded = this.#setting.level === 'recorded', old = now() - Date.parse(at ?? this.#forecast.run) > STALE;
    byId('notice').hidden = !old && !recorded && !sample;
    say(byId('notice'), sample ? `A small sample from ${moment(saved)}, kept for tests. Only Delhi and Mumbai have their old days here.` : recorded ? `Recorded on ${moment(saved)}. New forecasts are switched off for now.` : `Last updated on ${moment(saved)}. Newer forecasts have not arrived yet.`);
  }

  // --- The city that is open -------------------------------------------------------------------------------------------------------
  readonly #visit = (city: number): void => { this.#scene.set({ city }); this.#map.near(city); };
  #moved(): void {
    const { city } = this.#scene.now, last = lastOutcome(this.#today, city), best = last && closest(last);
    byId<HTMLSelectElement>('pick').value = String(city);
    this.#map.set({ city });
    this.#lead();
    if (best) { this.#tell('closest', best); this.#tell('reading', last.temp!); }
  }

  /** On a phone the city lies above the map, and this button leads back to it. */
  #lead(): void { const { city } = this.#scene.now, { name } = places[city]!; say(byId('go'), this.#may(city) ? `${name}’s forecast` : `Guess for ${name}`); }

  /** Whether what is said of a city's tomorrow may be on screen. With nothing left to guess there is nothing to keep back. */
  readonly #may = (n: number): boolean => { const day = openDay(now()), { id } = places[n]!; return !this.#setting.hide || hasSeen(day, id) || !!betOn(day, id) || !spoken(this.#today, n, now()); };
  #send(): void { if (this.#setting.crowd) void sendBets(now()); }

  // --- The time on the map -----------------------------------------------------------------------------------------------------------
  #at(hour: number, typed = false): void {
    this.#hour = Math.max(0, Math.min(LAST, hour));
    const slider = byId<HTMLInputElement>('time-of'), time = moment(startOf(this.#forecast) + Math.round(this.#hour) * HOUR);
    if (!typed) slider.value = String(this.#hour);
    slider.setAttribute('aria-valuetext', time);
    say(byId('when'), time);
    this.#map.set({ hour: this.#hour });
    this.#panel.at(this.#hour);
    // From the midnight on which tomorrow begins, the map shows every city's forecast for the day that is open.
    const tomorrow = openDay(now());
    if (startOf(this.#forecast) + this.#hour * HOUR >= closesAt(tomorrow)) sawForecast(tomorrow, '*');
  }
  #stop(): void { this.#running = false; say(byId('run'), 'Play the days'); }

  readonly #tick = (time: number): void => {
    const passed = time - this.#last;
    this.#last = time;
    if (this.#running) this.#at(this.#hour >= LAST ? hourAt(this.#forecast, now()) : this.#hour + (Math.min(60, passed) / 1000) * 7);
    if (byId('map').offsetParent) this.#map.frame(passed);
    if (!this.#resting) requestAnimationFrame(this.#tick);
  };
}

open().catch((error: unknown) => {
  console.error(error);
  byId('notice').hidden = false;
  say(byId('notice'), 'The forecast could not be loaded. Reload the page to try again.');
});
