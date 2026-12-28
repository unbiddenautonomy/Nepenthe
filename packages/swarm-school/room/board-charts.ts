/** The Board's two charts. A strip chart is a table with a dot for each run in it, and a curve is a band over the generations. Places are shares of the width, so neither needs drawing again when the page changes size. */
import { num, type Curve, type Mine, type Strips } from '../board/rows.ts';
import { html, svg } from './make.ts';
import { CHART } from './look.ts';

const share = (part: number) => `${(100 * part).toFixed(2)}%`, ink = (series: number) => `var(--series-${series + 1})`;
/** A round number at or above n: 1, 2 or 5 and noughts. */
const round = (n: number) => { const ten = 10 ** Math.floor(Math.log10(n)); return ten * [1, 2, 5, 10].find((m) => m * ten >= n * 0.999)!; };
/** Four or five round marks from 0, or from below it, to at least `to`. A hair below 0 does not buy a mark of its own. */
function marks(lowest: number, to: number): number[] { const from = lowest < -0.05 * to ? lowest : 0, step = round((to - from) / 5), first = Math.floor(from / step), last = Math.ceil(to / step); return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(6))); }
/** Powers of 2, or of 4 where that would be too many, that hold everything between them. */
const doublings = (from: number, to: number) => { const by = to / from > 32 ? 4 : 2, power = (n: number) => Math.log2(n) / Math.log2(by), first = Math.floor(power(from)); return Array.from({ length: Math.ceil(power(to)) - first + 1 }, (_, i) => by ** (first + i)); };

/** On a phone the table is laid out as a grid, and some browsers then forget that it is a table unless it says so. */
const ROW = { role: 'row' }, CELL = { role: 'cell' };
export function stripChart({ title, unit, places, log, lines }: Strips, mine: Mine['dots']): HTMLElement {
  const known = [...lines.flatMap((l) => l.values), ...mine.map((m) => m.value)].filter((v) => v !== null), never = lines.some((l) => l.values.includes(null) || l.middle.high === null) || mine.some((m) => m.value === null);
  const ticks = log ? doublings(Math.min(...known), Math.max(...known)) : marks(Math.min(...known), Math.max(...known)), [from, to] = [ticks[0]!, ticks.at(-1)!], scale = (v: number) => (log ? Math.log2(v / from) / Math.log2(to / from) : (v - from) / (to - from));
  // Runs that never got there stand past the end of the scale.
  const end = never ? CHART.never : 1, x = (v: number | null) => share(CHART.edge + (v === null ? (1 + end) / 2 - CHART.edge : scale(v) * end) * (1 - 2 * CHART.edge)), tall = CHART.strip, half = tall / 2;
  const rows = lines.map(({ name, values, middle, series, good }, line) => {
    const ran = values.filter((v) => v !== null), picture = svg('svg', { height: tall, role: 'img', 'aria-label': `${values.length} runs${ran.length ? `, from ${num(Math.min(...ran), places)} to ${num(Math.max(...ran), places)}` : ''}` }, ...ticks.map((t) => svg('line', { class: 'grid', x1: x(t), x2: x(t), y1: 0, y2: tall })));
    values.forEach((v, i) => picture.append(svg('circle', { class: v === null ? 'dot failed' : 'dot', cx: x(v), cy: half + ((i % 5) - 2) * CHART.spread, r: CHART.dot, style: `--ink:${ink(series)}` })));
    picture.append(svg('line', { class: 'interval', x1: x(middle.low), x2: x(middle.high), y1: half, y2: half }), svg('line', { class: 'mean', x1: x(middle.mean), x2: x(middle.mean), y1: half - 9, y2: half + 9 }));
    const here = mine.filter((m) => m.line === line);
    for (const { value } of here) picture.append(svg('circle', { class: 'here', cx: x(value), cy: half, r: CHART.dot + 3 }));
    const failed = values.filter((v) => v === null).length, ended = good === undefined ? (failed ? `${failed} of ${values.length}` : 'none') : `${good} of ${values.length}`, reads = (v: number | null) => (v === null ? 'never' : num(v, v < 100 ? places : 0));
    return html('tr', ROW, html('th', { scope: 'row', role: 'rowheader' }, name), html('td', { ...CELL, class: 'strip' }, picture), html('td', CELL, reads(middle.mean)), html('td', CELL, `${reads(middle.low)} to ${reads(middle.high)}`), html('td', CELL, ended), ...(mine.length ? [html('td', CELL, here.length ? here.map((m) => reads(m.value)).join(', ') : '')] : []));
  });
  const axis = svg('svg', { height: 18, 'aria-hidden': 'true' }, ...ticks.slice(0, never ? -1 : undefined).map((t) => svg('text', { x: x(t), y: 13, 'text-anchor': 'middle' }, num(t, Number.isInteger(t) ? 0 : 1))), ...(never ? [svg('text', { x: '100%', y: 13, 'text-anchor': 'end' }, 'never')] : []));
  const heads = [unit ? `Each run, in ${unit}` : 'Each run', 'Middle', '95% interval', lines[0]!.good === undefined ? 'Failed' : 'Passed', ...(mine.length ? ['Here'] : [])].map((text, i) => html('th', { scope: 'col', role: 'columnheader', class: i ? '' : 'strip' }, text));
  return html('table', { class: mine.length ? 'strips with-mine' : 'strips', role: 'table' }, html('caption', {}, title), html('thead', { role: 'rowgroup' }, html('tr', ROW, html('td', CELL), ...heads)),
    html('tbody', { role: 'rowgroup' }, ...rows, html('tr', { class: 'axis', 'aria-hidden': 'true' }, html('td'), html('td', { class: 'strip' }, axis))));
}

/** The key under the chart is also its reading at the generation that the slider or the pointer picks. */
export function curveChart({ title, from, every = 1, mark, lines }: Curve, mine: Mine['curves']): HTMLElement {
  const length = Math.max(...lines.map((l) => l.band.mean.length), ...mine.map((m) => m.values.length)), values = [...lines.flatMap((l) => [...l.band.high, ...l.band.low]), ...mine.flatMap((m) => m.values)], last = from + (length - 1) * every, ticks = marks(Math.min(0, ...values), Math.max(mark.at, ...values)), [low, high] = [ticks[0]!, ticks.at(-1)!];
  const x = (i: number) => (100 * i) / (length - 1), y = (v: number) => 100 - (100 * (v - low)) / (high - low), path = (list: readonly number[], back = false) => { const points = list.map((v, i) => `${x(i).toFixed(2)} ${y(v).toFixed(2)}`); return (back ? points.reverse() : points).join('L'); };
  const plot = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', class: 'plot', 'aria-hidden': 'true' }, ...ticks.map((t) => svg('line', { class: 'grid', x1: 0, x2: 100, y1: y(t), y2: y(t) })), svg('line', { class: 'limit', x1: 0, x2: 100, y1: y(mark.at), y2: y(mark.at) }),
    ...lines.map(({ series, band }) => svg('path', { d: `M${path(band.high)}L${path(band.low, true)}Z`, fill: ink(series), 'fill-opacity': 0.14 })), ...lines.map(({ series, band }) => svg('path', { class: 'line', d: `M${path(band.mean)}`, stroke: ink(series) })), ...mine.map((m, i) => svg('path', { class: i ? 'line mine second' : 'line mine', d: `M${path(m.values)}` })));
  const cross = svg('line', { class: 'cross', y1: 0, y2: 100 }); plot.append(cross);
  const key = html('ul', { class: 'key' }), slider = html('input', { type: 'range', min: from, max: last, step: every, value: last, 'aria-label': `The generation to read out. ${title}` }), now = html('span'), cells = [...lines.map((l) => ({ name: l.name, colour: ink(l.series), line: 'solid', at: (i: number) => (i < l.band.mean.length ? `${num(l.band.mean[i]!)} (${num(l.band.low[i]!)} to ${num(l.band.high[i]!)})` : '') })), ...mine.map((m, i) => ({ name: m.name, colour: 'var(--fg)', line: i ? 'dotted' : 'solid', at: (i: number) => (i < m.values.length ? num(m.values[i]!) : 'over') }))].map(({ name, colour, line, at }) => { const value = html('b'); key.append(html('li', { style: `--key:${colour};--line-style:${line}` }, name, ' ', value)); return { value, at }; });
  const read = (g: number) => { const i = (g - from) / every; cross.setAttribute('x1', String(x(i))); cross.setAttribute('x2', String(x(i))); now.textContent = `Generation ${g}`; slider.setAttribute('aria-valuetext', `Generation ${g}`); for (const { value, at } of cells) value.textContent = at(i); };
  slider.addEventListener('input', () => read(Number(slider.value)));
  const frame = html('div', { class: 'curve', role: 'img', 'aria-label': `${title}. The slider below reads it out.` }, html('div', { class: 'scale' }, ...ticks.map((t) => html('span', { style: `top:${y(t).toFixed(1)}%` }, num(t, Number.isInteger(t) ? 0 : 1)))), plot, html('div', { class: 'along', 'aria-hidden': 'true' }, ...marks(from, last).filter((g) => g >= from && g <= last).map((g) => html('span', { style: `left:${x((g - from) / every).toFixed(1)}%` }, String(g)))));
  plot.addEventListener('pointermove', (e) => { const box = plot.getBoundingClientRect(), g = from + every * Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * (length - 1)); slider.value = String(g); read(g); });
  read(last);
  return html('figure', {}, html('figcaption', {}, `${title}, ${mark.says}.`), frame, html('label', { class: 'reads' }, now, slider), key);
}
