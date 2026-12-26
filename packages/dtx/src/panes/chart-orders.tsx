/** The visitor's own part of a chart: what they hold, what is working, and the order still on the ticket. Each is a line at its price, and an order moves with its line. */
import { createEffect, createMemo, createSignal, onCleanup, type Accessor, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { Level, type LevelLook } from '../chart/level.ts';
import type { Inks } from '../chart/theme.ts';
import type { ChartView } from '../chart/view.ts';
import type { Order } from '../contract/broker.ts';
import { useShell } from '../shell/state.ts';
import { OrderChip } from '../ui/chip.tsx';
import { Change, count, rupees } from '../ui/figures.tsx';
import { LIVE } from './blotter.tsx';

/** `price` is in rupees, as the chart has it. */
interface Mark { key: string; kind: 'held' | 'working' | 'draft'; side: 'buy' | 'sell'; price: number; tag: () => JSX.Element; label: string; move?: (price: number, done: boolean) => void }
/** An order that waits for its trigger stands there. After that it stands at its limit. */
const waits = (o: Order): boolean => o.state === 'waiting' || (o.state === 'sent' && o.request.trigger !== undefined);
const placeOf = (o: Order): number | undefined => (waits(o) ? o.request.trigger : o.request.price);

export function rideOn(view: ChartView, inks: Accessor<Inks>, name: Accessor<string>, here: Accessor<boolean>): void {
  const at = useShell(), [moved, setMoved] = createSignal<Record<string, number>>({}), forget = (key: string) => setMoved(({ [key]: _, ...rest }) => rest), paise = (n: number) => Math.round(n * 100);

  async function change(o: Order, price: number): Promise<void> {
    const key = `order ${o.id}`, now = placeOf(o)!, to = paise(price), { request: r } = o;
    if (to === now) { forget(key); return; }
    // A stop with a limit moves as one, and keeps the gap between the two.
    const ack = await at.broker.change(o.id, waits(o) ? { trigger: to, ...(r.price === undefined ? {} : { price: r.price + to - now }) } : { price: to });
    if (!ack.ok) at.say(ack.refusal.says); else at.say(`Moved to ${rupees(price)}`);
    forget(key);
  }
  const marks = createMemo((): Mark[] => {
    if (!here()) return [];
    const id = name(), { positions, orders } = at.account(), hand = moved(), out: Mark[] = [];
    for (const x of positions) if (x.instrument === id && x.qty) { const { product } = x, now = () => at.account().positions.find((y) => y.instrument === id && y.product === product) ?? x; out.push({ key: `held ${product}`, kind: 'held', side: x.qty > 0 ? 'buy' : 'sell', price: x.average / 100, label: 'What you hold', tag: () => <span class="chip held"><b>{now().qty > 0 ? 'Long' : 'Short'} {count(Math.abs(now().qty))}</b><span>{rupees(now().average / 100)}</span><Change of={now().open / 100} show={(n) => `₹${rupees(n)}`} /></span> }); }
    for (const o of orders) {
      const px = placeOf(o), key = `order ${o.id}`;
      if (o.request.instrument !== id || !LIVE.has(o.state) || px === undefined) continue;
      const now = () => at.account().orders.find((y) => y.id === o.id) ?? o;
      out.push({ key, kind: 'working', side: o.request.side, price: hand[key] ?? px / 100, label: `${o.request.side === 'buy' ? 'Buy' : 'Sell'} ${o.left}, an order’s price`, move: (price, done) => { setMoved((all) => ({ ...all, [key]: price })); if (done) void change(now(), price); },
        tag: () => <OrderChip order={{ id: o.id, side: o.request.side === 'buy' ? 'B' : 'S', qty: now().left, type: waits(now()) ? (o.request.price === undefined ? 'Stop' : 'Stop limit') : 'Limit', price: moved()[key] ?? (placeOf(now()) ?? px) / 100 }} drop={() => void at.broker.cancel(o.id).then((a) => { if (!a.ok) at.say(a.refusal.says); })} /> });
    }
    const draft = at.writing();
    if (draft?.order.instrument === id) for (const which of ['trigger', 'price'] as const) {
      const px = draft.order[which], now = () => at.writing()?.order ?? draft.order;
      if (px) out.push({ key: `draft ${which}`, kind: 'draft', side: draft.order.side, price: px / 100, label: `The ${which} of the order you are writing`, move: (price) => { at.writing()?.move({ [which]: paise(price) }); }, tag: () => <span class="chip draft" data-side={now().side === 'buy' ? 'B' : 'S'}><b>{now().side === 'buy' ? 'Buy' : 'Sell'} {count(now().qty ?? 0)}</b><span>{which === 'trigger' ? 'Trigger' : 'Limit'} {rupees((now()[which] ?? px) / 100)}</span><em>not sent</em></span> });
    }
    return out;
  });

  const drawn = new Map<string, { level: Level; clear: () => void }>(), drop = (key: string) => { const d = drawn.get(key)!; drawn.delete(key); view.anchor.detachPrimitive(d.level); d.clear(); };
  createEffect(() => {
    const all = marks(), i = inks(), tick = at.instrument(name()).tick / 100;
    for (const key of [...drawn.keys()]) if (!all.some((m) => m.key === key)) drop(key);
    for (const m of all) {
      const look: LevelLook = m.kind === 'held' ? { colour: i.soft, onColour: i.panel } : { colour: m.kind === 'draft' ? i.accent : m.side === 'buy' ? i.up : i.down, onColour: m.kind === 'draft' ? i.onAccent : i.panel, dash: m.kind === 'draft' ? [2, 3] : [5, 4] }, known = drawn.get(m.key);
      if (known) { known.level.set(m.price, look); continue; }
      const el = document.createElement('div'), { key } = m;
      el.className = 'level';
      el.dataset['kind'] = m.kind;
      if (m.move) el.ariaLabel = m.label;
      const clear = render(m.tag, el), level = new Level(m.price, look, el, tick, m.move && ((price, done) => { marks().find((x) => x.key === key)?.move?.(price, done); }));
      view.anchor.attachPrimitive(level);
      drawn.set(key, { level, clear });
    }
  });
  // An arrow for each trade of theirs, on the bar it happened in.
  const fills = createMemo(() => at.account().fills.filter((f) => f.instrument === name()), undefined, { equals: (a, b) => a.length === b.length && a[0] === b[0] });
  createEffect(() => { view.mark(fills().map(({ time, side }) => ({ time, side }))); });
  onCleanup(() => { for (const { clear } of drawn.values()) clear(); });
}
