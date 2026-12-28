/** Average misses as bars, the smallest first, with the visitor's own in the accent colour. */
import type { Score } from '../core/bets.ts';
import { html } from './make.ts';
import { degrees, NAMES, PLAYERS } from './words.ts';

export function scores({ days, miss }: Score): HTMLElement {
  const most = Math.max(...Object.values(miss), 0.1), rows = [...PLAYERS].sort((a, b) => miss[a] - miss[b]);
  return html('table', { class: 'scores' }, html('caption', {}, `Average miss over ${days} ${days === 1 ? 'day' : 'days'}. Shorter is better.`), html('tbody', {}, ...rows.map((who) => {
    const bar = html('i', { class: who });
    bar.style.width = `${Math.max(1, (miss[who] / most) * 100)}%`;
    return html('tr', who === 'you' ? { class: 'own' } : {}, html('th', { scope: 'row' }, NAMES[who]), html('td', { class: 'bar-of' }, bar), html('td', {}, degrees(miss[who], 1)));
  })));
}
