/** Which names a pane lists, and the menu that picks a list or makes one. The laptop's watchlist and the phone's Markets share it. */
import { createMemo, createSignal, For, onCleanup, Show, untrack, type Accessor, type JSX } from 'solid-js';
import type { Quote } from '../contract/feed.ts';
import { inOrder, keepList, listAt, listName, namesOn, READY, sectorsOf, type ListAt } from '../desk/lists.ts';
import { keepScan, scanAt, scanOn, SCANS } from '../desk/screen.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Name } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named, withMark } from '../ui/mark.ts';
import { held } from './blotter.tsx';
import { createScan } from './screener.tsx';

/** Rows find their new places this often in milliseconds, and not at every trade, so that one holds still under a finger. */
const SETTLES = 5000;
export const listTitle = (at: ListAt): string => (at.of === 'sector' ? withMark(at.name) : at.of === 'scan' ? scanAt(at.name).name : at.name);

/** The list that a pane is on. One that follows a scan goes back to the first when the scan is gone. */
export const listOn = (at: Shell, kept: string | undefined): ListAt => { const now = listAt(kept); return now.of === 'scan' && !scanOn(scanAt(now.name), at.arranged().scans) ? listAt(undefined) : now; };

export function createList(use: PaneUse) {
  const at = useShell(), { instruments } = at.about, on = createMemo(() => listOn(at, use.choice()), undefined, { equals: (a, b) => a.of === b.of && a.name === b.name }), quotes = new Map(instruments.map((i) => [i.id, at.quoteOf(i.id)]));
  const quote = (id: string): Quote | undefined => quotes.get(id)!(), last = (id: string) => quote(id)?.last ?? at.instrument(id).previousClose, move = (id: string) => (last(id) / at.instrument(id).previousClose - 1) * 100;
  const mine = createMemo(() => new Set(held(at).map((x) => x.instrument)), undefined, { equals: (a, b) => a.size === b.size && [...a].every((x) => b.has(x)) });
  // A list may be whatever fits a scan, and then it follows the scan.
  const scan = createMemo(() => { const now = on(); return now.of === 'scan' ? scanOn(scanAt(now.name), at.arranged().scans) : undefined; }), fitting = createScan(scan, use.shown);
  const [turn, setTurn] = createSignal(0), beat = setInterval(() => { if (use.shown()) setTurn((n) => n + 1); }, SETTLES);
  onCleanup(() => clearInterval(beat));
  /** Where the last price stands between the day's low and high. */
  const place = (id: string) => { const q = quote(id); return q && q.high > q.low ? (q.last - q.low) / (q.high - q.low) : undefined; };
  const value = (id: string, column: string) => ({ name: id, last: last(id), change: move(id), volume: quote(id)?.volume, range: place(id) })[column];
  const ids = createMemo((): string[] => {
    turn();
    const now = on(), sort = use.sort(), all = { instruments, held: mine(), mine: at.arranged().lists, move, ...(now.of === 'scan' ? { fits: fitting.ids() } : {}) };
    // A price that changes is not a reason to look again, or the rows would never hold still.
    return untrack(() => inOrder(namesOn(now, all), sort, value));
  }, [], { equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]) });
  return { on, ids, scan, fitting, quote, quotes, last, move, place, held: mine };
}

/** Every list there is, the names on the visitor's own, and a line to make another. */
export function ListMenu(p: { at: PaneUse; name: Accessor<string>; done: () => void }): JSX.Element {
  const at = useShell(), on = createMemo(() => listOn(at, p.at.choice())), [typed, setTyped] = createSignal(''), mine = () => at.arranged().lists, is = (l: ListAt) => on().of === l.of && on().name === l.name;
  const pick = (l: ListAt) => { p.at.choose(keepList(l)); p.done(); }, row = (l: ListAt, many?: number) => <button class="pick" role="menuitemradio" aria-checked={is(l)} onClick={() => pick(l)}>{listTitle(l)}<Show when={many !== undefined}><small>{many}</small></Show></button>;
  const make = (e: Event) => {
    e.preventDefault();
    const name = listName(typed());
    if (!name) return;
    if (!mine().some((l) => l.name === name)) at.alter(`made the list ${name}`, { lists: [...mine(), { name, ids: [p.name()] }] });
    pick({ of: 'mine', name });
  };
  const forget = (name: string) => { if (is({ of: 'mine', name })) p.at.choose(READY[0]); at.alter(`forgot the list ${name}`, { lists: mine().filter((l) => l.name !== name) }); at.say(`Forgot ${name}. Undo brings it back`); };
  return (
    <div class="listmenu">
      <For each={READY}>{(name) => row({ of: 'ready', name })}</For>
      <hr />
      <For each={mine()}>{(l) => { const has = () => l.ids.includes(p.name()); return (
        <div class="own">{row({ of: 'mine', name: l.name }, l.ids.length)}<button class="tool" aria-pressed={has()} aria-label={has() ? `Take ${named(p.name())} off ${l.name}` : `Put ${named(p.name())} on ${l.name}`} title={has() ? `Take ${named(p.name())} off` : `Put ${named(p.name())} on it`} onClick={() => at.list(l.name, p.name())}><Icon of={has() ? 'minus' : 'plus'} /></button><button class="tool" aria-label={`Forget ${l.name}`} title="Forget this list" onClick={() => forget(l.name)}><Icon of="close" /></button></div>
      ); }}</For>
      <form onSubmit={make}><input aria-label="A name for a new list" placeholder="A list of your own" maxlength="40" value={typed()} onInput={(e) => setTyped(e.currentTarget.value)} /><button class="tool words" disabled={!listName(typed())}>Make it</button></form>
      <p class="quiet">It begins with <Name of={p.name()} />.</p>
      <hr />
      <h4>Scans</h4>
      <For each={SCANS}>{(s) => row({ of: 'scan', name: keepScan({ of: 'ready', name: s.name }) })}</For><For each={at.arranged().scans}>{(s) => row({ of: 'scan', name: keepScan({ of: 'mine', name: s.name }) })}</For>
      <hr />
      <For each={sectorsOf(at.about.instruments)}>{(s) => row({ of: 'sector', name: s.name }, s.many)}</For>
    </div>
  );
}
