/** The correction bench: one dial for how much of the past the fix learns from, and the fix worked out again on the whole history of a city. */
import { bench, chased, LONGEST, MEMORIES, OURS, SHORTEST, type Bench as Sums } from '../core/bench.ts';
import { dayOf, textOf } from '../core/days.ts';
import type { City, Place } from '../core/pack.ts';
import { byId, say, svg } from './make.ts';
import { degrees, num, signed } from './words.ts';

/** The dial's stops: whole days, closer together where they are few. */
const STOPS = [...new Set([OURS, ...Array.from({ length: 81 }, (_, i) => Math.round(SHORTEST * (LONGEST / SHORTEST) ** (i / 80)))])].sort((a, b) => a - b);
/** The days on which ECMWF put a new version of its AI model to work, as the archive's own files say. */
const NEW_VERSIONS = [dayOf('2025-08-28'), dayOf('2026-05-13')], FROM = dayOf('2025-06-01');
const month = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export class CorrectionBench {
  readonly #dial = byId<HTMLInputElement>('dial'); readonly #curve = byId<SVGSVGElement>('curve'); readonly #chase = byId<SVGSVGElement>('chase');
  #city: City | null = null; #place: Place | null = null; #lead = 1; #sums: Sums | null = null; #points: { days: number; miss: number }[] = [];

  constructor() {
    this.#dial.min = '0'; this.#dial.max = String(STOPS.length - 1); this.#dial.value = String(STOPS.indexOf(OURS));
    this.#dial.addEventListener('input', () => { this.#draw(); });
    new ResizeObserver(() => { this.#draw(); }).observe(byId('bench-body'));
  }

  show(city: City, place: Place, lead: number): void {
    this.#city = city; this.#place = place; this.#lead = lead;
    this.#sums = bench(city, place, lead);
    this.#points = MEMORIES.map((days) => ({ days, miss: this.#sums!.miss(days) })).filter((p) => !Number.isNaN(p.miss));
    this.#draw();
  }

  #draw(): void {
    const days = STOPS[Number(this.#dial.value)]!, text = `${days} days`;
    say(byId('dial-says'), text);
    this.#dial.setAttribute('aria-valuetext', text);
    if (!this.#sums || !this.#city || !this.#place || !this.#points.length) return;
    const s = this.#sums, now = days === OURS ? s.thirty : s.miss(days), best = this.#points.reduce((a, b) => (b.miss < a.miss ? b : a)), where = this.#place.name;
    say(byId('bench-says'), Number.isNaN(now) ? `${where} has too few readings for a memory of ${text}.`
      : `With ${text} of memory, the fix misses by ${degrees(now, 2)} in ${where}, ${this.#lead} ${this.#lead > 1 ? 'days' : 'day'} ahead, over ${s.n.toLocaleString('en-GB')} replayed forecasts. ${now - best.miss < 0.01 ? 'Nothing on the dial does clearly better here.' : `The best here is about ${best.days} days, at ${degrees(best.miss, 2)}.`} ${days < best.days / 1.6 ? 'A memory this short chases the noise of single days.' : days > best.days * 2.5 ? 'A memory this long learns from a season, or a model, that has gone.' : ''}`);
    this.#drawCurve(days, now);
    this.#drawChase(days);
  }

  /** The average miss for every memory, with the visitor's own marked. */
  #drawCurve(days: number, now: number): void {
    const s = this.#sums!, wide = this.#curve.clientWidth, tall = 230, left = 44, foot = 26;
    if (!wide) return;
    const all = [...this.#points.map((p) => p.miss), s.ai, s.best, ...(Number.isNaN(now) ? [] : [now])], span = Math.max(...all) - Math.min(...all), low = Math.min(...all) - span * 0.12, high = Math.max(...all) + span * 0.14;
    const x = (d: number) => left + (Math.log(d / SHORTEST) / Math.log(LONGEST / SHORTEST)) * (wide - left - 14), y = (v: number) => 8 + ((high - v) / (high - low)) * (tall - foot - 8), out: SVGElement[] = [], step = [0.02, 0.05, 0.1, 0.2, 0.5, 1].find((n) => (high - low) / n <= 6) ?? 2;
    for (let v = Math.ceil(low / step) * step; v < high; v += step) out.push(svg('line', { class: 'day', x1: left, x2: wide, y1: y(v), y2: y(v) }), svg('text', { x: 0, y: y(v) + 4 }, degrees(v, 2)));
    for (const d of wide < 430 ? [3, 7, 14, 30, 60, 240] : [3, 7, 14, 30, 60, 120, 240]) out.push(svg('text', { x: x(d), y: tall - 5, 'text-anchor': d === 240 ? 'end' : 'middle' }, d === 240 ? '240 days' : String(d)));
    // Each level is named where the curve is furthest from its name.
    const room = (from: number, to: number, at: number) => Math.min(...this.#points.filter((p) => x(p.days) > from - 12 && x(p.days) < to + 12).map((p) => Math.abs(y(p.miss) - at)));
    const names: SVGElement[] = [];
    for (const [v, name, kind] of [[s.ai, 'AI model alone', 'ai'], [s.best, 'Our best model', 'best']] as const) {
      const long = name.length * 7.2, places = [-6, 17].flatMap((up) => [0, 0.25, 0.5, 0.75, 1].map((share) => ({ at: left + 4 + share * (wide - left - long - 8), up }))), place = places.reduce((a, b) => (room(b.at, b.at + long, y(v) + b.up - 5) > room(a.at, a.at + long, y(v) + a.up - 5) + 1 ? b : a));
      out.push(svg('line', { class: `level ${kind}`, x1: left, x2: wide, y1: y(v), y2: y(v) }));
      names.push(svg('text', { class: 'mark', x: place.at, y: y(v) + place.up }, name));
    }
    out.push(svg('path', { class: 'line fix', d: `M${this.#points.map((p) => `${x(p.days).toFixed(1)} ${y(p.miss).toFixed(1)}`).join('L')}` }));
    if (!Number.isNaN(now)) out.push(svg('line', { class: 'now', x1: x(days), x2: x(days), y1: 8, y2: tall - foot }), svg('circle', { class: 'fix', cx: x(days), cy: y(now), r: 7 }));
    this.#curve.setAttribute('viewBox', `0 0 ${wide} ${tall}`); this.#curve.setAttribute('height', String(tall));
    this.#curve.replaceChildren(...out, ...names);
  }

  /** What the AI model missed by each evening, and what the fix added in time for it. */
  #drawChase(days: number): void {
    const city = this.#city!, { missed, added } = chased(city, this.#place!, this.#lead, days), wide = this.#chase.clientWidth, tall = 210, left = 44, foot = 26, first = Math.max(0, FROM - city.first), last = city.days - 1;
    if (!wide) return;
    const seen = [...missed.slice(first)].filter((v) => !Number.isNaN(v)).map(Math.abs).sort((a, b) => a - b), most = Math.max(2, Math.ceil(seen[Math.floor(seen.length * 0.985)] ?? 2));
    const x = (run: number) => Math.round((left + ((run - first) / Math.max(1, last - first)) * (wide - left - 4)) * 10) / 10, y = (v: number) => Math.round((8 + ((most - Math.max(-most, Math.min(most, v))) / (2 * most)) * (tall - foot - 8)) * 10) / 10, out: SVGElement[] = [];
    for (const v of [-most, 0, most]) out.push(svg('line', { class: v ? 'day' : 'axis', x1: left, x2: wide, y1: y(v), y2: y(v) }), svg('text', { x: 0, y: y(v) + (v > 0 ? 9 : v < 0 ? 0 : 4) }, `${signed(v)}°`));
    let written = -99;
    for (let run = first; run <= last; run++) if (textOf(city.first + run).endsWith('-01') && x(run) - written > 84 && x(run) < wide - 30) { written = x(run); out.push(svg('text', { x: x(run), y: tall - 5, 'text-anchor': run === first ? 'start' : 'middle' }, month.format((city.first + run) * 86_400_000))); }
    let dots = '', line = '', down = false;
    for (let run = first; run <= last; run++) {
      if (!Number.isNaN(missed[run])) dots += `M${x(run)} ${y(missed[run]!)}h0`;
      const v = added[run]!;
      if (Number.isNaN(v)) { down = false; continue; }
      line += `${down ? 'L' : 'M'}${x(run)} ${y(v)}`; down = true;
    }
    for (const day of NEW_VERSIONS) { const run = day - city.first; if (run > first && run < last) out.push(svg('line', { class: 'version', x1: x(run), x2: x(run), y1: 8, y2: tall - foot }), svg('text', { class: 'mark', x: x(run) + 5, y: 20 }, 'New AI version')); }
    out.push(svg('path', { class: 'misses', d: dots }), svg('path', { class: 'line fix', d: line }));
    this.#chase.setAttribute('viewBox', `0 0 ${wide} ${tall}`); this.#chase.setAttribute('height', String(tall));
    this.#chase.setAttribute('aria-label', `What the AI model missed by each evening in ${this.#place!.name}, from ${num(-most)} to ${num(most)} degrees, and what a memory of ${days} days would have added.`);
    this.#chase.replaceChildren(...out);
  }
}
