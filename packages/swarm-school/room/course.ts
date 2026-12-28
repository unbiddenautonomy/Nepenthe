/** The course: how high its hurdles are and how low its bars, how high the champion climbs and how low it ducks, and a picture of what stands in the swarm's way. */
import type { Frame } from '../core/body.ts';
import { HURDLES, type Level, type Thing } from '../core/hurdles.ts';
import type { View } from '../gpu/field.ts';
import { html } from './make.ts';

const { lesson: { walks }, ladder } = HURDLES, percent = (share: number) => `${Math.round(100 * share)}%`;
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/** What stands on a floor, and how high a hurdle and the underside of a bar are, in the world's units. */
export interface Course { things: readonly Thing[]; up: number; under: number }
export const courseOf = ({ y }: Pick<Frame, 'y'>, things: readonly Thing[], level?: Level | null): Course | null => { const tall = Math.max(...y); return level ? { things, up: level.up * tall, under: level.under * tall } : null; };

export class CoursePanel {
  #stands: HTMLElement[]; #marks: HTMLElement[]; #key = '';
  constructor() {
    this.#stands = ['Hurdles are as high as', 'Bars hang as low as'].map((name) => { const value = html('b', {}, '–'); $('stands').append(html('div', {}, html('dt', {}, name), html('dd', {}, value))); return value; });
    this.#marks = ['climbs', 'ducks'].map((name) => { const mark = html('i', { class: name }); mark.hidden = true; $('heights').append(mark); return mark; });
  }
  begin(sees: boolean): void { $('course').hidden = $('heights').hidden = !sees; this.#key = ''; this.#marks.forEach((m) => { m.hidden = true; }); }
  write(level: Level | null | undefined): void {
    const rows = level ? [percent(level.up), percent(level.under)] : ['–', '–'], key = rows.join(); if (key === this.#key) return;
    this.#key = key; this.#stands.forEach((cell, i) => { cell.textContent = level ? `${rows[i]} of its height` : rows[i]!; });
    $('course-says').textContent = level ? `The next things come in an order that nobody knows. Every ${ladder.every} generations the champion tries two courses that nobody has practised. If it gets past three out of four things of a kind, that kind grows harder. If it gets past fewer than ${percent(ladder.few)}, it grows easier.` : `Until generation ${walks} it learns to walk, with nothing in its way. Then the course begins.`;
  }
  /** The two numbers as marks on the field, like the ones on a door frame. `one` is how many pixels a body's height is, and `floor` how high over the field's foot its floor lies. */
  mark(past: { climbs: number; ducks: number } | undefined, one: number, floor: number): void {
    [past?.climbs, past?.ducks].forEach((share, i) => { const m = this.#marks[i]!, text = share === undefined ? '' : `${i ? 'ducks to' : 'climbs'} ${percent(share)}`; m.hidden = share === undefined; if (m.textContent !== text) m.textContent = text; m.style.bottom = `${(floor + (share ?? 0) * one).toFixed(1)}px`; });
  }
}

/** Puts the hurdles and the bars under the swarm's own picture, whichever engine draws that. `shape` is how much wider than high the strip is. */
export function lineUp(into: HTMLElement, course: Course | null, { x, y, wide }: View, shape: number): void {
  const across = (at: number) => 100 * ((at - x) / wide + 0.5), up = (at: number) => 100 * (((at - y) * shape) / wide + 0.5), at = (n: number) => `${n.toFixed(2)}%`;
  into.replaceChildren(...(course?.things ?? []).filter(({ front, back }) => across(back) > 0 && across(front) < 100).map(({ kind, front, back }) => {
    const one = html('i', { class: kind }), foot = up(0); Object.assign(one.style, { left: at(across(front)), width: at(across(back) - across(front)) }, kind === 'bar' ? { top: '0', bottom: at(up(course!.under)) } : { bottom: at(foot), height: at(up(course!.up) - foot) }); return one;
  }));
}
