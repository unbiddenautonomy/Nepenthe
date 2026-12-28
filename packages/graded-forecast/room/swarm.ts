/** Five hundred past forecasts, a dot each, in a row for every clue that the trees use. */
import { behind, together, type Opened, type Topic } from '../core/explain.ts';
import { toldOf, type Any } from './about.ts';
import { signed } from './words.ts';

/** These stand for a choice and not for an amount, so they have no low and no high. */
const NO_ORDER = ['season', 'place'], MOST = 12;
interface Line { what: string; moved: readonly number[]; were: readonly number[]; matters: number }

export class Swarm {
  readonly #canvas: HTMLCanvasElement; #lines: Line[] = []; #topic: Topic = 'temperature'; #name: Any = 'grove'; #own: ReadonlyMap<string, number> | null = null; #wide = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    new ResizeObserver(() => { if (canvas.clientWidth !== this.#wide) this.draw(); }).observe(canvas.parentElement!);
  }

  /** The trees behind a model. It returns the clues, the strongest first. `own` is how far each input moved the forecast that is open, and gets a ring in each row. */
  show(files: Opened, topic: Topic, name: Any, own: ReadonlyMap<string, number> | null): string[] {
    const { inputs, many } = behind(files, topic, name), lines = new Map<string, Line>();
    this.#topic = topic; this.#name = name; this.#own = own;
    inputs.forEach((input, i) => {
      const what = together(input), had = lines.get(what);
      lines.set(what, had ? { ...had, moved: had.moved.map((x, k) => x + many.moved[i]![k]!) } : { what, moved: many.moved[i]!, were: many.inputs[i]!.map((x) => x ?? NaN), matters: 0 });
    });
    this.#lines = [...lines.values()].map((l) => ({ ...l, matters: l.moved.reduce((sum, x) => sum + Math.abs(x), 0) / l.moved.length })).sort((a, b) => b.matters - a.matters).slice(0, MOST);
    this.draw();
    return this.#lines.map(({ what }) => what);
  }

  draw(): void {
    const canvas = this.#canvas, wide = canvas.clientWidth, sharp = Math.min(2, devicePixelRatio || 1), narrow = wide < 560, left = narrow ? 0 : 250, high = narrow ? 46 : 34, tall = this.#lines.length * high + 34;
    this.#wide = wide;
    if (!wide || !this.#lines.length) return;
    canvas.width = wide * sharp; canvas.height = tall * sharp; canvas.style.height = `${tall}px`;
    const pen = canvas.getContext('2d')!, style = getComputedStyle(canvas), colour = (name: string) => style.getPropertyValue(name).trim(), warm = this.#topic === 'temperature';
    pen.scale(sharp, sharp);
    const most = Math.max(...this.#lines.flatMap((l) => l.moved.map(Math.abs)), ...(this.#own?.values() ?? []), 0.1) * 1.04, x = (v: number) => left + 8 + ((v + most) / (2 * most)) * (wide - left - 16), sans = style.fontFamily;
    pen.textBaseline = 'middle'; pen.textAlign = 'center'; pen.font = `500 13px ${sans}`;
    for (const v of warm ? [-3, -2, -1, 0, 1, 2, 3] : [-2, 0, 2]) {
      if (Math.abs(v) > most) continue;
      pen.strokeStyle = colour(v ? '--line' : '--mute'); pen.beginPath(); pen.moveTo(x(v), 0); pen.lineTo(x(v), tall - 26); pen.stroke();
      pen.fillStyle = colour('--soft'); pen.fillText(warm ? `${signed(v)}°` : v < 0 ? 'less likely' : v ? 'more likely' : 'no change', x(v), tall - 12);
    }
    this.#lines.forEach(({ what, moved, were }, k) => {
      const y = k * high + (narrow ? 30 : high / 2), order = [...were].filter((v) => !Number.isNaN(v)).sort((a, b) => a - b), stacked = new Map<number, number>();
      pen.fillStyle = colour('--fg'); pen.font = `500 14px ${sans}`; pen.textAlign = 'left'; pen.fillText(toldOf(this.#topic, what, this.#name).name, 0, narrow ? k * high + 11 : y);
      moved.forEach((v, i) => {
        const at = x(v), pile = Math.round(at / 3), n = (stacked.get(pile) ?? 0) + 1, were_ = were[i]!, share = NO_ORDER.includes(what) || Number.isNaN(were_) || !order.length ? null : order.findIndex((o) => o >= were_) / Math.max(1, order.length - 1);
        stacked.set(pile, n);
        pen.fillStyle = share === null ? colour('--mute') : `color-mix(in oklab, ${colour('--high')} ${Math.round(share * 100)}%, ${colour('--low')})`;
        pen.globalAlpha = 0.85; pen.beginPath(); pen.arc(at, y + (n % 2 ? 1 : -1) * Math.min(narrow ? 10 : 13, (n >> 1) * 1.6), 2.1, 0, 7); pen.fill(); pen.globalAlpha = 1;
      });
      const own = this.#own?.get(what);
      if (own !== undefined) { pen.strokeStyle = colour('--fg'); pen.lineWidth = 2; pen.fillStyle = colour('--solid'); pen.beginPath(); pen.arc(x(own), y, 5.5, 0, 7); pen.fill(); pen.stroke(); pen.lineWidth = 1; }
    });
  }
}
