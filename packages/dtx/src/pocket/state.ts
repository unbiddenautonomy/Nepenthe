/** What a phone is showing. It reads the same market, account and settings as the laptop, and only the frame around them is its own. */
import { batch, createContext, createMemo, createSignal, onCleanup, onMount, useContext, type Accessor } from 'solid-js';
import type { Shell, PaneUse } from '../shell/state.ts';
import type { Speed } from '../desk/saved.ts';
import { SCANS } from '../desk/screen.ts';
import { alone } from '../ui/host.ts';

/** The pages that the Chart tab turns through when it is pressed again, because the pages’ own names are out of a thumb’s reach. */
export const ROUND: readonly Page[] = ['Chart', 'Depth', 'Ladder'];
export const TABS = ['Markets', 'Chart', 'Positions', 'Play'] as const, PAGES = ['Chart', 'Depth', 'Ladder', 'Options', 'News', 'About'] as const, BOOKS = ['Held', 'Orders', 'Trades'] as const;
export type Tab = (typeof TABS)[number];
export type Page = (typeof PAGES)[number];
export type SheetName = 'ticket' | 'day' | 'account' | 'lists' | 'lens' | 'studies' | 'compare' | 'note' | 'score' | 'holding' | 'cues' | 'crowd' | 'alerts' | 'scan';
/** A phone runs a market no faster than this, and offers these paces. */
export const PACES = [1, 5, 20, 60] as const satisfies readonly Speed[];
const FASTEST = PACES.at(-1)!;

export function createPocket(desk: Shell) {
  /** A choice that is there again on the next visit. */
  const kept = <T extends string>(id: string, of: readonly T[], first: T) => [createMemo(() => of.find((x) => x === desk.holds(id).choice) ?? first), (to: T) => desk.hold(id, { choice: to })] as const;
  const [tab, setTab] = kept('pocket-tab', TABS, 'Chart'), [page, setPage] = kept('pocket-page', PAGES, 'Chart'), [book, setBook] = kept('pocket-book', BOOKS, 'Held'), [sheet, setSheet] = createSignal<SheetName>(), [holding, setHolding] = createSignal('');
  const name = createMemo(() => desk.nameIn(undefined));
  const round = () => { const i = ROUND.indexOf(page()); setPage(ROUND[(i + 1) % ROUND.length]!); };
  const to = (where: Tab, on?: Page) => batch(() => { setTab(where); if (on) setPage(on); setSheet(undefined); });

  const crowd = (choice: string) => batch(() => { desk.hold('pocket-crowd', { choice }); setSheet('crowd'); });

  // Panes ask the desk to open things. On a phone that turns to the screen with that job.
  const places: Record<string, () => void> = { WL: () => to('Markets'), IDX: () => { desk.hold('pocket-markets', { choice: 'Indices' }); to('Markets'); }, BRD: () => crowd('Signs'), HEAT: () => crowd('Map'), SECT: () => crowd('Sectors'), FLOW: () => crowd('Flows'), SCAN: () => { desk.hold('pocket-markets', { choice: `!${SCANS[0]!.name}` }); to('Markets'); }, ALERT: () => setSheet('alerts'), MOV: () => { desk.hold('pocket-markets', { choice: 'Moving' }); to('Markets'); }, GP: () => to('Chart', 'Chart'), Q: () => to('Chart', 'Depth'), TAPE: () => to('Chart', 'Depth'), LAD: () => to('Chart', 'Ladder'), DES: () => to('Chart', 'About'), POS: () => { setBook('Held'); to('Positions'); }, ORD: () => { setBook('Orders'); to('Positions'); }, TRD: () => { setBook('Trades'); to('Positions'); }, FUNDS: () => setSheet('account'), CHG: () => setSheet('note'), SCORE: () => setSheet('score'), GLOB: () => setSheet('cues'), SCENE: () => to('Play'), XRAY: () => to('Play'), TICKET: () => setSheet('ticket') };
  const shell: Shell = {
    ...desk,
    open: (kind, more = {}) => { batch(() => { if (more.name) desk.pick(more.name); if (more.interval) desk.setIntervalOf('pocket-chart', more.interval); places[kind]?.(); }); return ''; },
    write: (order) => batch(() => { desk.fill(order); setSheet('ticket'); }),
    // A finger is too wide to send an order by one tap on a price.
    strike: async (order) => { shell.write(order); },
    run: (speed) => desk.run(speed > FASTEST ? FASTEST : speed),
  };
  // Neither the director nor a speed that was held on a wider screen may go beyond it.
  desk.setMost(FASTEST);
  onCleanup(() => desk.setMost(undefined));

  /** A pane of the desk, given a place on a phone screen. */
  const use = (id: string, kind: string, shown: Accessor<boolean>): PaneUse => ({ id, kind, shown, name, interval: createMemo(() => desk.intervalOf(id)), choice: createMemo(() => desk.holds(id).choice), sort: createMemo(() => desk.holds(id).sort), pick: desk.pick, setInterval: (i) => desk.setIntervalOf(id, i), choose: (choice) => desk.hold(id, { choice }), order: (sort) => desk.hold(id, { sort: sort ?? '' }), tell: () => {} });

  // The way back closes what is open and then leads to Markets, so that one press too many does not end the day.
  if (alone) onMount(() => {
    const off = new AbortController(), { signal } = off;
    let armed = false;
    addEventListener('click', () => { if (!armed && (sheet() || tab() !== 'Markets')) { history.pushState({ dtx: true }, ''); armed = true; } }, { signal });
    addEventListener('popstate', () => { if (!armed) return; armed = false; if (sheet()) setSheet(undefined); else if (tab() !== 'Markets') to('Markets'); }, { signal });
    onCleanup(() => off.abort());
  });
  return { shell, tab, page, setPage, round, book, setBook, sheet, setSheet, name, to, use, holding, /** Opens one position by its name and product. */ hold: (key: string) => batch(() => { setHolding(key); setSheet('holding'); }) };
}
export type Pocket = ReturnType<typeof createPocket>;
export const PocketContext = createContext<Pocket>();
export const usePocket = (): Pocket => useContext(PocketContext)!;
