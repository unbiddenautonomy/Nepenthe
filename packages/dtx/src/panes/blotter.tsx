/** The account: what is held, what is working, what has traded, and the money. All of it is worked out by the broker, and only shown here. */
import { createMemo, For, Show, type JSX } from 'solid-js';
import type { Order, OrderRequest, Position } from '../contract/broker.ts';
import { timeText, type Rows } from '../desk/table.ts';
import { KeyFor } from '../shell/keys.tsx';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Change, count, Name, Price, rupees, signed } from '../ui/figures.tsx';

export const LIVE = new Set<Order['state']>(['sent', 'open', 'part filled', 'waiting', 'held']);
export const held = (at: Shell) => at.account().positions.filter((p) => p.qty !== 0), working = (at: Shell) => at.account().orders.filter((o) => LIVE.has(o.state)), profit = (p: Position) => (p.realised + p.open - p.charges) / 100;
export const AccountCount = { positions: (at: Shell) => held(at).length, orders: (at: Shell) => working(at).length, trades: (at: Shell) => at.account().fills.length };
export const PRODUCT = { intraday: 'Intraday', delivery: 'Delivery' };

export function Positions(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), all = () => at.account().positions, total = () => all().reduce((a, x) => a + profit(x), 0), keys = createMemo(() => all().map((x) => `${x.instrument} ${x.product}`), undefined, { equals: (a, b) => a.join() === b.join() });
  const exit = async (x: Position) => { const ack = await at.broker.place({ instrument: x.instrument, side: x.qty > 0 ? 'sell' : 'buy', product: x.product, type: 'market', qty: Math.abs(x.qty), validity: 'day' }); at.say(ack.ok ? 'Sent the closing order' : ack.refusal.says); };
  p.at.tell((): Rows => ({ title: 'Positions', heads: [{ name: 'Name', as: 'name' }, { name: 'Product', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Average', as: 'price' }, { name: 'Last', as: 'price' }, { name: 'Realised', as: 'price' }, { name: 'Open', as: 'price' }, { name: 'Charges', as: 'price' }], rows: all().map((x) => [x.instrument, PRODUCT[x.product], x.qty, Math.round(x.average), x.last, x.realised, x.open, x.charges]) }));
  return (
    <Show when={all().length} fallback={<p class="empty one">No positions yet. <KeyFor of="buy" /> buys the name you are on, and <KeyFor of="sell" /> sells it.</p>}>
      <div class="oneline"><span>{held(at).length ? `${held(at).length} open` : 'All closed'}</span><For each={held(at).slice(0, 3)}>{(x) => <span><Name of={x.instrument} /> <span class="num">{signed(x.qty, count)}</span></span>}</For><Change of={total()} show={(n) => `₹${rupees(n)}`} /></div>
      <div class="table holdings scroll" role="table" aria-label="Positions">
        <div class="heads" role="row"><span>Name</span><span class="wide">Product</span><span>Shares</span><span>Average</span><span>Last</span><span>Profit after charges</span><span /></div>
        <For each={keys()}>{(key) => { let was!: Position; const x = () => (was = all().find((y) => `${y.instrument} ${y.product}` === key) ?? was); return (
          <div class="row" role="row" classList={{ done: x().qty === 0 }}><span><Name of={x().instrument} /></span><span class="wide quiet">{PRODUCT[x().product]}</span><span class="num">{signed(x().qty, count)}</span><span>{x().qty ? <Price of={x().average / 100} /> : <span class="quiet">Closed</span>}</span><span><Price of={x().last / 100} /></span><span><Change of={profit(x())} /></span>
            <span class="acts"><Show when={x().qty}><button onClick={() => void exit(x())}>Exit</button><button class="wide" onClick={() => at.write({ instrument: x().instrument, side: x().qty > 0 ? 'buy' : 'sell', type: 'market', product: x().product })}>Add</button></Show></span></div>
        ); }}</For>
        <div class="row sum" role="row"><span>All positions</span><span class="wide" /><span /><span /><span /><span><Change of={total()} /></span><span /></div>
      </div>
    </Show>
  );
}

export const termsOf = (r: OrderRequest): string => (r.type === 'market' ? 'Market' : r.type === 'limit' ? `Limit ${rupees(r.price! / 100)}` : r.type === 'stop' ? `Stop ${rupees(r.trigger! / 100)}` : `Stop ${rupees(r.trigger! / 100)}, limit ${rupees(r.price! / 100)}`);
export const STATE: Record<Order['state'], string> = { 'sent': 'On its way', 'open': 'Working', 'part filled': 'Part filled', 'waiting': 'Waiting for its trigger', 'held': 'Held for the auction', 'filled': 'Filled', 'cancelled': 'Cancelled', 'refused': 'Refused' };
export function Orders(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), ids = createMemo(() => at.account().orders.map((o) => o.id).reverse(), undefined, { equals: (a, b) => a.length === b.length });
  const cancel = async (id: number) => { const ack = await at.broker.cancel(id); if (!ack.ok) at.say(ack.refusal.says); };
  p.at.tell((): Rows => ({ title: 'Orders', heads: [{ name: 'Time', as: 'time' }, { name: 'Name', as: 'name' }, { name: 'Side', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Type', as: 'text' }, { name: 'State', as: 'text' }, { name: 'Filled', as: 'count' }, { name: 'Average', as: 'price' }, { name: 'Why', as: 'text' }], rows: at.account().orders.toReversed().map((o) => [o.time, o.request.instrument, o.request.side === 'buy' ? 'Buy' : 'Sell', o.request.qty, termsOf(o.request), STATE[o.state], o.filled, o.filled ? Math.round(o.average) : '', o.why?.says ?? '']) }));
  return (
    <Show when={ids().length} fallback={<p class="empty one">No orders yet. An order you send stands here until it fills.</p>}>
      <div class="table orders scroll" role="table" aria-label="Orders, the latest first"><For each={ids()}>{(id) => { const o = () => at.account().orders[id - 1]!; return (
        <div class="row" role="row"><span class="num quiet">{timeText(o().time, 'clock')}</span><Name of={o().request.instrument} />
          <span class="chip" data-side={o().request.side === 'buy' ? 'B' : 'S'}><b>{o().request.side === 'buy' ? 'B' : 'S'} {count(o().request.qty)}</b><span>{termsOf(o().request)}</span><Show when={LIVE.has(o().state)}><button aria-label={`Cancel order ${id}`} onClick={() => void cancel(id)}>×</button></Show></span>
          <span class="quiet" title={o().why?.says}>{o().state === 'filled' ? `Filled at ${rupees(o().average / 100)}` : o().state === 'part filled' ? `${count(o().filled)} filled, ${count(o().left)} working` : `${STATE[o().state]}${o().why ? `. ${o().why!.says}` : ''}`}{o().squareOff ? ' by the broker, at the end of intraday trading' : ''}</span></div>
      ); }}</For></div>
    </Show>
  );
}

export function Trades(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), fills = () => at.account().fills;
  p.at.tell((): Rows => ({ title: 'Trades', heads: [{ name: 'Time', as: 'time' }, { name: 'Name', as: 'name' }, { name: 'Side', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Price', as: 'price' }, { name: 'Order', as: 'count' }], rows: fills().toReversed().map((f) => [f.time, f.instrument, f.side === 'buy' ? 'Bought' : 'Sold', f.qty, f.px, f.order]) }));
  return (
    <Show when={fills().length} fallback={<p class="empty one">No trades yet.</p>}>
      <div class="table trades scroll" role="table" aria-label="Trades, the latest first"><For each={fills().slice(-200).reverse()}>{(f) => <div class="row" role="row"><span class="num quiet">{timeText(f.time, 'clock')}</span><Name of={f.instrument} /><span class={f.side === 'buy' ? 'up' : 'down'}>{f.side === 'buy' ? 'Bought' : 'Sold'}</span><span class="num">{count(f.qty)}</span><Price of={f.px / 100} /></div>}</For></div>
    </Show>
  );
}

export function Funds(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), f = () => at.account().funds, c = () => f().charges, line = (name: string, v: () => number, sign = false) => <div><dt>{name}</dt><dd>{sign ? <Change of={v() / 100} /> : <Price of={v() / 100} />}</dd></div>;
  p.at.tell((): Rows => ({ title: 'Funds', heads: [{ name: 'Line', as: 'text' }, { name: 'Rupees', as: 'price' }], rows: [['Began the day with', f().start], ['Free', f().free], ['Held back', f().used], ['Profit taken', f().realised], ['Profit still open', f().open], ['Brokerage', c().brokerage], ['Securities transaction tax', c().tax], ['Exchange', c().exchange], ['Regulator', c().regulator], ['Stamp duty', c().stamp], ['GST', c().gst], ['All charges', c().total], ['Worth now', f().worth]] }));
  return (
    <div class="scroll figures-pane"><dl class="facts">
      {line('Free', () => f().free)}{line('Held back', () => f().used)}{line('Profit taken', () => f().realised, true)}{line('Profit still open', () => f().open, true)}{line('Began the day with', () => f().start)}{line('Worth now', () => f().worth)}
      {line('Brokerage', () => c().brokerage)}{line('Transaction tax', () => c().tax)}{line('Exchange', () => c().exchange)}{line('Regulator', () => c().regulator)}{line('Stamp duty', () => c().stamp)}{line('GST', () => c().gst)}
    </dl><p class="empty">Paper money. Every charge is worked out by the real rates.</p></div>
  );
}
