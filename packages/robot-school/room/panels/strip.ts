/**
 * The Board's one kind of chart: a table with a row for each thing compared. In each row stand a dot for every training
 * seed, the mean, and the bar of its 95% interval, on one scale from 0 to 100% that every chart shares. Places are
 * shares of the width, so nothing is drawn again when the page changes size.
 */
import type { Interval } from '../../core/stats.ts';
import { el } from '../dom.ts';
import { LOOK } from '../look.ts';
import type { Bar } from './types.ts';

const NS = 'http://www.w3.org/2000/svg', { tall, dot, spread, edge } = LOOK.strip;
function svg(tag: string, props: Record<string, string | number>, ...inside: (Node | string)[]): SVGElement { const made = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) made.setAttribute(k, String(v)); made.append(...inside); return made; }
export const percent = (share: number, places = 0): string => `${(100 * share).toFixed(places)}%`;
export const range = ({ low, high }: Interval): string => `${percent(low)} to ${percent(high)}`;
const x = (share: number) => `${(100 * (edge + share * (1 - 2 * edge))).toFixed(2)}%`;
const MARKS = [0, 0.25, 0.5, 0.75, 1];

export interface StripRow { name: string; bar: Bar; more?: (string | Node)[]; strong?: boolean }
/** `line` is drawn down every row, such as a bar to clear. It is left out where the scale does not reach it. */
export function strips({ caption, of, rows, heads = [], line }: { caption: string; /** What a dot is. */ of: string; rows: readonly StripRow[]; heads?: readonly string[]; line?: { at: number; says: string } }): HTMLElement {
  const drawn = rows.map(({ name, bar, more = [], strong }) => {
    const middle = tall / 2, picture = svg('svg', { height: tall, role: 'img', 'aria-label': `${bar.dots.length} ${of}${bar.dots.length === 1 ? '' : 's'}: ${bar.dots.map((d) => percent(d)).join(', ')}` }, ...MARKS.map((m) => svg('line', { class: 'grid', x1: x(m), x2: x(m), y1: 0, y2: tall })));
    if (line && line.at <= 1) picture.append(svg('line', { class: 'limit', x1: x(line.at), x2: x(line.at), y1: 0, y2: tall }));
    picture.append(svg('line', { class: 'interval', x1: x(bar.low), x2: x(bar.high), y1: middle, y2: middle }));
    bar.dots.forEach((d, i) => picture.append(svg('circle', { class: 'dot', cx: x(d), cy: middle + (bar.dots.length > 1 ? (i - (bar.dots.length - 1) / 2) * spread : 0), r: dot }, svg('title', {}, `Seed ${i}: ${percent(d, 1)}`))));
    picture.append(svg('line', { class: 'mean', x1: x(bar.mean), x2: x(bar.mean), y1: middle - 10, y2: middle + 10 }));
    return el('tr', strong ? { className: 'strong' } : {}, el('th', { scope: 'row' }, name), el('td', { className: 'strip' }, picture), el('td', { className: 'number' }, percent(bar.mean)), el('td', { className: 'range' }, range(bar)), ...more.map((m) => el('td', { className: 'number' }, m)));
  });
  const axis = svg('svg', { height: 18, 'aria-hidden': 'true' }, ...MARKS.map((m) => svg('text', { x: x(m), y: 13, 'text-anchor': m === 0 ? 'start' : m === 1 ? 'end' : 'middle' }, percent(m)))), foot = el('tr', { className: 'axis' }, el('td'), el('td', { className: 'strip' }, axis), el('td'), el('td'), ...heads.map(() => el('td')));
  foot.setAttribute('aria-hidden', 'true');
  return el('div', { className: `strips more-${heads.length}` }, el('table', {}, el('caption', {}, caption), el('thead', {}, el('tr', {}, el('td'), ...[`Each ${of}`, 'Mean', '95% interval', ...heads].map((h, i) => el('th', { scope: 'col', className: i ? 'number' : 'strip' }, h)))), el('tbody', {}, ...drawn, foot)), ...(line ? [el('p', { className: 'soft' }, line.says)] : []));
}
