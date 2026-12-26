import { createEffect, createSignal, For, onCleanup, Show, type JSX } from 'solid-js';
import type { Level } from '../contract/feed.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { brief, Change, count, Live, Price, Real, rupees } from '../ui/figures.tsx';

const LEVELS = 5;
/** The five-level screen Indian traders know: buyers on the left, sellers on the right, with how many orders stand at each price. */
export function Depth(p: { bids: Level[]; asks: Level[]; levels: number }): JSX.Element {
  const most = () => Math.max(1, ...p.bids.map((l) => l.qty), ...p.asks.map((l) => l.qty)), rows = () => Array.from({ length: p.levels }, (_, i) => i);
  const side = (l: () => Level | undefined, way: 'bid' | 'ask') => { const cells = () => [<span class="num">{l() ? count(l()!.qty) : ''}</span>, <span class="num quiet">{l()?.orders ?? ''}</span>, <span class={`num ${way === 'bid' ? 'up' : 'down'}`}>{l() ? rupees(l()!.px / 100) : ''}</span>]; return <div class={`side ${way}`} style={{ '--part': (l()?.qty ?? 0) / most() }}>{way === 'bid' ? cells() : cells().reverse()}</div>; };
  return (
    <div class="depth" role="table" aria-label="The five best prices of each side">
      <div class="heads" role="row"><span role="columnheader">Bid</span><span role="columnheader" title="Orders standing at that price">No.</span><span role="columnheader">Price</span><span role="columnheader">Price</span><span role="columnheader" title="Orders standing at that price">No.</span><span role="columnheader">Ask</span></div>
      <For each={rows()}>{(i) => <div class="level" role="row">{side(() => p.bids[i], 'bid')}{side(() => p.asks[i], 'ask')}</div>}</For>
    </div>
  );
}

export function Quote(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), [book, setBook] = createSignal<{ bids: Level[]; asks: Level[] }>({ bids: [], asks: [] });
  createEffect(() => { if (!p.at.shown()) return; const id = p.at.name(); setBook({ bids: [], asks: [] }); onCleanup(at.feed.subscribe({ ids: [id], depth: LEVELS }, (all) => { for (const u of all) if (u.kind === 'depth') setBook({ bids: u.bids, asks: u.asks }); })); });
  p.at.tell((): Rows => ({
    title: 'depth', of: p.at.name(), heads: [{ name: 'Orders', as: 'count' }, { name: 'Bid shares', as: 'count' }, { name: 'Bid', as: 'price' }, { name: 'Ask', as: 'price' }, { name: 'Ask shares', as: 'count' }, { name: 'Orders ', as: 'count' }],
    rows: Array.from({ length: Math.max(book().bids.length, book().asks.length) }, (_, i) => { const b = book().bids[i], a = book().asks[i]; return [b?.orders ?? '', b?.qty ?? '', b?.px ?? '', a?.px ?? '', a?.qty ?? '', a?.orders ?? '']; }),
  }));
  return (
    <Show when={p.at.name()} keyed>{(id) => {
      const quote = at.quoteOf(id), i = at.instrument(id), fact = (name: string, v: () => JSX.Element) => <div><dt>{name}</dt><dd>{v()}</dd></div>, px = (n: number | undefined) => (n ? <Price of={n / 100} /> : <span class="quiet">None</span>);
      return (
        <div class="scroll figures-pane">
          <div class="now"><Live of={quote()?.last ?? 0}><Price of={(quote()?.last ?? i.previousClose) / 100} /></Live><Change of={((quote()?.last ?? i.previousClose) - i.previousClose) / 100} /><Change of={((quote()?.last ?? i.previousClose) / i.previousClose - 1) * 100} after="%" /></div>
          <Show when={i.kind === 'share'} fallback={<p class="empty"><Real name={i.name} /> is made from its members, and has no book of its own.</p>}>
            <Depth bids={book().bids} asks={book().asks} levels={LEVELS} />
            <dl class="facts">
              {fact('Open', () => px(quote()?.open))}{fact('Prev. close', () => px(i.previousClose))}{fact('High', () => px(quote()?.high))}{fact('Low', () => px(quote()?.low))}
              {fact('Average', () => px(quote()?.volume ? Math.round(quote()!.value / quote()!.volume) : 0))}{fact('Volume', () => <span class="num">{brief(quote()?.volume ?? 0)}</span>)}{fact('Lower band', () => px(quote()?.bandLow))}{fact('Upper band', () => px(quote()?.bandHigh))}
            </dl>
          </Show>
        </div>
      );
    }}</Show>
  );
}
