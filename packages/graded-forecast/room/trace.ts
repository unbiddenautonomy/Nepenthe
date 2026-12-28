/** The Trace: one forecast being made. The clues come in, every tree votes in turn, and the sum has to be what the job saved. */
import { dayOf } from '../core/days.ts';
import { chance, inputsOf } from '../core/explain.ts';
import { climb, type Tree } from '../core/trees.ts';
import { toldOf } from './about.ts';
import { html, say, svg } from './make.ts';
import type { Fill } from './panels.ts';
import { dayText, degrees, moment, num, percent, signed } from './words.ts';

const SECONDS = 6, HOUR = 'evening', PLACE = 'place';

/** An input as a number, for a question that compares it with a limit. */
const plain = (what: string, x: number): string => (Number.isNaN(x) ? 'missing' : what.endsWith('_root') ? `${num(x * x, 1)} mm` : what === 'ensemble' ? percent(x) : what === 'lead' ? num(x) : ['physics', 'ai', 'same'].includes(what) ? degrees(x, 1) : `${signed(x, 2)}°`);

export const fill: Fill = async (root, o) => {
  const files = await o.models(), { trees } = files, into = html('div', { class: 'inside' });
  root.append(html('p', {}, 'A model of boosted trees is a long row of small decision trees. Each one asks a few questions and votes a little warmer or a little colder. Here is every vote behind one forecast.'), html('div', { class: 'fields' }, ...(['city', 'day', 'hour', 'topic'] as const).map((f) => o.fields[f](o.scene))), into);
  let shown = '', stop = () => {};

  const paint = () => {
    const { topic, city, lead, evening, may } = o.look(), key = [topic, city, lead, evening, may].join();
    if (key === shown) return;
    shown = key; stop();
    const warm = topic === 'temperature', place = o.places[city]!, forest = trees[topic], day = dayOf(o.today.run) + lead, when = `${place.name}, ${dayText(day)}${warm ? (evening ? ', 5:30 PM' : ', 5:30 AM') : ''}`;
    if (!warm && !place.rain) { into.replaceChildren(html('p', {}, `Rain is not graded in ${place.name}. Pick another city, or temperature.`)); return; }
    if (!may) {
      const see = html('button', { type: 'button', class: 'btn' }, 'Open the forecast');
      see.addEventListener('click', () => { o.see(city); });
      into.replaceChildren(html('p', {}, `This takes apart our ${warm ? 'small ' : ''}trees’ forecast for ${when}. It stays closed until you have guessed, so that your guess stays your own.`), html('div', { class: 'row' }, see));
      return;
    }
    const inputs = inputsOf(files, topic, warm ? 'ours' : 'trees', { city, lead, evening }), names = forest.inputs, start = warm ? (inputs[0]! + inputs[1]!) / 2 : 0;
    const votes = forest.trees.map((tree) => climb(tree, inputs)), sums = votes.reduce((all, { vote }) => [...all, all.at(-1)! + vote], [start]), N = votes.length;
    const saved = (warm ? o.today[evening ? 'pm' : 'am'].ours : o.today.rain.trees)[city]?.[lead - 1] ?? null, reads = (sum: number, places = 1) => (warm ? degrees(sum, places) : `${num(chance(sum) * 100, places)}%`);
    if (Number.isNaN(sums[N]!) || saved === null) { into.replaceChildren(html('p', {}, `A number is missing for ${when}, so our trees said nothing.`)); return; }

    const drawing = svg('svg', { id: 'votes', role: 'img' }), slider = html('input', { type: 'range', min: 0, max: N, value: N, 'aria-label': 'Trees counted' }), total = html('output', { class: 'total' }), counted = html('span', { class: 'soft' }), play = html('button', { type: 'button', class: 'btn fill' }, 'Watch them vote'), path = html('ol', { class: 'path' }), which = html('h3'), end = sums[N]!, shows = warm ? end : chance(end);
    const recent = names.map((n, i) => [n, inputs[i]!] as const).filter(([n]) => !['sine', 'cosine', 'place', 'lead', HOUR].includes(n) && n !== 'difference');
    into.replaceChildren(
      html('p', {}, `${warm ? 'Our small trees’ forecast' : 'Our forecast'} for ${when}, made again in your browser. ${warm ? `ECMWF’s physics model says ${degrees(inputs[0], 1)} and its AI model ${degrees(inputs[1], 1)}. The trees start from the middle, ${degrees(start, 1)}.` : 'The trees start from even odds, and the first of them already knows how often it rains.'}`),
      html('ul', { class: 'told' }, ...recent.map(([n, x]) => html('li', {}, html('span', {}, toldOf(topic, n).name), html('b', {}, toldOf(topic, n).reads?.(x) ?? num(x))))),
      html('div', { class: 'counted' }, total, counted), html('div', { class: 'figure' }, drawing), slider, html('div', { class: 'row' }, play),
      which, path,
      html('p', { id: 'sum' }, `All ${N} votes come to ${warm ? `${signed(end - start, 2)}°, which makes ${degrees(end, 2)}` : reads(end)}. The job saved ${warm ? degrees(saved, 2) : `${num(saved * 100, 1)}%`}${o.today.saved_at ? ` on ${moment(Date.parse(o.today.saved_at))}` : ''}. ${Math.abs(shows - saved) <= (warm ? 0.0061 : 0.0011) ? 'It is the same forecast.' : `They are ${warm ? degrees(Math.abs(shows - saved), 2) : `${num(Math.abs(shows - saved) * 100, 1)} points`} apart.`}`));

    const step = (tree: Tree, fork: number): HTMLElement => {
      const what = names[tree[0][fork]!]!, x = inputs[tree[0][fork]!]!, limit = tree[1][fork]! / 1000, told = toldOf(topic, what), below = !Number.isNaN(x) && Math.round(x * 1000) <= tree[1][fork]!;
      const says = what === 'sine' || what === 'cosine' ? [dayText(day).replace(/^\w+ /, ''), ''] : what === PLACE ? [place.name, ''] : what === HOUR ? [evening ? 'evening' : 'morning', ''] : what === 'same' && !warm ? [x ? 'rain' : 'dry', ''] : Math.abs(limit) > 9e5 ? [plain(what, x), ''] : [plain(what, x), `${below ? 'not above' : 'above'} ${plain(what, limit)}`];
      return html('li', {}, html('span', {}, told.name), html('b', {}, says[0]!), html('small', {}, says[1]!));
    };
    const draw = () => {
      const k = Number(slider.value), wide = into.clientWidth, tall = 230, foot = 64, left = 46, low = Math.min(...sums), high = Math.max(...sums), pad = (high - low) * 0.12 + 0.02, x = (i: number) => left + (i / N) * (wide - left - 8), y = (v: number) => 8 + ((high + pad - v) / (high - low + 2 * pad)) * (tall - foot - 20), most = Math.max(...votes.slice(1).map((v) => Math.abs(v.vote))), zero = tall - foot / 2;
      say(total, reads(sums[k]!)); say(counted, k ? `after ${k} of ${N} trees` : 'before any tree has voted');
      slider.setAttribute('aria-valuetext', `${k} of ${N} trees, ${reads(sums[k]!)}`);
      if (wide) {
        const line = (from: number, to: number) => `M${sums.slice(from, to + 1).map((v, i) => `${x(from + i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}`, bars = (up: boolean) => votes.slice(0, k).map(({ vote }, i) => (vote > 0 === up && vote ? `M${x(i + 0.5).toFixed(1)} ${zero}V${(zero - Math.max(-1, Math.min(1, vote / most)) * (foot / 2 - 3)).toFixed(1)}` : '')).join('');
        const marks = [low, high].map((v) => svg('text', { x: 0, y: y(v) + 4 }, reads(v))), named = svg('text', { x: 0, y: zero + 4 }, 'Votes');
        drawing.setAttribute('viewBox', `0 0 ${wide} ${tall}`); drawing.setAttribute('height', String(tall)); drawing.setAttribute('aria-label', `The sum of the votes, from ${reads(sums[0]!)} to ${reads(end)}, and each tree’s own vote under it.`);
        const bar = Math.max(0.6, ((wide - left) / N) * 0.7);
        drawing.replaceChildren(svg('line', { class: 'day', x1: left, x2: wide, y1: y(end), y2: y(end) }), ...marks, named, svg('path', { class: 'rest', d: line(0, N) }), ...(k ? [svg('path', { class: 'line sum', d: line(0, k) })] : []),
          svg('line', { class: 'axis', x1: left, x2: wide, y1: zero, y2: zero }), svg('path', { class: 'vote up', 'stroke-width': bar, d: bars(true) }), svg('path', { class: 'vote down', 'stroke-width': bar, d: bars(false) }), svg('circle', { class: 'sum', cx: x(k), cy: y(sums[k]!), r: 6.5 }));
      }
      which.hidden = path.hidden = !k;
      if (!k) return;
      const { vote, forks } = votes[k - 1]!, tree = forest.trees[k - 1]!;
      say(which, `Tree ${k} asks ${forks.length} ${forks.length === 1 ? 'question' : 'questions'}, and ${Math.abs(vote) < 0.0005 ? 'votes for almost no change' : `votes ${signed(vote, 3)}${warm ? '°' : ' on the odds'}`}${k === 1 ? '. It starts from what the two models usually miss, so its vote is the largest and its bar is cut off' : ''}`);
      path.replaceChildren(...forks.map((f) => step(tree, f)));
    };
    let running = 0;
    stop = () => { cancelAnimationFrame(running); running = 0; say(play, 'Watch them vote'); };
    slider.addEventListener('input', () => { stop(); draw(); });
    play.addEventListener('click', () => {
      if (running) { stop(); return; }
      const from = Number(slider.value) >= N ? 0 : Number(slider.value), began = performance.now();
      say(play, 'Pause');
      const go = (time: number) => { const k = Math.min(N, Math.max(from, Math.round(from + ((time - began) / (SECONDS * 1000)) * N))); slider.value = String(k); draw(); if (k < N && into.isConnected) running = requestAnimationFrame(go); else stop(); };
      running = requestAnimationFrame(go);
    });
    new ResizeObserver(() => { if (drawing.isConnected) draw(); }).observe(drawing);
    draw();
  };
  paint();
  return paint;
};
