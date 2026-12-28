/** How the models differ: how fast each gets worse, which of them say the same, and how each does in every city. Each picture has what comes out of it as its title. */
import { headline, WEATHER, type Judge, type League, type Name, type Place } from '../core/pack.ts';
import { ALL_LEADS } from '../core/score.ts';
import { kindOf, SHORT, type Any } from './about.ts';
import { byId, html, say, svg } from './make.ts';
import { degrees, num } from './words.ts';

export type Picture = 'fades' | 'everywhere' | 'alikes';
interface Asks { lead: number; judge: Judge; name: Any; city: number }
const title = (name: Name): string => SHORT.temperature[name]![0], NAMED: readonly Name[] = ['team', 'ai', 'physics', 'gfs', 'same'], LINE = 15;

export class Differ {
  readonly #grades: League; readonly #places: readonly Place[]; #asks: Asks | null = null; #picture: Picture = 'fades';

  constructor(grades: League, places: readonly Place[], open: (city: number) => void) {
    this.#grades = grades; this.#places = places;
    byId('cities').addEventListener('click', (e) => { const city = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset['n']; if (city) open(Number(city)); });
    for (const id of ['decay', 'alike']) new ResizeObserver(() => { if (this.#asks) this.show(this.#picture, this.#asks); }).observe(byId(id).parentElement!);
  }

  show(picture: Picture, asks: Asks): void { this.#picture = picture; this.#asks = asks; if (picture === 'fades') this.#decay(asks); if (picture === 'alikes') this.#alike(asks); if (picture === 'everywhere') this.#cities(asks); }

  /** Every forecaster's average miss from one to five days ahead. Five are named, and so is the one that is open. */
  #decay({ judge, name }: Asks): void {
    const at = byId<SVGSVGElement>('decay'), t = this.#grades.temperature[headline(this.#grades)][judge], wide = at.clientWidth, tall = 400, left = 46, right = 158, foot = 26;
    if (!wide) return;
    const every = t.forecasters.map((who, i) => ({ who, by: t.average.map((of) => of?.[i] ?? NaN) })), all = every.flatMap(({ by }) => by).filter((v) => !Number.isNaN(v)), low = Math.min(...all) - 0.05, high = Math.max(...all) + 0.05;
    const x = (lead: number) => left + ((lead - 1) / 4) * (wide - left - right), y = (v: number) => 8 + ((high - v) / (high - low)) * (tall - foot - 8), out: SVGElement[] = [];
    for (let v = Math.ceil(low * 4) / 4; v < high; v += 0.25) out.push(svg('line', { class: 'day', x1: left, x2: wide - right, y1: y(v), y2: y(v) }), svg('text', { x: 0, y: y(v) + 4 }, degrees(v, 2)));
    for (const lead of ALL_LEADS) out.push(svg('text', { x: x(lead), y: tall - 5, 'text-anchor': 'middle' }, lead === 1 ? '1 day' : lead === 5 ? '5 days' : String(lead)));
    const named = new Set<Any>([...NAMED, name]), order = [...every].sort((a, b) => Number(named.has(a.who)) - Number(named.has(b.who)) || Number(a.who === name) - Number(b.who === name)), ends = every.filter(({ who, by }) => named.has(who) && !Number.isNaN(by[4])).map(({ who, by }) => ({ who, to: y(by[4]!), at: y(by[4]!) })).sort((a, b) => a.to - b.to);
    for (const { who, by } of order) if (!by.some(Number.isNaN)) out.push(svg('path', { class: `line ${kindOf(who)}${named.has(who) ? '' : ' faint'}${who === name ? ' open' : ''}`, d: `M${by.map((v, l) => `${x(l + 1).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}` }, svg('title', {}, title(who))));
    // Names that would lie on each other are moved apart.
    ends.forEach((e, i) => { if (i) e.at = Math.max(e.at, ends[i - 1]!.at + LINE); });
    for (let i = ends.length - 1, most = tall - foot; i >= 0; i--) { ends[i]!.at = Math.min(ends[i]!.at, most); most = ends[i]!.at - LINE; }
    for (const { who, to, at } of ends) out.push(svg('path', { class: 'stem', d: `M${wide - right + 4} ${to}L${wide - right + 14} ${at}` }), svg('text', { class: who === name ? 'own' : '', x: wide - right + 18, y: at + 4 }, title(who)));
    at.setAttribute('viewBox', `0 0 ${wide} ${tall}`); at.setAttribute('height', String(tall));
    at.setAttribute('aria-label', `Average miss from one to five days ahead. ${every.map(({ who, by }) => `${title(who)} ${num(by[0], 2)} to ${num(by[4], 2)}`).join(', ')}.`);
    at.replaceChildren(...out);
    const of = (who: Name) => every.find((e) => e.who === who)!.by, best = WEATHER.reduce((a, b) => (of(b)[0]! < of(a)[0]! ? b : a)), five = of('team')[4]!, one = of(best)[0]!, loses = [...WEATHER].sort((a, b) => of(b)[4]! - of(b)[0]! - of(a)[4]! + of(a)[0]!)[0]!;
    say(byId('fades-title'), five < one ? `Our best model five days ahead (${num(five, 2)}°) is closer than any weather model one day ahead (${num(one, 2)}°)` : `${title(loses)} gets worse fastest, by ${num(of(loses)[4]! - of(loses)[0]!, 2)}° in four days`);
  }

  /** A flat map of the models: those that say the same stand together, whoever was right. */
  #alike({ lead, name }: Asks): void {
    const { names, apart, at, kept } = this.#grades.alike, stand = at[lead - 1], gap = apart[lead - 1], drawing = byId<SVGSVGElement>('alike');
    drawing.parentElement!.hidden = !stand;
    const wide = drawing.clientWidth;
    if (!stand || !gap || !wide) return;
    const tall = 400, pad = 14, xs = stand.map(([a]) => a), ys = stand.map(([, b]) => b), span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * (wide / tall)), one = (wide - pad - 112) / span, x = (v: number) => pad + (v - Math.min(...xs)) * one, y = (v: number) => tall / 2 - (v - (Math.max(...ys) + Math.min(...ys)) / 2) * one;
    const taken: { x: number; y: number; long: number }[] = [], pairs = names.flatMap((a, i) => names.slice(i + 1).map((b, k) => ({ a, b, gap: gap[i]![i + 1 + k]! }))).filter(({ a, b }) => a !== 'team' && b !== 'team').sort((a, b) => a.gap - b.gap), marks: SVGElement[] = [], words: SVGElement[] = [];
    // The three closest pairs are joined.
    for (const { a, b } of pairs.slice(0, 3)) { const [i, j] = [names.indexOf(a), names.indexOf(b)]; marks.push(svg('line', { class: 'gap', x1: x(xs[i]!), y1: y(ys[i]!), x2: x(xs[j]!), y2: y(ys[j]!) })); }
    names.forEach((who, i) => {
      const at = { x: x(xs[i]!), y: y(ys[i]!) }, long = title(who).length * 7.6, spots = [[12, 5], [-12 - long, 5], [-long / 2, -13], [-long / 2, 25]] as const;
      const free = spots.find(([dx, dy]) => at.x + dx > 0 && at.x + dx + long < wide && !names.some((_, j) => { const o = { x: x(xs[j]!), y: y(ys[j]!) }; return j !== i && o.x > at.x + dx - 9 && o.x < at.x + dx + long + 9 && Math.abs(o.y - (at.y + dy - 5)) < 14; }) && !taken.some((t) => Math.abs(t.y - (at.y + dy)) < 14 && t.x < at.x + dx + long + 6 && t.x + t.long > at.x + dx)) ?? spots[0];
      taken.push({ x: at.x + free[0], y: at.y + free[1], long });
      marks.push(svg('circle', { class: `one ${kindOf(who)}${who === name ? ' open' : ''}`, cx: at.x, cy: at.y, r: 7.5 }, svg('title', {}, title(who))));
      const [dx, dy] = free, beside = dy === 5 ? Math.sign(dx) : 0;
      words.push(svg('text', { class: 'mark', x: at.x + beside * 12, y: at.y + dy, 'text-anchor': beside ? (beside > 0 ? 'start' : 'end') : 'middle' }, title(who)));
    });
    drawing.setAttribute('viewBox', `0 0 ${wide} ${tall}`); drawing.setAttribute('height', String(tall));
    drawing.replaceChildren(...marks, ...words);
    const near = pairs[0]!, far = WEATHER.map((who) => ({ who, by: WEATHER.reduce((sum, other) => sum + gap[names.indexOf(who)]![names.indexOf(other)]!, 0) / (WEATHER.length - 1) })).sort((a, b) => b.by - a.by)[0]!;
    say(byId('alike-title'), `${title(near.a)} and ${title(near.b)} say almost the same. ${title(far.who)} goes its own way`);
    say(byId('alike-says'), `${title(near.a)} and ${title(near.b)} are only ${degrees(near.gap, 1)} apart on average, and ${title(far.who)} is ${degrees(far.by, 1)} from the others. The three closest pairs are joined by a line. A flat picture can show ${Math.round((kept[lead - 1] ?? 0) * 100)}% of the differences.`);
    drawing.setAttribute('aria-label', `${byId('alike-title').textContent!}. ${byId('alike-says').textContent!}`);
  }

  /** A row for each city from north to south, darker where a model misses by more. */
  #cities({ lead, judge, name, city }: Asks): void {
    const { forecasters, cities } = this.#grades.temperature[headline(this.#grades)][judge], shown = [...WEATHER, ...(WEATHER.includes(name as 'ai') || name === 'team' ? [] : [name as Name]), 'team'] as Name[], of = (who: Name, n: number) => cities.average[forecasters.indexOf(who)]?.[lead - 1]?.[n] ?? null;
    const rows = this.#places.map((p, n) => ({ p, n })).sort((a, b) => b.p.lat - a.p.lat).map(({ p, n }) => {
      const by = shown.map((who) => of(who, n)), first = Math.min(...WEATHER.map((who) => of(who, n) ?? Infinity)), best = WEATHER.find((who) => of(who, n) === first);
      return html('tr', n === city ? { class: 'here' } : {}, html('th', { scope: 'row' }, html('button', { type: 'button', class: 'text', 'data-n': n }, p.name)), ...by.map((v, i) => {
        const cell = html('td', shown[i] === best ? { class: 'won-it' } : {}, html('span', {}, num(v, 1)));
        if (v !== null) cell.style.setProperty('--much', `${Math.round(Math.min(1, Math.max(0, (v - 0.5) / 2.5)) * 78)}%`);
        return cell;
      }));
    });
    byId('cities').replaceChildren(html('table', {}, html('thead', {}, html('tr', {}, html('th', { scope: 'col' }, 'City'), ...shown.map((who) => html('th', { scope: 'col', class: who === name ? 'own' : '' }, html('span', {}, title(who), html('small', {}, SHORT.temperature[who]![1])))))), html('tbody', {}, ...rows)));
    const mean = (n: number) => WEATHER.reduce((sum, who) => sum + (of(who, n) ?? NaN), 0) / WEATHER.length, order = this.#places.map((p, n) => ({ name: p.name, by: mean(n) })).filter(({ by }) => !Number.isNaN(by)).sort((a, b) => a.by - b.by), easy = order[0], hard = order.at(-1);
    say(byId('cities-title'), easy && hard ? `${hard.name} is the hardest city, and ${easy.name} the easiest` : 'City by city');
    say(byId('cities-says'), `Each number is how many degrees a model is off by on average, ${lead} ${lead > 1 ? 'days' : 'day'} ahead, ${judge === 'airport' ? 'checked against airport thermometers' : 'checked against ECMWF’s own analysis'}. Darker is worse. The ring marks the closest weather model in that city. The last column is ours. Cities run from north to south.`);
  }
}
