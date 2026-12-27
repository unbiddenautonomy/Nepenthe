import { Show, type JSX } from 'solid-js';
import { count, rupees } from './figures.tsx';

export interface Working { id: number; side: 'B' | 'S'; qty: number; type: 'Market' | 'Limit' | 'Stop' | 'Stop limit' | 'Target'; /** In rupees. A market order has none. */ price?: number | undefined }

/** One order, drawn the same way in the ladder, on the chart and in the blotter. */
export function OrderChip(p: { order: Working; bare?: boolean; drop?: () => void; /** Lit in every pane while the pointer is on any one of them. */ lit?: boolean; over?: (on: boolean) => void; title?: string }): JSX.Element {
  return (
    <span class="chip" classList={{ lit: p.lit === true }} data-side={p.order.side} data-order={p.order.id} title={p.title} onPointerEnter={() => p.over?.(true)} onPointerLeave={() => p.over?.(false)}>
      <b>{p.order.side} {count(p.order.qty)}</b>
      <Show when={!p.bare}><span>{p.order.type}{p.order.price === undefined ? '' : ` ${rupees(p.order.price)}`}</span></Show>
      <Show when={p.drop}><button type="button" aria-label={`Cancel ${p.order.side === 'B' ? 'buy' : 'sell'} ${p.order.qty}${p.order.price === undefined ? '' : ` at ${rupees(p.order.price)}`}`} onClick={(e) => { e.stopPropagation(); p.drop!(); }}>×</button></Show>
    </span>
  );
}
