/**
 * A thermometer to guess on. It is a slider, so it works by mouse, by touch and by keys, and says its value aloud. When the
 * guess is locked the forecasters' marks slide in, each with a shape and a name of its own.
 */
import type { Rival } from '../core/bets.ts';
import { html, say, svg } from './make.ts';
import { degrees, NAMES } from './words.ts';

export interface Reveal { said: Record<Rival, number | null>; half: number | null; /** What the airport then read. */ read?: number | null }
/** A reading that the visitor knows before the guess, with a name. */
export interface Known { temp: number; name: string }
const REACH = 12, STEP = 0.5, HEIGHT = 134, ROW = 76;
/** Marks closer together than this, in pixels, stand above each other. */
const CLOSE = 17, RISE = 15;
/** Each forecaster has a shape of its own. */
export const SHAPES: Record<Rival | 'you', (x: number, y: number) => string> = {
  you: (x, y) => `M${x} ${y - 9}l9 9l-9 9l-9 -9z`,
  ai: (x, y) => `M${x - 6.5} ${y}a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0z`,
  physics: (x, y) => `M${x - 6} ${y - 6}h12v12h-12z`,
  best: (x, y) => `M${x} ${y - 8}l7.5 13h-15z`,
};

export class Thermometer {
  readonly root = html('div', { class: 'thermometer' }); readonly #input: HTMLInputElement; readonly #value = html('output'); readonly #drawing = svg('svg', { height: HEIGHT, 'aria-hidden': 'true' }); readonly #key = html('ul', { class: 'said' });
  #low = 0; #known: Known | null = null; #reveal: Reveal | null = null;

  constructor(label: string, moved: (temp: number) => void = () => {}) {
    this.#input = html('input', { type: 'range', step: STEP, 'aria-label': label });
    this.#input.addEventListener('input', () => { this.#tell(); this.#draw(); moved(this.temp); });
    this.root.append(html('p', { class: 'yours' }, 'Your guess', this.#value), html('div', { class: 'scale-of' }, this.#drawing, this.#input), this.#key);
    new ResizeObserver(() => this.#draw()).observe(this.root);
  }

  get temp(): number { return Number(this.#input.value); }

  /** A new guess. The scale is laid around `middle`, and the marker starts on it. */
  ask(known: Known | null, middle: number): void {
    this.#known = known; this.#reveal = null; this.#low = Math.round(middle) - REACH;
    this.#input.min = String(this.#low); this.#input.max = String(this.#low + 2 * REACH); this.#input.value = String(middle); this.#input.disabled = false;
    this.root.classList.remove('open');
    this.#key.replaceChildren();
    this.#tell(); this.#draw();
  }

  reveal(what: Reveal): void {
    this.#reveal = what;
    this.#input.disabled = true;
    const read = what.read ?? null, off = (x: number | null) => (x === null || read === null ? '' : `, off by ${degrees(Math.abs(x - read), 1)}`);
    const line = (who: Rival | 'you', x: number | null) => html('li', { class: who }, svg('svg', { width: 18, height: 18, 'aria-hidden': 'true' }, svg('path', { d: SHAPES[who](9, who === 'best' ? 10 : 9) })), html('span', {}, NAMES[who]), html('b', {}, `${degrees(x, 1)}${off(x)}`));
    this.#key.replaceChildren(line('you', this.temp), line('ai', what.said.ai), line('physics', what.said.physics), line('best', what.said.best));
    this.#draw();
    this.root.classList.add('open');
  }

  #tell(): void { const text = degrees(this.temp, 1); say(this.#value, text); this.#input.setAttribute('aria-valuetext', `${this.temp} degrees`); }

  #draw(): void {
    const wide = this.#drawing.clientWidth, inset = 14;
    if (!wide) return;
    const x = (t: number) => Math.round((inset + ((Math.max(this.#low, Math.min(this.#low + 2 * REACH, t)) - this.#low) / (2 * REACH)) * (wide - 2 * inset)) * 10) / 10, out: SVGElement[] = [], you = x(this.temp), { said, half, read } = this.#reveal ?? { said: null, half: null, read: null };
    this.#drawing.setAttribute('viewBox', `0 0 ${wide} ${HEIGHT}`);
    out.push(svg('rect', { class: 'tube', x: inset - 7, y: ROW - 7, width: wide - 2 * inset + 14, height: 14, rx: 7 }), svg('rect', { class: 'mercury', x: inset - 4, y: ROW - 4, width: Math.max(8, you - inset + 4), height: 8, rx: 4 }));
    for (let t = this.#low; t <= this.#low + 2 * REACH; t++) {
      const whole = t % 5 === 0;
      out.push(svg('line', { class: 'tick', x1: x(t), x2: x(t), y1: ROW + 13, y2: ROW + (whole ? 21 : 17) }));
      if (whole) out.push(svg('text', { x: x(t), y: ROW + 37, 'text-anchor': 'middle' }, degrees(t)));
    }
    const flag = (at: number, name: string, up: number, kind: string) => { const end = at > wide - 90 ? 'end' : at < 90 ? 'start' : 'middle'; out.push(svg('line', { class: `stem ${kind}`, x1: at, x2: at, y1: ROW - 10, y2: up + 4 }), svg('text', { class: kind, x: at, y: up, 'text-anchor': end }, name)); };
    if (this.#known && !this.#reveal) flag(x(this.#known.temp), this.#known.name, 14, 'before');
    if (read !== null && read !== undefined) flag(x(read), `The airport read ${degrees(read)}`, 14, 'read');
    if (said) {
      if (said.best !== null && half !== null) out.push(svg('rect', { class: 'band', x: x(said.best - half), width: x(said.best + half) - x(said.best - half), y: ROW - 11, height: 22, rx: 11 }));
    }
    // Everyone stands on the scale, or above whoever is there already.
    const stood: { at: number; level: number }[] = [];
    for (const who of ['you', 'ai', 'physics', 'best'] as const) {
      const temp = who === 'you' ? this.temp : said?.[who] ?? null;
      if (temp === null) continue;
      const at = x(temp);
      let level = 0;
      while (stood.some((s) => s.level === level && Math.abs(s.at - at) < CLOSE)) level++;
      stood.push({ at, level });
      out.push(svg('path', { class: `mark ${who}`, d: SHAPES[who](at, ROW - level * RISE) }));
    }
    this.#drawing.replaceChildren(...out);
  }
}
