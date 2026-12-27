/** Pieces that several panes share. */
import { Show, type JSX } from 'solid-js';
import type { Order } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { OrderChip, type Working } from '../ui/chip.tsx';
import { Change, count, Name, Price, rupees } from '../ui/figures.tsx';

/** The name a pane is on, in its header. */
export const NameAbout = (p: { at: PaneUse }): JSX.Element => <Name of={p.at.name()} />;

/** The last price and the day's change of a name, kept fresh. */
export function LastOf(p: { id: string }): JSX.Element {
  return <Show when={p.id} keyed>{(id) => { const at = useShell(), quote = at.quoteOf(id), before = at.instrument(id).previousClose; return <Show when={quote()}>{(q) => <><Price of={q().last / 100} /><Change of={(q().last / before - 1) * 100} after="%" /></>}</Show>; }}</Show>;
}

/** An order that waits for its trigger stands there. After that it stands at its limit. */
export const waits = (o: Order): boolean => o.state === 'waiting' || (o.state === 'sent' && o.request.trigger !== undefined);
export const placeOf = (o: Order): Paise | undefined => (waits(o) ? o.request.trigger : o.request.price);
/** Moves an order to another price. A stop with a limit moves as one, and keeps the gap between the two. */
export async function moveOrder(at: Shell, o: Order, to: Paise): Promise<void> {
  const now = placeOf(o), { price } = o.request;
  if (now === undefined || to === now) return;
  const ack = await at.broker.change(o.id, waits(o) ? { trigger: to, ...(price === undefined ? {} : { price: price + to - now }) } : { price: to });
  at.say(ack.ok ? `Moved to ${rupees(to / 100)}` : ack.refusal.says);
}
export const cancelOrder = (at: Shell, id: number): void => { void at.broker.cancel(id).then((a) => { if (!a.ok) at.say(a.refusal.says); }); };
const kindOf = (o: Order): Working['type'] => (o.exit === 'target' ? 'Target' : o.exit === 'stop' ? 'Stop' : placeOf(o) === undefined ? 'Market' : !waits(o) ? 'Limit' : o.request.price === undefined ? 'Stop' : 'Stop limit');
/** An order of the visitor's, the same wherever it is drawn. `price` stands in while a hand moves it. */
export function LiveChip(p: { order: Order; price?: Paise | undefined; bare?: boolean; /** One that is over is only a record. */ over?: boolean }): JSX.Element {
  const at = useShell(), px = () => p.price ?? (p.over ? p.order.request.trigger ?? p.order.request.price : placeOf(p.order)), ahead = () => (p.over ? undefined : at.aheadOf(p.order));
  return <OrderChip order={{ id: p.order.id, side: p.order.request.side === 'buy' ? 'B' : 'S', qty: p.over ? p.order.request.qty : p.order.left, type: kindOf(p.order), price: px() === undefined ? undefined : px()! / 100 }} {...(p.bare ? { bare: true } : {})} {...(p.over ? {} : { drop: () => cancelOrder(at, p.order.id) })} lit={at.lit() === p.order.id} over={(on) => at.setLit(on ? p.order.id : undefined)}
    title={`${kindOf(p.order)}${px() === undefined ? '' : ` ${rupees(px()! / 100)}`}${ahead() === undefined ? '' : `, about ${count(ahead()!)} shares ahead`}`} />;
}
