import { createEffect, createSignal, For, onCleanup, type JSX } from 'solid-js';
import type { Print } from '../contract/feed.ts';
import { timeText, type Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { count, rupees } from '../ui/figures.tsx';

/** Trades kept in hand, and how many of them are drawn. */
const KEPT = 2000, DRAWN = 80;
export function Tape(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), [prints, setPrints] = createSignal<Print[]>([]);
  createEffect(() => { if (!p.at.shown()) return; const id = p.at.name(); setPrints([]); onCleanup(at.feed.subscribe({ ids: [id], trades: true }, (all) => { for (const u of all) if (u.kind === 'trades') setPrints((was) => [...u.trades.toReversed(), ...was].slice(0, KEPT)); })); });
  p.at.tell((): Rows => ({ title: 'tape', of: p.at.name(), heads: [{ name: 'Time', as: 'time' }, { name: 'Price', as: 'price' }, { name: 'Shares', as: 'count' }, { name: 'Who arrived', as: 'text' }], rows: prints().map((t) => [t.time, t.px, t.qty, { buy: 'Buyer', sell: 'Seller', cross: 'Auction' }[t.side]]) }));
  return (
    <div class="table" role="table" aria-label="Trades, the latest first">
      <div class="heads" role="row"><span role="columnheader">Time</span><span role="columnheader">Price</span><span role="columnheader">Shares</span></div>
      <div class="scroll"><For each={prints().slice(0, DRAWN)} fallback={<p class="empty">No trades yet.</p>}>{(t) => <div class="row" role="row"><span role="cell" class="num quiet">{timeText(t.time, 'clock')}</span><span role="cell" class="num" classList={{ up: t.side === 'buy', down: t.side === 'sell' }}>{rupees(t.px / 100)}</span><span role="cell" class="num">{count(t.qty)}</span></div>}</For></div>
    </div>
  );
}
