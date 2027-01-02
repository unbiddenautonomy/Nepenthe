/** Opens a function wherever it was asked for: on the command line, in Help, or later by the assistant. Those about a chart turn to the chart first. */
import type { Interval } from '../contract/feed.ts';
import { chartAt, type Menu } from '../panes/chart-use.ts';
import type { Shell } from './state.ts';

interface More { name?: string; interval?: Interval; apart?: boolean }
const MENUS: Record<string, Menu> = { IND: 'studies', CMP: 'compare', LENS: 'lens', VITAL: 'signs' };

export function openFunction(at: Shell, code: string, more: More = {}): void {
  const menu = MENUS[code];
  if (code === 'B') at.write(at.begun({ instrument: more.name ?? at.nameIn(at.here()), side: 'buy', type: 'market' }));
  else if (code === 'SIZE') at.write({ instrument: more.name ?? at.nameIn(at.here()), side: 'buy', type: 'market', risk: at.arranged().rules.risk });
  else if (code === 'TOUR') at.tour(0);
  else if (code === 'DATA') at.flip();
  else if (code === 'CMP' && more.name) { const id = at.open('GP'), name = more.name, had = at.holds(id).versus ?? []; if (!had.includes(name)) at.hold(id, { versus: [...had, name].slice(-4) }); }
  else if (code === 'DRAW') at.hold(at.open('GP', more), { tools: true });
  else if (menu) chartAt(at.open('GP', more)).setMenu(menu);
  else at.open(code, more);
}
export function openStudy(at: Shell, key: string, inputs?: readonly number[]): void { const id = at.open('GP'); at.restudy(id, `put ${key} on a chart`, [...at.studiesOn(id), { of: key, ...(inputs ? { with: inputs } : {}) }]); }
export function openLens(at: Shell, name: string): void { at.hold(at.open('GP'), { lens: name }); }
