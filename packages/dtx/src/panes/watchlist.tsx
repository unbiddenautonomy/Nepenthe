import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Level } from '../contract/feed.ts';
import { pressedHead } from '../desk/lists.ts';
import type { Rows } from '../desk/table.ts';
import { KeyFor } from '../shell/keys.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { brief, Change, Live, Name, Price } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named, withMark } from '../ui/mark.ts';
import { Panel } from '../ui/menu.tsx';
import { Spark } from '../ui/spark.tsx';
import { FIVE } from './book.ts';
import { createList, ListMenu, listOn, listTitle } from './lists.tsx';
import { Depth } from './quote.tsx';
import { nobody } from './screener.tsx';

export function ListChoice(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(false);
  let from!: HTMLButtonElement;
  return <><button ref={from} class="tool words which" aria-haspopup="menu" aria-expanded={open()} onClick={() => setOpen(!open())}>{listTitle(listOn(at, p.at.choice()))}<Icon of="down" /></button><Show when={open()}><Panel from={from} label="Lists" menu close={() => setOpen(false)}><ListMenu at={p.at} name={p.at.name} done={() => setOpen(false)} /></Panel></Show></>;
}

/** What a row says, and the width from which a pane has room for it. A name, its price and its change are always there. */
const COLUMNS = [
  { key: 'name', name: 'Name', from: 0, size: 'minmax(84px,1fr)' }, { key: 'spark', name: 'Day', from: 296, size: 'minmax(34px,64px)', still: true }, { key: 'last', name: 'Last', from: 0, size: '70px' }, { key: 'change', name: 'Change', from: 0, size: '62px' },
  { key: 'volume', name: 'Volume', from: 420, size: '60px' }, { key: 'range', name: 'Low to high', from: 500, size: '76px' }, { key: 'bid', name: 'Bid', from: 640, size: '70px', still: true }, { key: 'ask', name: 'Ask', from: 640, size: '70px', still: true },
] as const satisfies readonly { key: string; name: string; from: number; size: string; still?: boolean }[];
type Column = (typeof COLUMNS)[number]['key'];

export function Watchlist(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), list = createList(p.at), [width, setWidth] = createSignal(0), [opened, setOpened] = createSignal<ReadonlySet<string>>(new Set()), cols = createMemo(() => COLUMNS.filter((c) => width() >= c.from), undefined, { equals: (a, b) => a.length === b.length }), sizes = () => cols().map((c) => c.size).join(' '), has = (c: Column) => cols().some((x) => x.key === c);
  let table!: HTMLDivElement, scroll!: HTMLDivElement;
  onMount(() => { const see = () => { if (table.clientWidth) setWidth(table.clientWidth); }, watch = new ResizeObserver(see); watch.observe(table); see(); onCleanup(() => watch.disconnect()); });
  const unfold = (id: string, way?: boolean) => setOpened((was) => { const now = new Set(was); if (way ?? !was.has(id)) now.add(id); else now.delete(id); return now; });
  const keyed = (e: KeyboardEvent) => {
    const all = list.ids(), now = p.at.name();
    if (e.shiftKey || e.ctrlKey || e.metaKey || !all.length) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); if (at.instrument(now).kind === 'share') unfold(now, e.key === 'ArrowRight'); return; }
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -99, End: 99 }[e.key];
    if (!step) return;
    e.preventDefault();
    p.at.pick(all[Math.max(0, Math.min(all.length - 1, all.indexOf(now) + step))]!);
  };
  createEffect(on(p.at.name, (id) => scroll.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })));
  p.at.tell((): Rows => ({
    title: 'Watchlist', heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Change %', as: 'percent' }, { name: 'Bid', as: 'price' }, { name: 'Ask', as: 'price' }, { name: 'Open', as: 'price' }, { name: 'High', as: 'price' }, { name: 'Low', as: 'price' }, { name: 'Volume', as: 'count' }],
    rows: list.ids().map((id) => { const q = list.quote(id); return q ? [id, q.last, list.move(id), q.bid, q.ask, q.open, q.high, q.low, q.volume] : [id, '', '', '', '', '', '', '', '']; }),
  }));
  const head = (c: (typeof COLUMNS)[number]) => {
    const sorted = () => (p.at.sort()?.replace('-', '') === c.key ? (p.at.sort()!.startsWith('-') ? 'descending' : 'ascending') : 'none');
    return <span role="columnheader" aria-sort={sorted()}><Show when={!('still' in c)} fallback={c.name}><button tabindex="-1" title={`Put the rows in order of ${c.name.toLowerCase()}`} onClick={() => p.at.order(pressedHead(p.at.sort(), c.key))}>{c.name}<Show when={sorted() !== 'none'}><i class={sorted()} aria-hidden="true" /></Show></button></Show></span>;
  };
  return (
    <div class="table" role="grid" aria-label={`${listTitle(list.on())}, a list of names`} aria-rowcount={list.ids().length} ref={table} style={{ '--columns': sizes() }}>
      <div class="heads" role="row"><For each={cols()}>{head}</For></div>
      <div class="scroll" ref={scroll} tabindex="0" onKeyDown={keyed} aria-activedescendant={`${p.at.id}-${p.at.name()}`}>
        <For each={list.ids()} fallback={<p class="empty"><Show when={list.on().of === 'scan'}>{nobody(list.scan(), list.fitting.unread(), list.fitting.coming())}</Show><Show when={list.on().of === 'mine'} fallback={<Show when={list.on().of !== 'scan'}>You hold nothing yet. Pick a name and press <KeyFor of="buy" /> to buy it.</Show>}>No names on this list. Pick one, and put it on from the list’s menu.</Show></p>}>{(id) => <>
          <Line id={id} pane={p.at} list={list} has={has} open={opened().has(id)} unfold={() => unfold(id)} />
          <Show when={opened().has(id)}><InRow id={id} shown={p.at.shown} /></Show>
        </>}</For>
      </div>
      <p class="hint"><KeyFor of="buy" /> buys, <KeyFor of="sell" /> sells, <kbd>→</kbd> shows a name’s depth</p>
    </div>
  );
}

function Line(p: { id: string; pane: PaneUse; list: ReturnType<typeof createList>; has: (c: Column) => boolean; open: boolean; unfold: () => void }): JSX.Element {
  const at = useShell(), i = at.instrument(p.id), share = i.kind === 'share', last = () => p.list.last(p.id), q = () => p.list.quote(p.id), px = (n: number | undefined) => <Show when={n}>{(v) => <Price of={v() / 100} />}</Show>;
  const act = (f: () => void) => (e: MouseEvent) => { e.stopPropagation(); f(); };
  return (
    <div class="row" role="row" id={`${p.pane.id}-${p.id}`} data-row={p.id} aria-selected={p.pane.name() === p.id} aria-expanded={share ? p.open : undefined} onClick={() => p.pane.pick(p.id)} onDblClick={() => at.open('GP', { name: p.id })}>
      <span role="gridcell" title={withMark(i.name)}><Name of={p.id} /><Show when={p.list.held().has(p.id)}><i class="dot held" title="You hold this" /></Show></span>
      <Show when={p.has('spark')}><span role="gridcell"><Spark of={at.sparkOf(p.id)()} way={p.list.move(p.id)} w={60} h={16} /></span></Show>
      <span role="gridcell"><Live of={last()}><Price of={last() / 100} /></Live></span><span role="gridcell"><Change of={p.list.move(p.id)} after="%" /></span>
      <Show when={p.has('volume')}><span role="gridcell" class="num">{q()?.volume ? brief(q()!.volume) : ''}</span></Show>
      <Show when={p.has('range')}><span role="gridcell" class="within"><Show when={p.list.place(p.id) !== undefined}><i style={{ '--at': `${p.list.place(p.id)! * 100}%` }} title="Where the price stands between the day’s low and high" /></Show></span></Show>
      <Show when={p.has('bid')}><span role="gridcell">{px(q()?.bid)}</span><span role="gridcell">{px(q()?.ask)}</span></Show>
      <Show when={share}><span class="quick"><button tabindex="-1" data-side="B" aria-label={`Buy ${named(p.id)}`} onClick={act(() => at.write({ instrument: p.id, side: 'buy', type: 'market' }))}>B</button><button tabindex="-1" data-side="S" aria-label={`Sell ${named(p.id)}`} onClick={act(() => at.write({ instrument: p.id, side: 'sell', type: 'market' }))}>S</button><button tabindex="-1" aria-label={`${p.open ? 'Fold away' : 'Show'} the depth of ${named(p.id)}`} aria-pressed={p.open} onClick={act(p.unfold)}><Icon of="down" /></button></span></Show>
    </div>
  );
}

/** The five best prices of a name, inside its own row. */
function InRow(p: { id: string; shown: () => boolean }): JSX.Element {
  const at = useShell(), [book, setBook] = createSignal<{ bids: readonly Level[]; asks: readonly Level[] }>({ bids: [], asks: [] });
  createEffect(() => { if (p.shown()) onCleanup(at.feed.subscribe({ ids: [p.id], depth: FIVE }, (all) => { for (const u of all) if (u.kind === 'depth') setBook(u); })); });
  return <div class="inrow"><Depth bids={book().bids} asks={book().asks} levels={FIVE} take={(side, price) => at.write({ instrument: p.id, side, type: 'limit', price })} /></div>;
}
