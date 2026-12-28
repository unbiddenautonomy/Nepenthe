/** What the map puts on each city when it compares models: who has been closest there, or how far apart all seven are. */
import { SLOTS, TEMPERATURE, WEATHER, type League, type Name, type Period, type Today } from '../core/pack.ts';
import { kindOf, SHORT } from './about.ts';
import { html, svg } from './make.ts';
import type { Mark } from './map.ts';
import { num } from './words.ts';

/** Two letters and a colour for each. The letters say who it is, because no eight colours stay apart for every eye. */
const BADGE: Partial<Record<Name, readonly [string, string]>> = {
  physics: ['IF', '#b84a10'], ai: ['AF', '#1766c4'], gfs: ['GF', '#7d5a00'], graphcast: ['GC', '#0a7a2a'], aurora: ['Au', '#6a4ce2'], pangu: ['Pa', '#b8246a'], fourcastnet: ['FC', '#00756a'],
  team: ['TN', '#33415c'], grove: ['BT', '#33415c'], net: ['NN', '#33415c'], ours: ['ST', '#33415c'], blend: ['MA', '#33415c'], running: ['30', '#33415c'], line: ['SL', '#33415c'], same: ['=', '#6b7280'],
};
const badge = (name: Name, sure: boolean): HTMLElement => { const [text, colour] = BADGE[name]!, b = html('i', { class: sure ? 'badge sure' : 'badge' }, text); b.style.setProperty('--of', colour); return b; };
const title = (name: Name): string => SHORT.temperature[name]![0];

/** `key` stands on the map. `title` is what comes out, `says` is how to read it, and `won` counts the cities. */
export interface Compared { marks: Mark[]; key: (Node | string)[]; won: Node[]; title: string; says: string }
/** The one with the smallest average miss in each city, by airport thermometers. A full badge is a sure win, and a ring is too close to call. */
export function winners(grades: League, period: Period, lead: number, group: 'weather' | 'all'): Compared {
  const { cities } = grades.temperature[period].airport, names: readonly Name[] = group === 'weather' ? WEATHER : TEMPERATURE, won = new Map<Name, number>();
  const marks = cities.n[lead - 1]!.map((_, city): Mark => {
    const [first, second] = names.map((name) => ({ name, x: cities.average[TEMPERATURE.indexOf(name)]![lead - 1]![city] ?? Infinity })).sort((a, b) => a.x - b.x) as [{ name: Name; x: number }, { name: Name; x: number }], sure = cities.better[group]?.[lead - 1]?.[city] === 1;
    won.set(first.name, (won.get(first.name) ?? 0) + 1);
    return { badge: badge(first.name, sure), text: `${title(first.name)}, ${second.x - first.x < 0.005 ? 'level with' : `${num(second.x - first.x, 2)}° ahead of`} ${title(second.name)}` };
  });
  const order = [...won].sort((a, b) => b[1] - a[1]), sure = (cities.better[group]?.[lead - 1] ?? []).filter((x) => x === 1).length, [best, many] = order[0]!;
  return {
    marks, key: [], won: order.map(([name, n]) => { const bar = html('i', { class: 'bar' }); bar.style.width = `${(n / many) * 100}%`; bar.style.background = BADGE[name]![1]; return html('li', {}, badge(name, true), html('span', {}, title(name)), html('span', {}, bar), html('b', {}, String(n))); }),
    title: `${title(best)} is ${group === 'weather' ? 'the closest weather model' : 'the closest'} in ${many} of ${marks.length} cities`,
    says: `The badge on each city is the model that has been off by least there, ${lead} ${lead > 1 ? 'days' : 'day'} ahead, by airport thermometers. A filled badge is a sure win, in ${sure || 'no'} ${sure === 1 ? 'city' : 'cities'}. An empty one is too close to call. Press a city to see by how much.`,
  };
}

const WIDE = 62, REACH = 4;
/** What the seven weather models say of one evening, as dots around their average. The average itself is not told, so nothing is given away before a bet. */
export function spreads(today: Today, lead: number): Compared {
  const pm = today[SLOTS[1]!], x = (v: number) => WIDE / 2 + (Math.max(-REACH, Math.min(REACH, v)) / REACH) * (WIDE / 2 - 4), all: number[] = [];
  const marks = pm.physics.map((_, city): Mark => {
    const said = WEATHER.flatMap((name) => { const v = pm[name][city]?.[lead - 1]; return v === null || v === undefined ? [] : [{ name, v }]; }), middle = said.reduce((sum, { v }) => sum + v, 0) / said.length, apart = Math.max(...said.map(({ v }) => v)) - Math.min(...said.map(({ v }) => v));
    all.push(apart);
    return { text: `${num(apart, 1)}°`, strip: svg('svg', { width: WIDE, height: 14, viewBox: `0 0 ${WIDE} 14`, 'aria-hidden': 'true' }, svg('line', { class: 'day', x1: 0, x2: WIDE, y1: 7, y2: 7 }), svg('line', { class: 'now', x1: WIDE / 2, x2: WIDE / 2, y1: 2, y2: 12 }), ...said.map(({ name, v }) => svg('circle', { class: `one ${kindOf(name)}`, cx: x(v - middle).toFixed(1), cy: 7, r: 3.4 }))) };
  });
  const usual = [...all].sort((a, b) => a - b)[all.length >> 1];
  return { marks, won: [], key: [html('span', { class: 'kinds' }, html('b', { class: 'physics' }, 'Physics'), html('b', { class: 'ai' }, 'AI')), `${num(-REACH)}° to +${REACH}°`], title: `In half of the cities, the seven models are more than ${num(usual, 1)}° apart`, says: `Each strip is one city at 5:30 PM, ${lead} ${lead > 1 ? 'days' : 'day'} after the run began. A dot is one weather model, and the line in the middle is their average. The number is the gap between the warmest and the coldest. The forecast itself stays hidden here, so your guess is still yours.` };
}
