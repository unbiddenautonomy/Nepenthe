import { Show, type JSX } from 'solid-js';
import { count, rupees } from './figures.tsx';

export interface Working { id: number; side: 'B' | 'S'; qty: number; type: 'Limit' | 'Stop' | 'Stop limit' | 'Target'; price: number }

/** One order, drawn the same way in the ladder, on the chart and in the blotter. */
export function OrderChip(p: { order: Working; bare?: boolean; drop?: () => void }): JSX.Element {
  return (
    <span class="chip" data-side={p.order.side}>
      <b>{p.order.side} {count(p.order.qty)}</b>
      <Show when={!p.bare}><span>{p.order.type} {rupees(p.order.price)}</span></Show>
      <button aria-label={`Cancel ${p.order.side === 'B' ? 'buy' : 'sell'} ${p.order.qty} at ${rupees(p.order.price)}`} onClick={() => p.drop?.()}>×</button>
    </span>
  );
}
