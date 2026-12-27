/** The glass bar under the field. Before Play it says one sentence. While something runs it shows what is measured, and read out in order the words still make a sentence. */
import { html, svg } from './make.ts';

const polar = (r: number, turn: number) => { const t = (turn * Math.PI) / 180; return `${(40 + r * Math.sin(t)).toFixed(1)} ${(38 - r * Math.cos(t)).toFixed(1)}`; }, WIDE = 110;
const arc = `M${polar(33, -WIDE)}A33 33 0 1 1 ${polar(33, WIDE)}`, ticks = Array.from({ length: 11 }, (_, i) => { const t = -WIDE + (2 * WIDE * i) / 10; return `M${polar(27, t)}L${polar(i % 5 ? 24 : 21, t)}`; }).join('');

export interface Reading { value: string; name: string; /** The name is read before the value. */ first?: boolean }
export class Instruments {
  #bar: HTMLElement; #cells: { value: HTMLElement; name: HTMLElement }[] = []; #share = svg('path', { class: 'vl', d: arc, pathLength: 100 }); #needle = svg('path', { class: 'nd', d: 'M40 44V14' }); #said = '';
  constructor(bar: HTMLElement) { this.#bar = bar; }

  say(text: string): void {
    this.#cells = []; if (this.#said === text) return;
    this.#said = text; this.#bar.replaceChildren(html('p', { class: 'gl' }, text));
  }
  /** `walking` is the share that the dial shows. It stands with the reading that has no name of its own beside it: the last but one. */
  show(readings: readonly Reading[], walking: number): void {
    if (this.#cells.length !== readings.length) {
      this.#said = ''; this.#cells = [];
      const dial = svg('svg', { class: 'dial', viewBox: '0 0 80 56', 'aria-hidden': 'true' }, svg('path', { class: 'tr', d: arc }), this.#share, svg('path', { class: 'tk', d: ticks }), this.#needle, svg('circle', { class: 'hb', cx: 40, cy: 38, r: 3.5 }));
      this.#bar.replaceChildren(...readings.map(({ first }, i) => {
        const value = html('b'), name = html('span'); this.#cells.push({ value, name });
        return html('p', { class: first ? 'gl first' : 'gl' }, ...(i === readings.length - 2 ? [dial] : []), html('span', { class: 'rd' }, ...(first ? [name, ' ', value] : [value, ' ', name])), ...(i < readings.length - 1 ? [html('span', { class: 'unseen' }, ' · ')] : []));
      }));
    }
    readings.forEach(({ value, name }, i) => { const cell = this.#cells[i]!; if (cell.value.textContent !== value) cell.value.textContent = value; if (cell.name.textContent !== name) cell.name.textContent = name; });
    this.#share.style.strokeDasharray = `${(100 * walking).toFixed(1)} 200`; this.#needle.style.transform = `rotate(${(WIDE * (2 * walking - 1)).toFixed(1)}deg)`;
  }
}
