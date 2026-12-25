/** What one phone is showing, and the few orders a visitor can move about on it. Nothing here trades. */
import { createMemo, createSignal } from 'solid-js';
import { count, rupees } from '../../src/ui/figures.tsx';
import { NAME, positions } from '../trade/sample.ts';
import { LENSES, type LensName } from './lenses.ts';
import { company, snap } from './sample.ts';

export type Tab = 'Markets' | 'Chart' | 'Positions' | 'Play';
export const PAGES = ['Chart', 'Depth', 'Ladder', 'Options', 'News', 'About'] as const;
export type Page = (typeof PAGES)[number];
export type Sheet = 'ticket' | 'lenses' | 'evidence' | 'day' | 'assistant';
export type Side = 'Buy' | 'Sell';
export interface Order { id: number; of: string; side: Side; qty: number; type: 'Limit' | 'Stop' | 'Target'; price: number }
export interface Holding { of: string; product: string; qty: number; average: number; cost: number }
export interface Start { tab: Tab; page?: Page; lens?: LensName; sheet?: Sheet; still?: boolean }

export function pocket(start: Start) {
  const [tab, setTab] = createSignal(start.tab), [page, setPage] = createSignal<Page>(start.page ?? 'Chart'), [sheet, setSheet] = createSignal<Sheet | undefined>(start.sheet);
  const [id, setId] = createSignal(NAME), [lens, setLens] = createSignal<LensName>(start.lens ?? 'Price'), [paused, setPaused] = createSignal(false);
  const [holdings, setHoldings] = createSignal<Holding[]>(positions.map((p) => ({ of: p.id, product: p.product, qty: p.qty, average: p.average, cost: p.cost })));
  const [orders, setOrders] = createSignal<Order[]>(positions.flatMap((p, i): Order[] => (p.stop ? [{ id: i * 2 + 1, of: p.id, side: p.qty > 0 ? 'Sell' : 'Buy', qty: Math.abs(p.qty), type: 'Stop', price: p.stop }, { id: i * 2 + 2, of: p.id, side: p.qty > 0 ? 'Sell' : 'Buy', qty: Math.abs(p.qty), type: 'Target', price: p.target }] : [])));
  const [said, setSaid] = createSignal([{ at: '09:36', text: 'Bank deposits grow faster than loans. HDFCBANK™ slipped 0.4% in three minutes.' }, { at: '10:42', text: 'RELIANCE™ raised its growth guidance. Four minutes later it was up 0.7%.' }, { at: '10:46', text: 'Bought 200 RELIANCE™, with ₹940 at risk.' }]);
  const now = createMemo(() => company(id())), held = () => holdings().find((h) => h.of === id());

  // The order being written. Its line on the chart and its fields on the ticket are the same numbers.
  const [side, setSide] = createSignal<Side>('Buy'), [qty, setQty] = createSignal(100), [price, setPrice] = createSignal(1384.5), [type, setType] = createSignal<'Limit' | 'Market'>('Limit'), [product, setProduct] = createSignal<'Intraday' | 'Delivery'>('Intraday');
  const [stopAway, setStopAway] = createSignal(0.0058);
  const at = () => (type() === 'Market' ? (side() === 'Buy' ? now().asks[0]!.price : now().bids[0]!.price) : price()), way = () => (side() === 'Buy' ? 1 : -1), stop = () => snap(at() * (1 - way() * stopAway()), now().tick);
  const write = (s: Side, px?: number) => { const { last, tick } = now(); setSide(s); setType('Limit'); setPrice(px ?? snap(last * (1 - (s === 'Buy' ? 1 : -1) * 0.0014), tick)); setSheet('ticket'); };
  if (start.sheet === 'ticket') write('Buy', 1384.5);

  const say = (text: string) => setSaid((all) => [...all, { at: '11:02', text }]);
  function send(): void {
    const c = now(), { last } = c, fills = type() === 'Market' || way() * (price() - last) >= 0, name = `${c.id}™`;
    if (fills) {
      setHoldings((all) => {
        const mine = all.find((h) => h.of === c.id), add = way() * qty();
        if (!mine) return [...all, { of: c.id, product: product(), qty: add, average: at(), cost: 0 }];
        const next = mine.qty + add, grows = Math.sign(mine.qty) === way();
        return all.flatMap((h) => (h !== mine ? [h] : next ? [{ ...h, qty: next, average: grows ? (h.average * h.qty + at() * add) / next : h.average }] : []));
      });
      if (!held()) setOrders((all) => all.filter((o) => o.of !== c.id));
      say(`${side() === 'Buy' ? 'Bought' : 'Sold'} ${count(qty())} ${name} at ${rupees(at())}.`);
    } else {
      setOrders((all) => [...all, { id: 1 + Math.max(0, ...all.map((o) => o.id)), of: c.id, side: side(), qty: qty(), type: 'Limit', price: price() }]);
      say(`Your order to ${side().toLowerCase()} ${count(qty())} ${name} at ${rupees(price())} is waiting in the book.`);
    }
    setSheet(undefined);
  }
  /** Writes the order that closes a holding. The visitor still sends it. */
  const exit = (name: string) => { setId(name); setTab('Chart'); setPage('Chart'); const h = held(); if (!h) return; write(h.qty > 0 ? 'Sell' : 'Buy'); setQty(Math.abs(h.qty)); setType('Market'); };
  return {
    exit, tab, setTab, page, setPage, sheet, setSheet, id, lens, setLens, paused, setPaused, holdings, orders, said, now, held, side, setSide, qty, setQty, price, setPrice, type, setType, product, setProduct, at, stop, stopAway, setStopAway, write, send, say, still: !!start.still,
    open: (name: string) => { setId(name); setTab('Chart'); setPage('Chart'); },
    turn: (by: 1 | -1) => setLens((l) => LENSES[(LENSES.indexOf(l) + by + LENSES.length) % LENSES.length]!),
    moveOrder: (order: number, to: number) => { if (order === 0) setPrice(to); else setOrders((all) => all.map((o) => (o.id === order ? { ...o, price: to } : o))); },
    drop: (order: number) => setOrders((all) => all.filter((o) => o.id !== order)),
  };
}
export type Pocket = ReturnType<typeof pocket>;
