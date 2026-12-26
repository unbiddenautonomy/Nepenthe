import { createEffect, createMemo, For, on, Show, type JSX } from 'solid-js';
import type { Quote } from '../contract/feed.ts';
import type { Rows } from '../desk/table.ts';
import { KeyFor } from '../shell/keys.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Change, Live, Name, Price } from '../ui/figures.tsx';
import { named, withMark } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';

const LISTS = ['All', 'Held'] as const;
const listOf = (at: PaneUse): (typeof LISTS)[number] => LISTS.find((l) => l === at.choice()) ?? LISTS[0];
export const ListChoice = (p: { at: PaneUse }): JSX.Element => <Choice label="List" of={LISTS} at={listOf(p.at)} pick={(l) => p.at.choose(l)} class="quiet" />;

export function Watchlist(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), shares = at.about.instruments.filter((i) => i.kind === 'share').sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).map((i) => i.id);
  const held = createMemo(() => new Set(at.account().positions.filter((x) => x.qty !== 0).map((x) => x.instrument)), undefined, { equals: (a, b) => a.size === b.size && [...a].every((x) => b.has(x)) });
  const shown = createMemo(() => (listOf(p.at) === 'Held' ? shares.filter((id) => held().has(id)) : shares)), quotes = new Map(shares.map((id) => [id, at.quoteOf(id)]));
  let scroll!: HTMLDivElement;
  const keyed = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -99, End: 99 }[e.key], all = shown();
    if (!step || e.shiftKey || e.ctrlKey || e.metaKey || !all.length) return;
    e.preventDefault();
    p.at.pick(all[Math.max(0, Math.min(all.length - 1, all.indexOf(p.at.name()) + step))]!);
  };
  createEffect(on(p.at.name, (id) => scroll.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })));
  p.at.tell((): Rows => ({
    title: 'Watchlist', heads: [{ name: 'Name', as: 'name' }, { name: 'Last', as: 'price' }, { name: 'Change %', as: 'percent' }, { name: 'Bid', as: 'price' }, { name: 'Ask', as: 'price' }, { name: 'Open', as: 'price' }, { name: 'High', as: 'price' }, { name: 'Low', as: 'price' }, { name: 'Volume', as: 'count' }],
    rows: shown().map((id) => { const q = quotes.get(id)!(), b = at.instrument(id).previousClose; return q ? [id, q.last, (q.last / b - 1) * 100, q.bid, q.ask, q.open, q.high, q.low, q.volume] : [id, '', '', '', '', '', '', '', '']; }),
  }));
  return (
    <div class="table" role="grid" aria-label="Names on this list" aria-rowcount={shown().length}>
      <div class="heads" role="row"><span role="columnheader">Name</span><span role="columnheader">Last</span><span role="columnheader">Change</span></div>
      <div class="scroll" ref={scroll} tabindex="0" onKeyDown={keyed} aria-activedescendant={`${p.at.id}-${p.at.name()}`}>
        <For each={shown()} fallback={<p class="empty">You hold nothing yet. Pick a name and press <KeyFor of="buy" /> to buy it.</p>}>{(id) => <Line id={id} pane={p.at} quote={quotes.get(id)!} held={held().has(id)} />}</For>
      </div>
      <p class="hint"><KeyFor of="buy" /> buys, <KeyFor of="sell" /> sells, <KeyFor of="depth" /> opens the depth</p>
    </div>
  );
}

function Line(p: { id: string; pane: PaneUse; quote: () => Quote | undefined; held: boolean }): JSX.Element {
  const at = useShell(), before = at.instrument(p.id).previousClose, last = () => p.quote()?.last ?? before;
  const act = (f: () => void) => (e: MouseEvent) => { e.stopPropagation(); f(); };
  return (
    <div class="row" role="row" id={`${p.pane.id}-${p.id}`} data-row={p.id} aria-selected={p.pane.name() === p.id} onClick={() => p.pane.pick(p.id)} onDblClick={() => at.open('GP', { name: p.id })}>
      <span role="gridcell" title={withMark(at.instrument(p.id).name)}><Name of={p.id} /><Show when={p.held}><i class="dot held" title="You hold this" /></Show></span>
      <span role="gridcell"><Live of={last()}><Price of={last() / 100} /></Live></span><span role="gridcell"><Change of={(last() / before - 1) * 100} after="%" /></span>
      <span class="quick"><button tabindex="-1" data-side="B" aria-label={`Buy ${named(p.id)}`} onClick={act(() => at.write({ instrument: p.id, side: 'buy', type: 'market' }))}>B</button><button tabindex="-1" data-side="S" aria-label={`Sell ${named(p.id)}`} onClick={act(() => at.write({ instrument: p.id, side: 'sell', type: 'market' }))}>S</button><button tabindex="-1" aria-label={`Depth of ${named(p.id)}`} onClick={act(() => at.open('Q', { name: p.id }))}>D</button></span>
    </div>
  );
}
