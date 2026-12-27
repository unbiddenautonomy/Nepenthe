/** What stands behind the room: the Card, the Board, the Trace and the Ledger, one at a time. Each is loaded when it is first opened. */
import type { Models } from '../core/explain.ts';
import type { Files } from '../core/files.ts';
import type { League, Place, Today } from '../core/pack.ts';
import type { Trees } from '../core/trees.ts';
import type { Opens } from './explorer.ts';
import { byId, html, say } from './make.ts';

export interface Behind {
  files: Files; today: Today; grades: League; places: readonly Place[]; still: () => boolean;
  /** What the room is looking at: a city, a day ahead, an hour and a judge. */
  scene: () => Opens; see: (city: number) => void; models: () => Promise<{ models: Models; trees: Trees }>;
}
/** Fills a panel. What it returns is called when the room has moved to something else. */
export type Fill = (into: HTMLElement, o: Behind) => Promise<() => void>;

const PANELS: readonly (readonly [id: string, title: string, load: () => Promise<{ fill: Fill }>])[] = [
  ['card', 'The Card', () => import('./card.ts')], ['board', 'The Board', () => import('./board.ts')], ['trace', 'The Trace', () => import('./trace.ts')], ['ledger', 'The Ledger', () => import('./ledger.ts')],
];

/** A list of names and what belongs to them. */
export const facts = (...list: readonly (readonly [string, string | Node])[]): HTMLElement => html('dl', { class: 'facts' }, ...list.map(([name, what]) => html('div', {}, html('dt', {}, name), html('dd', {}, what))));

export class Panels {
  #open: string | null = null; #paint: (() => void) | null = null;

  constructor(o: Behind) {
    const at = byId('panel'), title = byId('panel-title'), body = byId('panel-body');
    const buttons = PANELS.map(([id, name, load]) => {
      const button = html('button', { type: 'button', class: 'btn', id: `${id}-open`, 'aria-expanded': 'false', 'aria-controls': 'panel' }, name);
      button.addEventListener('click', async () => {
        this.#open = this.#open === id ? null : id; this.#paint = null;
        for (const b of buttons) b.setAttribute('aria-expanded', String(b === button && this.#open !== null));
        at.hidden = this.#open === null;
        if (at.hidden) return;
        say(title, name); body.replaceChildren();
        title.focus({ preventScroll: true });
        const inside = html('div', { class: 'inside' });
        try { const { fill } = await load(), paint = await fill(inside, o); if (this.#open === id) this.#paint = paint; } catch (error) { console.warn(error); inside.replaceChildren(html('p', {}, 'This could not be loaded. Close it and open it again to try once more.')); }
        // Another one may have been opened in the meantime.
        if (this.#open !== id) return;
        body.replaceChildren(inside); this.#paint?.();
        title.scrollIntoView({ behavior: o.still() ? 'auto' : 'smooth', block: 'start' });
      });
      return button;
    });
    byId('panels').replaceChildren(...buttons);
  }

  /** The room has moved. */
  moved(): void { this.#paint?.(); }
}
