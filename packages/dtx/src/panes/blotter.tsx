/** The account: what is held, what is working, what has traded, and the money. All of it is worked out by the broker, and only shown here. */
import { createEffect, createMemo, createSignal, For, onCleanup, Show, type JSX } from 'solid-js';
import type { Charges, Note, Order, OrderRequest, Position } from '../contract/broker.ts';
import { wayOf } from '../desk/plan.ts';
import { brieflyAt, timeText, type Rows } from '../desk/table.ts';
import { KeyFor } from '../shell/keys.tsx';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Change, count, Name, Price, rupees, signed } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { money } from './order.ts';
import { LiveChip } from './parts.tsx';

export const LIVE = new Set<Order['state']>(['sent', 'open', 'part filled', 'waiting', 'held']);
export const held = (at: Shell) => at.account().positions.filter((p) => p.qty !== 0), working = (at: Shell) => at.account().orders.filter((o) => LIVE.has(o.state)), profit = (p: Position) => (p.realised + p.open - p.charges) / 100;
export const AccountCount = { positions: (at: Shell) => held(at).length, orders: (at: Shell) => working(at).length, trades: (at: Shell) => at.account().fills.length };
export const PRODUCT = { intraday: 'Intraday', delivery: 'Delivery' };

/* What can be done with a position, wherever it is shown */

/** Closes positions at market. */
export async function exitAll(at: Shell, all: readonly Position[]): Promise<void> {
  const acks = await Promise.all(all.map((x) => at.broker.place({ instrument: x.instrument, side: x.qty > 0 ? 'sell' : 'buy', product: x.product, type: 'market', qty: Math.abs(x.qty), validity: 'day' }))), bad = acks.find((a) => !a.ok);
  at.say(bad && !bad.ok ? bad.refusal.says : all.length === 1 ? 'Sent the closing order' : `Sent ${all.length} closing orders`);
}
export const addTo = (at: Shell, x: Position): void => at.write({ instrument: x.instrument, side: x.qty > 0 ? 'buy' : 'sell', type: 'market', product: x.product });
/** It opens something new, so it waits on the ticket unless clicks may send. */
export const reverse = (at: Shell, x: Position): void => void at.strike({ instrument: x.instrument, side: x.qty > 0 ? 'sell' : 'buy', type: 'market', product: x.product, qty: 2 * Math.abs(x.qty) });
export async function convert(at: Shell, x: Position): Promise<void> { const done = await at.broker.convert(x.instrument, x.product, x.qty); at.say(done.ok ? `${count(x.qty)} ${named(x.instrument)} ${x.product === 'intraday' ? 'are now for delivery, and stay past today' : 'are now intraday, and close with the day'}` : done.refusal.says); }
export async function protect(at: Shell, x: Position, leg: 'stop' | 'target', px: number | undefined): Promise<void> {
  const { [leg]: had, ...rest } = x.exits ?? {};
  if (px === had) return;
  // One that is typed stands where it was put, and no longer follows.
  if (leg === 'stop') delete rest.trail;
  const done = await at.broker.protect(x.instrument, x.product, { ...rest, ...(px === undefined ? {} : { [leg]: px }) });
  at.say(!done.ok ? done.refusal.says : px === undefined ? `Took the ${leg} away` : `The ${leg} stands at ${rupees(px / 100)}`);
}
/** Where a position is to be left. It is typed over in its own row. */
function ExitAt(p: { of: Position; leg: 'stop' | 'target' }): JSX.Element {
  const at = useShell(), px = () => p.of.exits?.[p.leg], text = () => (px() === undefined ? '' : rupees(px()! / 100)), follows = () => p.leg === 'stop' && !!p.of.exits?.trail;
  return <Show when={p.of.qty}><input class="exit-at num" classList={{ follows: follows() }} aria-label={`${p.leg === 'stop' ? 'Stop' : 'Target'} for ${named(p.of.instrument)}`} title={follows() ? 'It follows the price' : 'Type a price, or empty it to take it away'} inputmode="decimal" autocomplete="off" placeholder="None" value={text()} onFocus={(e) => e.currentTarget.select()}
    onChange={(e) => { const typed = e.currentTarget.value.replaceAll(',', '').trim(), n = money(typed); if (n || !typed) void protect(at, p.of, p.leg, n); e.currentTarget.value = text(); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = text(); e.currentTarget.blur(); } }} /></Show>;
}
/** A second press within this many milliseconds means it. */
const MEANT = 3000;
export function ExitAllButton(): JSX.Element {
  const at = useShell(), [asked, setAsked] = createSignal(false);
  let t: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(t));
  const press = () => { clearTimeout(t); if (asked()) { setAsked(false); void exitAll(at, held(at)); return; } setAsked(true); t = setTimeout(() => setAsked(false), MEANT); };
  return <Show when={held(at).length}><button class="exit" onClick={press}>{asked() ? `Exit ${held(at).length}?` : 'Exit all'}</button></Show>;
}

export function Positions(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), all = () => at.account().positions, total = () => all().reduce((a, x) => a + profit(x), 0), keys = createMemo(() => all().map((x) => `${x.instrument} ${x.product}`), undefined, { equals: (a, b) => a.join() === b.join() });
  p.at.tell((): Rows => ({ title: 'Positions', heads: [{ name: 'Name', as: 'name' }, { name: 'Product', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Average', as: 'price' }, { name: 'Last', as: 'price' }, { name: 'Stop', as: 'price' }, { name: 'Target', as: 'price' }, { name: 'Realised', as: 'price' }, { name: 'Open', as: 'price' }, { name: 'Charges', as: 'price' }], rows: all().map((x) => [x.instrument, PRODUCT[x.product], x.qty, Math.round(x.average), x.last, x.exits?.stop ?? '', x.exits?.target ?? '', x.realised, x.open, x.charges]) }));
  return (
    <Show when={all().length} fallback={<p class="empty one">No positions yet. <KeyFor of="buy" /> buys the name you are on, and <KeyFor of="sell" /> sells it.</p>}>
      <div class="oneline"><span>{held(at).length ? `${held(at).length} open` : 'All closed'}</span><For each={held(at).slice(0, 3)}>{(x) => <span><Name of={x.instrument} /> <span class="num">{signed(x.qty, count)}</span></span>}</For><Change of={total()} show={(n) => `₹${rupees(n)}`} /></div>
      <div class="table holdings scroll" role="table" aria-label="Positions">
        <div class="heads" role="row"><span>Name</span><span class="wide">Product</span><span>Shares</span><span>Average</span><span>Last</span><span class="mid">Stop</span><span class="mid">Target</span><span>Profit after charges</span><span /></div>
        <For each={keys()}>{(key) => { let was!: Position; const x = () => (was = all().find((y) => `${y.instrument} ${y.product}` === key) ?? was); return (
          <div class="row" role="row" classList={{ done: x().qty === 0 }}><span><Name of={x().instrument} /></span><span class="wide quiet">{PRODUCT[x().product]}</span><span class="num">{signed(x().qty, count)}</span><span>{x().qty ? <Price of={x().average / 100} /> : <span class="quiet">Closed</span>}</span><span><Price of={x().last / 100} /></span><span class="mid"><ExitAt of={x()} leg="stop" /></span><span class="mid"><ExitAt of={x()} leg="target" /></span><span><Change of={profit(x())} /></span>
            <span class="acts"><Show when={x().qty}><button onClick={() => void exitAll(at, [x()])}>Exit</button><button onClick={() => addTo(at, x())}>Add</button><button class="mid" title="Closes it and opens as much the other way" onClick={() => reverse(at, x())}>Reverse</button><button class="mid" disabled={x().qty < 0} title={x().qty < 0 ? 'Shares sold short cannot be delivered' : x().product === 'intraday' ? 'Keep these shares past today. They are then paid in full' : 'Hold these on margin, for today only'} onClick={() => void convert(at, x())}>{x().product === 'intraday' ? 'Deliver' : 'Intraday'}</button></Show></span></div>
        ); }}</For>
        <div class="row sum" role="row"><span>All positions</span><span class="wide" /><span /><span /><span /><span class="mid" /><span class="mid" /><span><Change of={total()} /></span><span /></div>
      </div>
    </Show>
  );
}

export const termsOf = (r: OrderRequest): string => (r.type === 'market' ? 'Market' : r.type === 'limit' ? `Limit ${rupees(r.price! / 100)}` : r.type === 'stop' ? `Stop ${rupees(r.trigger! / 100)}` : `Stop ${rupees(r.trigger! / 100)}, limit ${rupees(r.price! / 100)}`);
/** The same in as few words as a phone has room for. */
export const brieflyOf = (r: OrderRequest): string => termsOf({ ...r, ...(r.type === 'stop limit' ? { type: 'stop' as const } : {}) });
export const STATE: Record<Order['state'], string> = { 'sent': 'On its way', 'open': 'Working', 'part filled': 'Part filled', 'waiting': 'Not triggered yet', 'held': 'Held for the auction', 'filled': 'Filled', 'cancelled': 'Cancelled', 'refused': 'Refused' };
/** What became of an order, in a line. */
export function stateText(at: Shell, o: Order): string {
  const ahead = at.aheadOf(o), stands = ahead === undefined ? '' : `, about ${count(ahead)} ahead`, by = o.squareOff ? ' by the broker, at the end of intraday trading' : '';
  if (o.state === 'filled') return `Filled at ${rupees(o.average / 100)}${by}`;
  if (o.state === 'part filled') return `${count(o.filled)} filled, ${count(o.left)} working${stands}`;
  return `${STATE[o.state]}${stands}${o.why ? `. ${o.why.says}` : ''}${by}`;
}
/** How well it traded: against the middle of the market when it was sent, and against what everyone paid today. */
function Quality(p: { of: Order }): JSX.Element {
  const at = useShell(), quote = at.quoteOf(p.of.request.instrument), way = wayOf(p.of.request.side), against = (px: number) => { const each = (p.of.average - px) * way; return Math.abs(each) < 0.5 ? 'the same' : `₹${rupees(Math.abs(each) / 100)} a share ${each > 0 ? 'worse' : 'better'}, ₹${rupees(Math.abs(each) * p.of.filled / 100)} in all`; };
  return <p>Against the middle of the market when it was sent: <b>{against(p.of.seen ?? p.of.average)}</b>.<Show when={quote()?.volume}> Against the day’s average so far: <b>{against(quote()!.value / quote()!.volume)}</b>.</Show></p>;
}
export function Orders(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), ids = createMemo(() => at.account().orders.map((o) => o.id).reverse(), undefined, { equals: (a, b) => a.length === b.length }), [open, setOpen] = createSignal<ReadonlySet<number>>(new Set()), turn = (id: number) => setOpen((was) => { const now = new Set(was); if (!now.delete(id)) now.add(id); return now; });
  p.at.tell((): Rows => ({ title: 'Orders', heads: [{ name: 'Time', as: 'time' }, { name: 'Name', as: 'name' }, { name: 'Side', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Type', as: 'text' }, { name: 'State', as: 'text' }, { name: 'Filled', as: 'count' }, { name: 'Average', as: 'price' }, { name: 'Middle when sent', as: 'price' }, { name: 'Why', as: 'text' }], rows: at.account().orders.toReversed().map((o) => [o.time, o.request.instrument, o.request.side === 'buy' ? 'Buy' : 'Sell', o.request.qty, termsOf(o.request), STATE[o.state], o.filled, o.filled ? Math.round(o.average) : '', o.seen ? Math.round(o.seen) : '', o.why?.says ?? '']) }));
  return (
    <Show when={ids().length} fallback={<p class="empty one">No orders yet. An order you send stands here until it fills.</p>}>
      <div class="table orders scroll" role="table" aria-label="Orders, the latest first"><For each={ids()}>{(id) => { const o = () => at.account().orders[id - 1]!, fills = () => at.account().fills.filter((f) => f.order === id); return <>
        <div class="row" role="row" classList={{ lit: at.lit() === id }}><span class="num quiet">{timeText(o().time, 'clock')}</span><Name of={o().request.instrument} /><span><LiveChip order={o()} over={!LIVE.has(o().state)} /></span>
          <button class="quiet" disabled={!o().filled} aria-expanded={o().filled ? open().has(id) : undefined} title={stateText(at, o())} onClick={() => turn(id)}>{stateText(at, o())}<Show when={o().filled}><Icon of="down" /></Show></button></div>
        <Show when={o().filled && open().has(id)}><div class="fills"><For each={fills()}>{(f) => <span class="num"><small>{timeText(f.time, 'clock')}</small> {count(f.qty)} at {rupees(f.px / 100)}</span>}</For><Quality of={o()} /></div></Show>
      </>; }}</For></div>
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
    </dl><p class="empty">Paper money. Every charge is worked out by the real rates. <button class="link-like" onClick={() => at.open('CHG')}>The contract note</button></p></div>
  );
}

/** What each charge is, by the names a real note uses. */
const LINES: readonly [keyof Charges, string, string][] = [['brokerage', 'Brokerage', 'The broker’s own, at most ₹20 an intraday order, and none for delivery'], ['tax', 'Securities transaction tax', 'On what is sold intraday, and on both sides of a delivery'], ['exchange', 'Exchange charges', 'What the exchange takes for a trade'], ['regulator', 'SEBI charges', '₹10 for each crore'], ['stamp', 'Stamp duty', 'On what is bought'], ['gst', 'GST', '18% of the brokerage, the exchange’s charges and SEBI’s']];
/** The day's trades with every charge on them, as a broker sends it in the evening. */
export function ContractNote(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), [note, setNote] = createSignal<Note>(), charged = createMemo(() => at.account().funds.charges.total), money = (n: number) => `₹${rupees(n / 100)}`;
  let asked = 0;
  createEffect(() => { charged(); if (!p.at.shown()) return; const mine = ++asked; void at.broker.note().then((n) => { if (mine === asked) setNote(n); }); });
  p.at.tell((): Rows => ({ title: 'Contract note', heads: [{ name: 'Time', as: 'time' }, { name: 'Name', as: 'name' }, { name: 'Side', as: 'text' }, { name: 'Product', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Average', as: 'price' }, { name: 'Value', as: 'price' }, { name: 'Brokerage', as: 'price' }], rows: note()?.lines.map((l) => [l.time, l.instrument, l.side === 'buy' ? 'Bought' : 'Sold', PRODUCT[l.product], l.qty, Math.round(l.average), l.value, l.brokerage]) ?? [] }));
  return (
    <Show when={note()?.lines.length ? note() : undefined} fallback={<p class="empty one">Nothing has traded today, so there is nothing to charge.</p>}>{(n) => (
      <div class="note-pane scroll">
        <p><b>Contract note, {brieflyAt(Math.floor(at.clock().time / 86_400) * 86_400)}</b> <span class="quiet">Paper trades, at the real rates.</span></p>
        <div class="table noted" role="table" aria-label="What was traded"><div class="heads" role="row"><span>Time</span><span>Name</span><span>Shares</span><span>Average</span><span>Value</span><span>Brokerage</span></div>
          <For each={n().lines}>{(l) => <div class="row" role="row"><span class="num quiet">{timeText(l.time, 'clock')}</span><Name of={l.instrument} /><span class={`num ${l.side === 'buy' ? 'up' : 'down'}`}>{l.side === 'buy' ? 'Bought' : 'Sold'} {count(l.qty)}</span><Price of={l.average / 100} /><Price of={l.value / 100} /><Price of={l.brokerage / 100} /></div>}</For></div>
        <dl class="sums"><For each={[['Bought', n().bought, ''], ['Sold', n().sold, ''], ...LINES.map(([k, name, what]) => [name, n().charges[k], what] as const), ['All charges', n().charges.total, '']] as (readonly [string, number, string])[]}>{([name, v, what]) => <div title={what}><dt>{name}<Show when={what}><small>{what}</small></Show></dt><dd class="num">{money(v)}</dd></div>}</For>
          <div class="net"><dt>{n().net < 0 ? 'You pay in all' : 'You receive in all'}</dt><dd class="num">{money(Math.abs(n().net))}</dd></div></dl>
      </div>
    )}</Show>
  );
}
