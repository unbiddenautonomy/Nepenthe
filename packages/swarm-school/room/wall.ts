/**
 * The wall behind the field, and the tape along its foot. A lamp stands at every five body lengths, which is as far as
 * a creature that walks gets in a test, and it lights up when the creature that is drawn in full gets there. The tape has a mark for every
 * body length. Both move with the camera, and neither is drawn again: they slide.
 */
import { SPEC } from '../core/spec.ts';
import { html } from './make.ts';

const { walk: BAY } = SPEC;
export class Wall {
  #wall: HTMLElement; #tape: HTMLElement; #bays: { bay: HTMLElement; words: HTMLElement; number: number }[] = []; #one = 0; #reached = 0;
  constructor(wall: HTMLElement, tape: HTMLElement) { this.#wall = wall; this.#tape = tape; }

  /** `zero` is where the start is, in pixels from the field's left edge, `one` is a body length and `wide` is the field. */
  place(zero: number, one: number, wide: number): void {
    const bay = BAY * one, most = Math.ceil(wide / bay) + 1;
    if (this.#one !== one || this.#bays.length !== most) {
      this.#one = one; this.#wall.style.setProperty('--bay', `${bay}px`); this.#tape.style.setProperty('--one', `${one}px`);
      if (this.#bays.length !== most) { this.#bays = Array.from({ length: most }, () => { const words = html('b'); return { bay: html('div', { class: 'bay' }, html('i'), words), words, number: NaN }; }); this.#wall.replaceChildren(...this.#bays.map((b) => b.bay)); }
    }
    // Each bay ends at its lamp.
    const first = Math.floor(-zero / bay) + 1;
    this.#bays.forEach((b, i) => {
      const number = first + i; b.bay.style.transform = `translateX(${(zero + (number - 1) * bay).toFixed(1)}px)`;
      // Words that would be cut by the field's right edge wait until their lamp is in sight.
      b.bay.classList.toggle('far', zero + number * bay > wide);
      if (b.number !== number) { b.number = number; b.words.textContent = number === 1 ? `${BAY} body lengths` : number ? String(number * BAY).replace('-', '−') : 'Start'; this.#light(b); }
    });
    this.#tape.style.transform = `translateX(${((zero % one) - one).toFixed(1)}px)`;
  }
  /** How far the creature that is drawn in full has got, in body lengths. */
  reached(lengths: number): void { if (lengths === this.#reached) return; this.#reached = lengths; for (const b of this.#bays) this.#light(b); }
  #light({ bay, number }: { bay: HTMLElement; number: number }): void { bay.classList.toggle('on', number > 0 && this.#reached >= number * BAY); }
}
