/** How it works: four steps in short, and behind them the Card, the Board, the Trace and the Ledger. Each reads its files when it is opened. */
import type { Opened } from '../core/explain.ts';
import type { Files } from '../core/files.ts';
import type { League, Place, Today } from '../core/pack.ts';
import { fill as board } from './board.ts';
import { fill as card } from './card.ts';
import { fill as ledger } from './ledger.ts';
import { byId, html, tabs } from './make.ts';
import type { fields, Look, Scene } from './scene.ts';
import { fill as trace } from './trace.ts';

export interface Behind {
  files: Files; today: Today; grades: League; places: readonly Place[]; still: () => boolean; fields: ReturnType<typeof fields>; scene: Scene;
  /** What the room is looking at, and whether that forecast may be on screen. */
  look: () => Look & { may: boolean }; see: (city: number) => void; models: () => Promise<Opened>;
}
/** Fills a panel. What it returns is called when the room has moved to something else. */
export type Fill = (into: HTMLElement, o: Behind) => Promise<() => void>;

const FILLS = { card, board, trace, ledger };
type Panel = keyof typeof FILLS;
export class Panels {
  readonly #paint = new Map<Panel, () => void>(); #open: Panel | 'short' = 'short'; readonly go: (panel: Panel | 'short') => void;

  constructor(o: Behind) {
    this.go = tabs<Panel | 'short'>(byId('panels'), [['short', 'In short'], ['card', 'Model card'], ['board', 'All results'], ['trace', 'One forecast, tree by tree'], ['ledger', 'Running log']], 'short', (id) => { this.#open = id; if (id !== 'short') void this.#fill(id, o); });
  }

  async #fill(id: Panel, o: Behind): Promise<void> {
    const at = byId(id);
    if (this.#paint.has(id)) { this.moved(); return; }
    const inside = html('div', { class: 'inside' });
    try { this.#paint.set(id, await FILLS[id](inside, o)); at.replaceChildren(inside); this.moved(); } catch (error) { console.warn(error); at.replaceChildren(html('p', {}, 'This could not be loaded. Open another part and come back to try once more.')); }
  }

  /** The room has moved. */
  moved(): void { if (this.#open !== 'short') this.#paint.get(this.#open)?.(); }
}
