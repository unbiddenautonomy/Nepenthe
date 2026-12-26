/** The plain ticket: what to buy or sell, how, and what it needs, before anything is sent. Brackets, sizes by risk and cautions come later. */
import { createEffect, createMemo, createSignal, For, on, Show, untrack, type JSX } from 'solid-js';
import type { MarginQuote, OrderRequest, OrderType, Product, Side } from '../contract/broker.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { count, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';

const TYPES = { Market: 'market', Limit: 'limit', SL: 'stop limit', 'SL-M': 'stop' } as const satisfies Record<string, OrderType>, PRODUCTS = { Intraday: 'intraday', Delivery: 'delivery' } as const satisfies Record<string, Product>;
const keyOf = <T extends string>(of: Record<T, string>, v: string): T => (Object.keys(of) as T[]).find((k) => of[k] === v)!;

/** A number that is typed, stepped with its two buttons, or stepped with the arrow keys. */
function Box(p: { id: string; label: string; value: number; show: (n: number) => string; read: (text: string) => number | undefined; step: number; set: (n: number) => void }): JSX.Element {
  const by = (way: number) => p.set(Math.max(p.step, (way > 0 ? Math.floor(p.value / p.step) : Math.ceil(p.value / p.step)) * p.step + way * p.step));
  return (
    <div class="field"><label for={p.id}>{p.label}</label><span class="box"><button tabindex="-1" aria-label={`Less, ${p.label.toLowerCase()}`} onClick={() => by(-1)}><Icon of="minus" /></button>
      <input id={p.id} inputmode="decimal" autocomplete="off" value={p.show(p.value)} onFocus={(e) => e.currentTarget.select()} onInput={(e) => { const n = p.read(e.currentTarget.value.replaceAll(',', '')); if (n !== undefined) p.set(n); }} onChange={(e) => { e.currentTarget.value = p.show(p.value); }}
        onKeyDown={(e) => { const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); by(e.shiftKey ? way * 10 : way); e.currentTarget.value = p.show(p.value); } }} />
      <button tabindex="-1" aria-label={`More, ${p.label.toLowerCase()}`} onClick={() => by(1)}><Icon of="plus" /></button></span></div>
  );
}

export function Ticket(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), quote = createMemo(() => at.quoteOf(p.at.name())), i = () => at.instrument(p.at.name());
  const [side, setSide] = createSignal<Side>('buy'), [product, setProduct] = createSignal<Product>('intraday'), [type, setType] = createSignal<OrderType>('market'), [qty, setQty] = createSignal(100), [price, setPrice] = createSignal(0), [trigger, setTrigger] = createSignal(0), [now, setNow] = createSignal(false);
  const [needs, setNeeds] = createSignal<MarginQuote>(), [answer, setAnswer] = createSignal<{ good: boolean; says: string }>();
  let send!: HTMLButtonElement;
  const last = () => quote()()?.last ?? i().previousClose, snap = (n: number) => Math.round(n / i().tick) * i().tick, priced = () => type() === 'limit' || type() === 'stop limit', waits = () => type() === 'stop' || type() === 'stop limit';
  /** Prices to begin from: a limit where the order would rest, and a stop half a percent beyond the last price. */
  const suggest = () => { const way = side() === 'buy' ? 1 : -1, q = quote()(), stop = snap(last() * (1 + way * 0.005)); setTrigger(stop); setPrice(type() === 'stop limit' ? stop + way * 2 * i().tick : (side() === 'buy' ? q?.bid : q?.ask) || last()); };
  createEffect(on(p.at.name, () => { setAnswer(undefined); suggest(); }));
  createEffect(on(at.draft, (d) => { if (!d) return; setSide(d.side); setType(d.type); if (d.qty) setQty(d.qty); if (d.product) setProduct(d.product); setNow(d.validity === 'now'); suggest(); if (d.price) setPrice(d.price); if (d.trigger) setTrigger(d.trigger); setAnswer(undefined); queueMicrotask(() => send.focus({ preventScroll: true })); }));

  const order = createMemo((): OrderRequest => ({ instrument: p.at.name(), side: side(), product: product(), type: type(), qty: qty(), validity: now() ? 'now' : 'day', ...(priced() ? { price: price() } : {}), ...(waits() ? { trigger: trigger() } : {}) }));
  // What it needs is asked again when the order changes, when the account does, and as the price moves.
  let asked = 0;
  createEffect(() => { const o = order(); at.account(); quote()()?.last; if (!p.at.shown()) return; const mine = ++asked; void at.broker.margin([o]).then((m) => { if (mine === asked) setNeeds(m); }); });

  const words = () => `${side() === 'buy' ? 'Buy' : 'Sell'} ${count(qty())} ${type() === 'market' ? 'at market' : type() === 'stop' ? `past ${rupees(trigger() / 100)}` : `at ${rupees(price() / 100)}`}`;
  async function go(): Promise<void> {
    const o = untrack(order), text = `${words()}, ${named(o.instrument)}`, ack = await at.broker.place(o);
    setAnswer(ack.ok ? { good: true, says: `Sent: ${text}` } : { good: false, says: ack.refusal.says });
    if (ack.ok) at.say(`Sent: ${text}`);
  }
  const flip = (s: Side) => { setSide(s); suggest(); };
  p.at.tell((): Rows => ({ title: 'ticket', of: p.at.name(), heads: [{ name: 'Field', as: 'text' }, { name: 'Value', as: 'text' }], rows: [['Name', named(p.at.name())], ['Side', side()], ['Product', product()], ['Type', type()], ['Shares', count(qty())], ...(priced() ? [['Price', rupees(price() / 100)]] : []), ...(waits() ? [['Trigger', rupees(trigger() / 100)]] : []), ['Margin needed', rupees((needs()?.needs ?? 0) / 100)], ['Charges', rupees((needs()?.charges.total ?? 0) / 100)]] }));
  const money = (text: string) => { const n = Number(text); return Number.isFinite(n) && n > 0 && text.trim() ? Math.round(n * 100) : undefined; }, whole = (text: string) => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : undefined);
  return (
    <form class="form scroll" onSubmit={(e) => { e.preventDefault(); void go(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as Element).matches('input')) { e.preventDefault(); void go(); } }}>
      <div class="sides" role="radiogroup" aria-label="Side"><For each={['buy', 'sell'] as const}>{(s) => <button type="button" role="radio" aria-checked={side() === s} data-side={s === 'buy' ? 'B' : 'S'} onClick={() => flip(s)}><kbd>{s === 'buy' ? 'B' : 'S'}</kbd>{s === 'buy' ? 'Buy' : 'Sell'}</button>}</For></div>
      <div class="pair"><Choice label="Product" of={Object.keys(PRODUCTS) as (keyof typeof PRODUCTS)[]} at={keyOf(PRODUCTS, product())} pick={(k) => setProduct(PRODUCTS[k])} /><Choice label="Type" of={Object.keys(TYPES) as (keyof typeof TYPES)[]} at={keyOf(TYPES, type())} pick={(k) => { setType(TYPES[k]); suggest(); }} /></div>
      <div class="pair">
        <Box id={`${p.at.id}-qty`} label="Shares" value={qty()} show={count} read={whole} step={i().lot} set={setQty} />
        <Show when={priced()} fallback={<Show when={type() === 'market'}><div class="field"><span>Price</span><span class="box fixed num">Market</span></div></Show>}><Box id={`${p.at.id}-px`} label="Price" value={price()} show={(n) => rupees(n / 100)} read={money} step={i().tick} set={setPrice} /></Show>
        <Show when={waits()}><Box id={`${p.at.id}-trigger`} label="Trigger" value={trigger()} show={(n) => rupees(n / 100)} read={money} step={i().tick} set={setTrigger} /></Show>
      </div>
      <div class="pair small"><div class="keys"><For each={[50, 100, 250, 500]}>{(n) => <button type="button" onClick={() => setQty(n)}>{n}</button>}</For></div><Show when={priced()}><div class="keys"><For each={['bid', 'ask', 'last'] as const}>{(k) => <button type="button" onClick={() => { const v = quote()()?.[k]; if (v) setPrice(v); }}>{k[0]!.toUpperCase() + k.slice(1)}</button>}</For></div></Show></div>
      <dl><div><dt>Margin</dt><dd class="num">₹{rupees((needs()?.needs ?? 0) / 100)}</dd></div><div><dt>Charges</dt><dd class="num">₹{rupees((needs()?.charges.total ?? 0) / 100)}</dd></div><div><dt>Free</dt><dd class="num">₹{rupees((needs()?.free ?? 0) / 100)}</dd></div><div><dt>Value</dt><dd class="num">₹{rupees(qty() * (priced() ? price() : type() === 'stop' ? trigger() : last()) / 100)}</dd></div></dl>
      <p class="says" classList={{ good: answer()?.good === true, bad: answer()?.good === false || (!answer() && !!needs()?.refusal) }} role="status">{answer()?.says ?? needs()?.refusal?.says ?? ''}</p>
      <button ref={send} class="send" data-side={side() === 'buy' ? 'B' : 'S'}><span>{words()}</span><kbd>Enter</kbd></button>
    </form>
  );
}
