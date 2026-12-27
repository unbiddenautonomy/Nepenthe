/** What stands behind the room: the Card, the Board, the Trace and the Ledger, one at a time. They are loaded when the first is opened. */
import type { Opened } from '../core/explain.ts';
import type { Files } from '../core/files.ts';
import type { League, Place, Today } from '../core/pack.ts';
import type { Opens } from './explorer.ts';
import { byId, html, say } from './make.ts';

export interface Behind {
  files: Files; today: Today; grades: League; places: readonly Place[]; still: () => boolean;
  /** What the room is looking at: a city, a day ahead, an hour and a judge. */
  scene: () => Opens; see: (city: number) => void; models: () => Promise<Opened>;
}
/** Fills a panel. What it returns is called when the room has moved to something else. */
export type Fill = (into: HTMLElement, o: Behind) => Promise<() => void>;

const PANELS = [['card', 'The Card'], ['board', 'The Board'], ['trace', 'The Trace'], ['ledger', 'The Ledger']] as const;

/** A list of names and what belongs to them. */
export const facts = (...list: readonly (readonly [string, string | Node])[]): HTMLElement => html('dl', { class: 'facts' }, ...list.map(([name, what]) => html('div', {}, html('dt', {}, name), html('dd', {}, what))));

export class Panels {
  #open: string | null = null; #paint: (() => void) | null = null;

  constructor(o: Behind) {
    const at = byId('panel'), title = byId('panel-title'), body = byId('panel-body');
    const buttons = PANELS.map(([id, name]) => {
      const button = html('button', { type: 'button', class: 'btn', id: `${id}-open`, 'aria-expanded': 'false', 'aria-controls': 'panel' }, name);
      button.addEventListener('click', async () => {
        this.#open = this.#open === id ? null : id; this.#paint = null;
        for (const b of buttons) b.setAttribute('aria-expanded', String(b === button && this.#open !== null));
        at.hidden = this.#open === null;
        if (at.hidden) return;
        say(title, name); body.replaceChildren();
        title.focus({ preventScroll: true });
        const inside = html('div', { class: 'inside' });
        try { const paint = await (await import('./behind.ts'))[id](inside, o); if (this.#open === id) this.#paint = paint; } catch (error) { console.warn(error); inside.replaceChildren(html('p', {}, 'This could not be loaded. Close it and open it again to try once more.')); }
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
