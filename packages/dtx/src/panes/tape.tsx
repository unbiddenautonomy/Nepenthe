import { createResource, For, Show, type JSX } from 'solid-js';
import type { Print } from '../contract/feed.ts';
import { byPrice, largest, standsOut } from '../desk/tape.ts';
import { timeText, type Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { count, rupees } from '../ui/figures.tsx';
import { createBook } from './book.ts';

/** Trades that are drawn, the seconds a summary covers, and how many of the largest it lists. */
const DRAWN = 80, COVERS = 60, LARGEST = 8;
const WHO = { buy: 'Buyer', sell: 'Seller', cross: 'Auction' };

/** Every trade as it comes, or a summary when they come too fast. */
export const TapeOf = (p: { of: readonly Print[]; fast: boolean; many?: number }): JSX.Element => <Show when={p.fast} fallback={<Prints of={p.of} many={p.many ?? DRAWN} />}><Summary of={p.of} /></Show>;

export function Tape(p: { at: PaneUse }): JSX.Element {
  const { prints, fast } = createBook(p.at.name, p.at.shown);
  p.at.tell((): Rows => ({ title: 'tape', of: p.at.name(), heads: [{ name: 'Time', as: 'time' }, { name: 'Price', as: 'price' }, { name: 'Shares', as: 'count' }, { name: 'Who arrived', as: 'text' }], rows: prints().map((t) => [t.time, t.px, t.qty, WHO[t.side]]) }));
  // While the desk looks back, the tape shows the trades that led up to that moment.
  const at = useShell(), [then] = createResource(() => (p.at.shown() && at.past() !== undefined ? { id: p.at.name(), to: at.past()! + 1 } : undefined), async ({ id, to }) => ({ to, prints: (await at.feed.prints(id, to - COVERS * 2, to)).reverse() }));
  return <Show when={at.past() !== undefined && then.latest} fallback={<TapeOf of={prints()} fast={fast()} />}>{(t) => <div class="looked"><p class="quiet">Up to {timeText(t().to - 1, 'clock')}</p><Prints of={t().prints} many={DRAWN} /></div>}</Show>;
}

function Prints(p: { of: readonly Print[]; many: number }): JSX.Element {
  const large = () => standsOut(p.of);
  return (
    <div class="table prints" role="table" aria-label="Trades, the latest first">
      <div class="heads" role="row"><span role="columnheader">Time</span><span role="columnheader">Price</span><span role="columnheader">Shares</span></div>
      <div class="scroll"><For each={p.of.slice(0, p.many)} fallback={<p class="empty">No trades yet.</p>}>{(t) => <div class="row" role="row" classList={{ large: t.qty >= large() }}><span role="cell" class="num quiet">{timeText(t.time, 'clock')}</span><span role="cell" class="num" classList={{ up: t.side === 'buy', down: t.side === 'sell' }} title={`${WHO[t.side]} arrived`}>{rupees(t.px / 100)}</span><span role="cell" class="num">{count(t.qty)}</span></div>}</For></div>
    </div>
  );
}

/** What a fast tape is good for: where the last minute traded, and the few trades that stood out. */
function Summary(p: { of: readonly Print[] }): JSX.Element {
  const at = useShell(), rows = () => byPrice(p.of, at.feed.clock().time - COVERS), most = () => Math.max(1, ...rows().map((r) => r.bought + r.sold + r.crossed)), last = () => p.of[0]?.px;
  return (
    <div class="summary scroll">
      <h3>The last minute, by price</h3>
      <div role="table" aria-label="Shares traded at each price in the last minute"><For each={rows()} fallback={<p class="empty">No trades in the last minute.</p>}>{(r) => (
        <div class="at-price" role="row" data-last={r.px === last() ? '' : undefined}><span role="cell" class="num">{rupees(r.px / 100)}</span><span class="both" role="cell" aria-label={`${count(r.bought)} bought, ${count(r.sold)} sold`}><i class="bought" style={{ width: `${r.bought / most() * 100}%` }} /><i class="sold" style={{ width: `${r.sold / most() * 100}%` }} /><i class="crossed" style={{ width: `${r.crossed / most() * 100}%` }} /></span><span role="cell" class="num">{count(r.bought + r.sold + r.crossed)}</span></div>
      )}</For></div>
      <h3>The largest since you looked</h3>
      <For each={largest(p.of, LARGEST)}>{(t) => <div class="at-price"><span class="num quiet">{timeText(t.time, 'clock')}</span><span class="num" classList={{ up: t.side === 'buy', down: t.side === 'sell' }}>{rupees(t.px / 100)}</span><span class="num">{count(t.qty)}</span></div>}</For>
    </div>
  );
}
