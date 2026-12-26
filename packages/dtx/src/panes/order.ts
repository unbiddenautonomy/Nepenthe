/** The order being written. The laptop's ticket and the phone's are two faces of this, and so is its line on a chart. */
import { createEffect, createMemo, createSignal, on, onCleanup, untrack, type Accessor } from 'solid-js';
import type { MarginQuote, OrderRequest, OrderType, Product, Side } from '../contract/broker.ts';
import { useShell } from '../shell/state.ts';
import { count, rupees } from '../ui/figures.tsx';
import { named } from '../ui/mark.ts';

export const TYPES = { Market: 'market', Limit: 'limit', SL: 'stop limit', 'SL-M': 'stop' } as const satisfies Record<string, OrderType>, PRODUCTS = { Intraday: 'intraday', Delivery: 'delivery' } as const satisfies Record<string, Product>, LASTS = { Day: 'day', Now: 'now' } as const satisfies Record<string, OrderRequest['validity']>;
export const keyOf = <T extends string>(of: Record<T, string>, v: string): T => (Object.keys(of) as T[]).find((k) => of[k] === v)!;

/** `written` runs each time an order from elsewhere has been put on the ticket. */
export function createOrder(name: Accessor<string>, shown: Accessor<boolean>, written?: () => void) {
  const at = useShell(), quote = createMemo(() => at.quoteOf(name())), i = () => at.instrument(name());
  const [side, setSide] = createSignal<Side>('buy'), [product, setProduct] = createSignal<Product>('intraday'), [type, setType] = createSignal<OrderType>('market'), [qty, setQty] = createSignal(100), [price, setPrice] = createSignal(0), [trigger, setTrigger] = createSignal(0), [validity, setValidity] = createSignal<OrderRequest['validity']>('day');
  const [needs, setNeeds] = createSignal<MarginQuote>(), [answer, setAnswer] = createSignal<{ good: boolean; says: string }>(), [sent, setSent] = createSignal<OrderRequest>();
  const last = () => quote()()?.last ?? i().previousClose, snap = (n: number) => Math.round(n / i().tick) * i().tick, priced = () => type() === 'limit' || type() === 'stop limit', waits = () => type() === 'stop' || type() === 'stop limit';
  /** Prices to begin from: a limit where the order would rest, and a stop half a percent beyond the last price. */
  const suggest = () => { const way = side() === 'buy' ? 1 : -1, q = quote()(), stop = snap(last() * (1 + way * 0.005)); setTrigger(stop); setPrice(type() === 'stop limit' ? stop + way * 2 * i().tick : (side() === 'buy' ? q?.bid : q?.ask) || last()); };
  createEffect(on(name, () => { setAnswer(undefined); suggest(); }));
  createEffect(on(at.draft, (d) => { if (!d) return; setSide(d.side); setType(d.type); if (d.qty) setQty(d.qty); if (d.product) setProduct(d.product); setValidity(d.validity ?? 'day'); suggest(); if (d.price) setPrice(d.price); if (d.trigger) setTrigger(d.trigger); setAnswer(undefined); written?.(); }));

  const order = createMemo((): OrderRequest => ({ instrument: name(), side: side(), product: product(), type: type(), qty: qty(), validity: validity(), ...(priced() ? { price: price() } : {}), ...(waits() ? { trigger: trigger() } : {}) }));
  // What it needs is asked again when the order changes, when the account does, and as the price moves.
  let asked = 0;
  createEffect(() => { const o = order(); at.account(); quote()()?.last; if (!shown()) return; const mine = ++asked; void at.broker.margin([o]).then((m) => { if (mine === asked) setNeeds(m); }); });

  // Its price stands on every chart of the name while the ticket is open, and may be moved from there. An order at market has none, and one that has been sent stands there as itself.
  createEffect(() => { const o = order(), there = shown() && o.type !== 'market' && o !== sent(); if (!there) return; at.setWriting({ order: o, move: (to) => { if (to.price) setPrice(to.price); if (to.trigger) setTrigger(to.trigger); } }); onCleanup(() => at.setWriting(undefined)); });

  const words = () => `${side() === 'buy' ? 'Buy' : 'Sell'} ${count(qty())} ${type() === 'market' ? 'at market' : type() === 'stop' ? `past ${rupees(trigger() / 100)}` : `at ${rupees(price() / 100)}`}`;
  /** Sends it, and says whether the broker took it. */
  async function send(): Promise<boolean> {
    const o = untrack(order), text = `${words()}, ${named(o.instrument)}`, ack = await at.broker.place(o);
    setAnswer(ack.ok ? { good: true, says: `Sent: ${text}` } : { good: false, says: ack.refusal.says });
    if (ack.ok) { setSent(o); at.say(`Sent: ${text}`); }
    return ack.ok;
  }
  return {
    i, quote: () => quote()(), last, side, product, type, qty, price, trigger, validity, priced, waits, needs, words, send, setQty, setPrice, setTrigger, setProduct, setValidity, suggest,
    turn: (to: Side) => { setSide(to); suggest(); }, setType: (to: OrderType) => { setType(to); suggest(); },
    /** The price it is judged by, in paise. */
    judged: () => (priced() ? price() : type() === 'stop' ? trigger() : last()),
    /** The broker's answer to the last one sent, or what would stop this one. */
    says: (): { good: boolean; says: string } | undefined => { const n = needs()?.refusal; return answer() ?? (n && { good: false, says: n.says }); },
  };
}
export type OrderInHand = ReturnType<typeof createOrder>;
/** What a hand types, as paise or as a whole number, or nothing when it is neither. */
export const money = (text: string): number | undefined => { const n = Number(text); return Number.isFinite(n) && n > 0 && text.trim() ? Math.round(n * 100) : undefined; }, whole = (text: string): number | undefined => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : undefined);
