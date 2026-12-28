/** The Board: every average for every day ahead, for both periods, with places that chance cannot explain; how honest our range and the chances of rain are; and the worst misses of all. */
import { dayOf } from '../core/days.ts';
import type { Topic } from '../core/explain.ts';
import { headline, HEADLINE, type Judge, type Name, type Period, type RainName, type Table } from '../core/pack.ts';
import { kindOf, SHORT } from './about.ts';
import { choice, html, svg } from './make.ts';
import type { Fill } from './panels.ts';
import { SHAPES } from './thermometer.ts';
import { degrees, longDay, num, percent, signed } from './words.ts';

/** A city, a day, 1 for the evening, and what was said, read and analysed. Then the airport's readings a day before and after, and whether it reported rain. */
type Miss = [city: string, day: string, evening: 0 | 1, said: number, read: number, analysis: number | null, before: number | null, after: number | null, rain: number | null];
type Failures = Record<Period, Record<Name, Miss[]>>;
const DAYS = [1, 2, 3, 4, 5], many = (n: number | undefined) => (n ?? 0).toLocaleString('en-GB');
const SEASONS: Record<string, string> = { all: 'All year', winter: 'Winter', summer: 'Summer', monsoon: 'Monsoon', autumn: 'Autumn' };

function league(table: Table<Name | RainName>, topic: Topic): HTMLElement {
  const order = table.forecasters.map((name, i) => ({ name, i, first: table.average[0]?.[i] ?? Infinity })).sort((a, b) => a.first - b.first), places = topic === 'temperature' ? 2 : 3;
  const cell = (i: number, l: number) => { const x = table.average[l]?.[i], place = table.rank[l]?.[i]; return html('td', place === 1 ? { class: 'first' } : {}, x === undefined ? '–' : `${num(x, places)}${topic === 'temperature' ? '°' : ''}`, ...(place ? [html('small', {}, String(place))] : [])); };
  return html('div', { class: 'wide', tabindex: 0, role: 'group', 'aria-label': 'All averages' }, html('table', { class: 'all' },
    html('thead', {}, html('tr', {}, html('th', { scope: 'col' }, 'Model'), ...DAYS.map((d) => html('th', { scope: 'col' }, `${d} ${d > 1 ? 'days' : 'day'} ahead`)))),
    html('tbody', {}, ...order.map(({ name, i }) => html('tr', { class: kindOf(name) }, html('th', { scope: 'row' }, SHORT[topic][name]![0]), ...DAYS.map((_, l) => cell(i, l)))),
      html('tr', { class: 'count-of' }, html('th', { scope: 'row' }, 'Forecasts'), ...DAYS.map((_, l) => html('td', {}, many(table.n[l])))))));
}

/** The share of outcomes inside our range, by season, with a dot for each day ahead. */
function band(of: Record<string, [number | null, number][]>): SVGElement {
  const wide = 330, row = 27, left = 68, low = 0.7, high = 0.9, x = (v: number) => left + ((Math.max(low, Math.min(high, v)) - low) / (high - low)) * (wide - left - 16), names = Object.keys(SEASONS), tall = names.length * row + 26, out: SVGElement[] = [];
  for (const v of [0.7, 0.75, 0.8, 0.85, 0.9]) out.push(svg('line', { class: v === 0.8 ? 'now' : 'day', x1: x(v), x2: x(v), y1: 0, y2: tall - 22 }), svg('text', { x: x(v), y: tall - 5, 'text-anchor': 'middle' }, percent(v)));
  names.forEach((name, n) => {
    out.push(svg('text', { x: 0, y: n * row + 18 }, SEASONS[name]!));
    of[name]?.forEach(([share], l) => { if (share !== null) out.push(svg('circle', { class: 'inside-of', cx: x(share), cy: n * row + 14, r: 5.5 - l * 0.7 })); });
  });
  return svg('svg', { viewBox: `0 0 ${wide} ${tall}`, role: 'img', 'aria-label': `Our range should hold 80% of outcomes. A day ahead it held ${names.map((n) => `${percent(of[n]?.[0]?.[0])} in ${SEASONS[n]!.toLowerCase()}`).join(', ')}.` }, ...out);
}

/** How often it rained when a forecaster gave each chance. On the diagonal a chance means what it says. */
function honest(name: string, c: { off: number; curve: [number, number, number, number][] }): HTMLElement {
  const size = 149, pad = 22, at = (v: number) => pad + v * (size - pad - 6), up = (v: number) => 6 + (1 - v) * (size - pad - 6), out: SVGElement[] = [svg('path', { class: 'day', d: `M${at(0)} ${up(0)}L${at(1)} ${up(1)}` })];
  for (const v of [0, 0.5, 1]) out.push(svg('text', { x: at(v), y: size - 6, 'text-anchor': v === 0 ? 'start' : v === 1 ? 'end' : 'middle' }, percent(v)), ...(v ? [svg('text', { x: 0, y: up(v) + 9 }, percent(v))] : []));
  const total = c.curve.reduce((sum, [, , , n]) => sum + n, 0);
  out.push(svg('path', { class: 'line', d: `M${c.curve.map(([from, to, rained]) => `${at(from).toFixed(1)} ${up(rained).toFixed(1)}L${at(to).toFixed(1)} ${up(rained).toFixed(1)}`).join('L')}` }));
  for (const [from, to, rained, n] of c.curve) out.push(svg('circle', { class: 'fill', cx: at((from + to) / 2), cy: up(rained), r: Math.max(1.1, Math.sqrt(n / total) * 10) }));
  const title = SHORT.rain[name as RainName]![0];
  return html('figure', { class: kindOf(name) }, html('figcaption', {}, html('b', {}, title), ` off by ${num(c.off, 4)}`), svg('svg', { viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': `${title}: how often it rained, against the chance it gave. Its error is ${num(c.off, 4)}.` }, ...out));
}

function miss([, , evening, said, read, analysis, before, after, rain]: Miss, name: Name): Node[] {
  const all = [said, read, analysis, before, after].filter((x): x is number => x !== null), low = Math.min(...all) - 1.5, high = Math.max(...all) + 1.5, wide = 320, x = (v: number) => Math.round((8 + ((v - low) / (high - low)) * (wide - 16)) * 10) / 10, kind = kindOf(name), who = kind === 'before' ? 'best' : kind, part = evening ? 'evenings' : 'mornings';
  const near = [before, after].filter((v): v is number => v !== null);
  return [
    svg('svg', { viewBox: `0 0 ${wide} 30`, 'aria-hidden': 'true' }, svg('line', { class: 'axis', x1: 0, x2: wide, y1: 15, y2: 15 }), svg('line', { class: 'gap', x1: x(said), x2: x(read), y1: 15, y2: 15 }),
      ...near.map((v) => svg('line', { class: 'near', x1: x(v), x2: x(v), y1: 7, y2: 23 })), ...(analysis === null ? [] : [svg('circle', { class: 'analysis', cx: x(analysis), cy: 15, r: 5.5 })]),
      svg('path', { class: `mark ${who}`, d: SHAPES[who](x(said), 15) }), svg('rect', { class: 'read', x: x(read) - 2.5, y: 2, width: 5, height: 26, rx: 2 })),
    html('p', { class: 'soft' }, `Said ${degrees(said, 1)}, and the airport read ${degrees(read, 1)}.${analysis === null ? '' : ` ECMWF’s analysis had ${degrees(analysis, 1)}.`}${near.length === 2 ? ` The ${part} before and after read ${degrees(before, 1)} and ${degrees(after, 1)}.` : near.length ? ` The ${evening ? 'evening' : 'morning'} ${before === null ? 'after' : 'before'} read ${degrees(near[0], 1)}.` : ''}${rain === null ? '' : rain ? ' It rained that day.' : ' No rain was reported that day.'}`),
  ];
}

export const fill: Fill = async (into, o) => {
  const g = o.grades, scene = o.look(), failures = await o.files.json<Failures>('failures.json');
  let period = headline(g), topic = scene.topic, judge: Judge = scene.judge, who: Name = 'team', lead = scene.lead;
  const body = html('div', { class: 'board' }), at = (label: string) => html('div', { class: 'choice', role: 'group', 'aria-label': label }), field = (inside: HTMLElement) => html('div', { class: 'field' }, html('span', {}, inside.getAttribute('aria-label')!), inside), periods = at('Which days'), topics = at('Forecast of'), judges = at('Checked against'), whose = html('select', { class: 'btn', 'aria-label': 'Misses of' }), worst = html('ol', { class: 'worst' });
  const city = (id: string) => o.places.find((p) => p.id === id)?.name ?? id;

  const gallery = () => {
    worst.replaceChildren(...failures[period][who].map((m) => html('li', {}, html('b', {}, `${city(m[0])}, ${longDay(dayOf(m[1]))}, ${m[2] ? '5:30 PM' : '5:30 AM'}`), html('span', {}, `${signed(m[4] - m[3], 1)}°`), ...miss(m, who))));
  };
  const show = () => {
    const warm = topic === 'temperature', table = (warm ? g.temperature[period][judge] : g.rain[period]) as Table<Name | RainName>, days = table.days[0] ?? 0, crowd = g.crowd?.[topic], unit = warm ? '°' : '', digits = warm ? 2 : 3;
    judges.parentElement!.hidden = !warm;
    const parts: Node[] = [html('p', { class: 'soft' }, period === 'live' ? `${days} graded ${days === 1 ? 'day' : 'days'}. Every forecast here was saved before its weather came. With ${HEADLINE} days this becomes the record that the room shows first.` : `${days} days from June 2025 on, forecast again with only what was known at the time. Live days are never mixed in.`)];
    if (days) {
      parts.push(html('h3', {}, warm ? 'How far off each model is on average, in °C' : 'How good each chance of rain is, from 0 (perfect) to 1 (always wrong)'), league(table, topic), html('p', { class: 'soft' }, `Lower is better.${warm ? '' : ' These are Brier scores.'} ${table.rank[0] ? 'The small number is the place. Two share one when chance alone could explain the gap between them, and the best are in bold.' : 'Places need 60 days.'}`));
      if (crowd?.average && period === 'live') {
        const names = [...table.forecasters.map((n) => SHORT[topic][n]![0]), 'The crowd'];
        parts.push(html('h3', {}, 'The crowd'), html('p', {}, `On ${many(crowd.n)} city-days with at least five guesses, a day ahead: ${names.map((n, i) => `${n} ${num(crowd.average![i], digits)}${unit}`).join(', ')}.${crowd.gaps ? '' : ' Whether a gap is real can be said from 60 days on.'}`));
      }
      if (warm && judge === 'airport') parts.push(html('h3', {}, 'Does our range hold four in five?'), html('p', { class: 'soft' }, 'The share of outcomes that fell inside it. The line is where it should be. The largest dot is one day ahead, and the smallest five.'), html('div', { class: 'figure' }, band(g.band[period])));
      if (!warm) {
        const leads = at('How many days ahead'), figures = html('div', { class: 'figures' }), draw = () => { figures.replaceChildren(...Object.entries(g.rain[period].curves).flatMap(([name, by]) => (by[lead - 1] ? [honest(name, by[lead - 1]!)] : []))); };
        choice<number>(leads, DAYS.map((d) => [d, `${d} ${d > 1 ? 'days' : 'day'}`] as const), lead, (l) => { lead = l; draw(); });
        draw();
        parts.push(html('h3', {}, 'When it says 70%, does it rain 7 times in 10?'), html('p', { class: 'soft' }, 'Across, the chance that was given. Up, how often it then rained. On the thin line both are the same. A larger dot stands for more days.'), html('div', { class: 'row' }, leads), figures);
      }
    } else parts.push(html('p', {}, 'No live day has been graded yet. Each one is graded on the morning after it.'));
    body.replaceChildren(...parts);
  };
  choice<Period>(periods, [['replayed', 'Replayed'], ['live', 'Live']], period, (p) => { period = p; show(); gallery(); });
  choice<Topic>(topics, [['temperature', 'Temperature'], ['rain', 'Rain']], topic, (t) => { topic = t; show(); });
  choice<Judge>(judges, [['airport', 'Airport thermometers'], ['analysis', 'ECMWF’s analysis']], judge, (j) => { judge = j; show(); });
  whose.append(...g.temperature.replayed.airport.forecasters.map((name) => html('option', { value: name, ...(name === who ? { selected: true } : {}) }, SHORT.temperature[name]![0])));
  whose.addEventListener('change', () => { who = whose.value as Name; gallery(); });
  into.replaceChildren(html('div', { class: 'fields' }, field(periods), field(topics), field(judges)), body, html('h3', {}, 'The gallery of failures'),
    html('p', { class: 'soft' }, 'The ten worst misses a day ahead, by airport thermometers. Nobody picked them. Some were storms. Others look like a broken report, with a reading far from the days around it and from ECMWF’s own analysis. They count all the same, because a grader that drops what surprises it is no grader.'),
    html('div', { class: 'row' }, field(whose), html('span', { class: 'key soft' }, ...([['read', 'airport'], ['analysis', 'ECMWF’s analysis'], ['near', 'the day before and after']] as const).map(([mark, name]) => html('span', {}, html('i', { class: mark }), name)))), worst);
  show(); gallery();
  return () => {};
};
