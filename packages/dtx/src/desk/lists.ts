import type { Instrument } from '../contract/feed.ts';

/** Lists of names: the ones that come with the desk, one for each sector, and the visitor's own. */
export interface MyList { name: string; ids: string[] }
export const READY = ['All fifty', 'Moving', 'Held', 'Indices'] as const;
export type Ready = (typeof READY)[number];
/** Which list a pane is on. It is kept as one word: the visitor's own begin with a plus, a sector with a hash, and a scan with an exclamation mark before the word it is kept by. */
export type ListAt = { of: 'ready'; name: Ready } | { of: 'mine'; name: string } | { of: 'sector'; name: string } | { of: 'scan'; name: string };
export const listAt = (kept: string | undefined): ListAt => (kept?.startsWith('+') ? { of: 'mine', name: kept.slice(1) } : kept?.startsWith('#') ? { of: 'sector', name: kept.slice(1) } : kept?.startsWith('!') ? { of: 'scan', name: kept.slice(1) } : { of: 'ready', name: READY.find((r) => r === kept) ?? READY[0] });
export const keepList = (at: ListAt): string => ({ ready: '', mine: '+', sector: '#', scan: '!' })[at.of] + at.name;
/** What a visitor may call a list, tidied, or nothing when no letter is left. */
export function listName(typed: string): string | undefined { const name = typed.replaceAll(/[^\p{L}\p{M}\p{N}_ ,&'’().-]/gu, '').replaceAll(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 40).trim(); return name || undefined; }

/** How many names the list of movers holds. */
export const MOVING = 12;
export interface Among { instruments: readonly Instrument[]; held: ReadonlySet<string>; mine: readonly MyList[]; /** The day's change of a name, in percent. */ move(id: string): number; /** The names that fit the scan it is on. */ fits?: readonly string[] }
export function namesOn(at: ListAt, { instruments, held, mine, move, fits = [] }: Among): string[] {
  const shares = instruments.filter((i) => i.kind === 'share').sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)), known = new Set(instruments.map((i) => i.id)), ids = (all: readonly Instrument[]) => all.map((i) => i.id);
  if (at.of === 'mine') return (mine.find((l) => l.name === at.name)?.ids ?? []).filter((id) => known.has(id));
  if (at.of === 'scan') return [...fits];
  if (at.of === 'sector') return ids(shares.filter((i) => i.industry === at.name));
  switch (at.name) {
    case 'All fifty': return ids(shares);
    case 'Indices': return ids(instruments.filter((i) => i.kind === 'index'));
    case 'Held': return ids(shares.filter((i) => held.has(i.id)));
    case 'Moving': return ids(shares).sort((a, b) => Math.abs(move(b)) - Math.abs(move(a))).slice(0, MOVING);
  }
}
/** Sectors with their number of companies, the largest first. */
export function sectorsOf(instruments: readonly Instrument[]): { name: string; many: number }[] {
  const many = new Map<string, number>();
  for (const i of instruments) if (i.kind === 'share') many.set(i.industry, (many.get(i.industry) ?? 0) + 1);
  return [...many].map(([name, n]) => ({ name, many: n })).sort((a, b) => b.many - a.many || a.name.localeCompare(b.name));
}

/** Puts names in the order of a column. A name without a number goes last either way. */
export function inOrder(ids: readonly string[], sort: string | undefined, value: (id: string, column: string) => number | string | undefined): string[] {
  if (!sort) return [...ids];
  const down = sort.startsWith('-'), column = sort.replace('-', '');
  return [...ids].sort((a, b) => { const x = value(a, column), y = value(b, column); if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined); return (typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number)) * (down ? -1 : 1); });
}
/** A header that is pressed again turns its order round, and a third time lets it go. Words begin at A, and numbers at the largest. */
export const pressedHead = (sort: string | undefined, column: string): string | undefined => { const first = column === 'name' ? column : `-${column}`, second = column === 'name' ? `-${column}` : column; return sort === first ? second : sort === second ? undefined : first; };
