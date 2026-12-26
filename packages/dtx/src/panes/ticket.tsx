/** The plain ticket: what to buy or sell, how, and what it needs, before anything is sent. Brackets, sizes by risk and cautions come later. */
import { For, Show, type JSX } from 'solid-js';
import type { Rows } from '../desk/table.ts';
import type { PaneUse } from '../shell/state.ts';
import { count, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { createOrder, keyOf, money, PRODUCTS, TYPES, whole } from './order.ts';

/** A number that is typed, stepped with its two buttons, or stepped with the arrow keys. */
function Box(p: { id: string; label: string; value: number; show: (n: number) => string; read: (text: string) => number | undefined; step: number; set: (n: number) => void }): JSX.Element {
  const by = (way: number) => p.set(Math.max(p.step, (way > 0 ? Math.floor(p.value / p.step) : Math.ceil(p.value / p.step)) * p.step + way * p.step));
  return (
    <div class="field"><label for={p.id}>{p.label}</label><span class="box"><button type="button" tabindex="-1" aria-label={`Less, ${p.label.toLowerCase()}`} onClick={() => by(-1)}><Icon of="minus" /></button>
      <input id={p.id} inputmode="decimal" autocomplete="off" value={p.show(p.value)} onFocus={(e) => e.currentTarget.select()} onInput={(e) => { const n = p.read(e.currentTarget.value.replaceAll(',', '')); if (n !== undefined) p.set(n); }} onChange={(e) => { e.currentTarget.value = p.show(p.value); }}
        onKeyDown={(e) => { const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); by(e.shiftKey ? way * 10 : way); e.currentTarget.value = p.show(p.value); } }} />
      <button type="button" tabindex="-1" aria-label={`More, ${p.label.toLowerCase()}`} onClick={() => by(1)}><Icon of="plus" /></button></span></div>
  );
}

export function Ticket(p: { at: PaneUse }): JSX.Element {
  let send!: HTMLButtonElement;
  const o = createOrder(p.at.name, p.at.shown, () => queueMicrotask(() => send.focus({ preventScroll: true }))), px = (n: number) => rupees(n / 100);
  p.at.tell((): Rows => ({ title: 'ticket', of: p.at.name(), heads: [{ name: 'Field', as: 'text' }, { name: 'Value', as: 'text' }], rows: [['Name', named(p.at.name())], ['Side', o.side()], ['Product', o.product()], ['Type', o.type()], ['Shares', count(o.qty())], ...(o.priced() ? [['Price', px(o.price())]] : []), ...(o.waits() ? [['Trigger', px(o.trigger())]] : []), ['Margin needed', px(o.needs()?.needs ?? 0)], ['Charges', px(o.needs()?.charges.total ?? 0)]] }));
  return (
    <form class="form scroll" onSubmit={(e) => { e.preventDefault(); void o.send(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as Element).matches('input')) { e.preventDefault(); void o.send(); } }}>
      <div class="sides" role="radiogroup" aria-label="Side"><For each={['buy', 'sell'] as const}>{(s) => <button type="button" role="radio" aria-checked={o.side() === s} data-side={s === 'buy' ? 'B' : 'S'} onClick={() => o.turn(s)}><kbd>{s === 'buy' ? 'B' : 'S'}</kbd>{s === 'buy' ? 'Buy' : 'Sell'}</button>}</For></div>
      <div class="pair"><Choice label="Product" of={Object.keys(PRODUCTS) as (keyof typeof PRODUCTS)[]} at={keyOf(PRODUCTS, o.product())} pick={(k) => o.setProduct(PRODUCTS[k])} /><Choice label="Type" of={Object.keys(TYPES) as (keyof typeof TYPES)[]} at={keyOf(TYPES, o.type())} pick={(k) => o.setType(TYPES[k])} /></div>
      <div class="pair">
        <Box id={`${p.at.id}-qty`} label="Shares" value={o.qty()} show={count} read={whole} step={o.i().lot} set={o.setQty} />
        <Show when={o.priced()} fallback={<Show when={o.type() === 'market'}><div class="field"><span>Price</span><span class="box fixed num">Market</span></div></Show>}><Box id={`${p.at.id}-px`} label="Price" value={o.price()} show={px} read={money} step={o.i().tick} set={o.setPrice} /></Show>
        <Show when={o.waits()}><Box id={`${p.at.id}-trigger`} label="Trigger" value={o.trigger()} show={px} read={money} step={o.i().tick} set={o.setTrigger} /></Show>
      </div>
      <div class="pair small"><div class="keys"><For each={[50, 100, 250, 500]}>{(n) => <button type="button" onClick={() => o.setQty(n)}>{n}</button>}</For></div><Show when={o.priced()}><div class="keys"><For each={['bid', 'ask', 'last'] as const}>{(k) => <button type="button" onClick={() => { const v = o.quote()?.[k]; if (v) o.setPrice(v); }}>{k[0]!.toUpperCase() + k.slice(1)}</button>}</For></div></Show></div>
      <dl><div><dt>Margin</dt><dd class="num">₹{px(o.needs()?.needs ?? 0)}</dd></div><div><dt>Charges</dt><dd class="num">₹{px(o.needs()?.charges.total ?? 0)}</dd></div><div><dt>Free</dt><dd class="num">₹{px(o.needs()?.free ?? 0)}</dd></div><div><dt>Value</dt><dd class="num">₹{px(o.qty() * o.judged())}</dd></div></dl>
      <p class="says" classList={{ good: o.says()?.good === true, bad: o.says()?.good === false }} role="status">{o.says()?.says ?? ''}</p>
      <button ref={send} class="send" data-side={o.side() === 'buy' ? 'B' : 'S'}><span>{o.words()}</span><kbd>Enter</kbd></button>
    </form>
  );
}
