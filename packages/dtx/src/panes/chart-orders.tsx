/** The visitor's own part of a chart: what they hold, what is working, and the order still on the ticket. Each is a line at its price, and an order moves with its line. */
import { createEffect, createMemo, createSignal, For, onCleanup, Show, type Accessor, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { Level, type LevelLook } from '../chart/level.ts';
import type { Inks } from '../chart/theme.ts';
import type { ChartView } from '../chart/view.ts';
import type { Order, Position } from '../contract/broker.ts';
import type { Paise } from '../contract/feed.ts';
import { wayTo } from '../desk/alerts.ts';
import { useShell } from '../shell/state.ts';
import { Change, count, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Panel } from '../ui/menu.tsx';
import { named } from '../ui/mark.ts';
import { alertAt } from './alerts.tsx';
import { LIVE } from './blotter.tsx';
import { LiveChip, moveOrder, placeOf } from './parts.tsx';

/** `price` is in rupees, as the chart has it. */
interface Mark { key: string; kind: 'held' | 'working' | 'draft' | 'alert'; side: 'buy' | 'sell'; price: number; tag: () => JSX.Element; label: string; move?: (price: number, done: boolean) => void }
const DRAFTS = { trigger: 'Trigger', price: 'Limit', stop: 'Stop', target: 'Target' } as const;

export function rideOn(view: ChartView, inks: Accessor<Inks>, name: Accessor<string>, here: Accessor<boolean>): void {
  const at = useShell(), [moved, setMoved] = createSignal<Record<string, number>>({}), forget = (key: string) => setMoved(({ [key]: _, ...rest }) => rest), paise = (n: number) => Math.round(n * 100);

  async function change(o: Order, price: number): Promise<void> {
    await moveOrder(at, o, paise(price));
    forget(`order ${o.id}`);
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
        tag: () => <LiveChip order={now()} price={moved()[key] === undefined ? undefined : paise(moved()[key]!)} /> });
    }
    const draft = at.writing();
    if (draft?.order.instrument === id) for (const which of ['trigger', 'price', 'stop', 'target'] as const) {
      const now = () => at.writing()?.order ?? draft.order, put = (o: typeof draft.order) => (which === 'stop' || which === 'target' ? o.exits?.[which] : o[which]), px = put(draft.order), begins = which === 'trigger' || which === 'price';
      if (px) out.push({ key: `draft ${which}`, kind: 'draft', side: draft.order.side, price: px / 100, label: `The ${which} of the order you are writing`, move: (price) => { at.writing()?.move({ [which]: paise(price) }); }, tag: () => <span class="chip draft" data-side={now().side === 'buy' ? 'B' : 'S'}><Show when={begins} fallback={<b>{DRAFTS[which]}</b>}><b>{now().side === 'buy' ? 'Buy' : 'Sell'} {count(now().qty ?? 0)}</b></Show><span>{begins ? `${DRAFTS[which]} ` : ''}{rupees((put(now()) ?? px) / 100)}</span><em>not sent</em></span> });
    }
    for (const a of at.arranged().alerts) {
      const { on, key } = a;
      if (on.of !== 'price' || on.id !== id || a.rests) continue;
      const mark = `alert ${key}`, now = () => { const a = at.arranged().alerts.find((x) => x.key === key); return moved()[mark] ?? (a?.on.of === 'price' ? a.on.px : on.px) / 100; };
      out.push({ key: mark, kind: 'alert', side: 'buy', price: hand[mark] ?? on.px / 100, label: 'An alert’s price', tag: () => <span class="chip alerts"><Icon of="bell" /><span>{rupees(now())}</span><button aria-label="Take this alert away" onClick={() => at.realert('took an alert away', key, undefined)}>×</button></span>,
        move: (price, done) => {
          setMoved((all) => ({ ...all, [mark]: price }));
          if (!done) return;
          const px = paise(price);
          void at.lastOf(id).then((last) => { const way = wayTo(px, last); if (way) at.realert('moved an alert', key, { on: { of: 'price', id, px, way } }); else at.say(`${named(id)} trades there now, so the alert stays where it was`); forget(mark); });
        } });
    }
    return out;
  });

  const drawn = new Map<string, { level: Level; clear: () => void }>(), drop = (key: string) => { const d = drawn.get(key)!; drawn.delete(key); view.anchor.detachPrimitive(d.level); d.clear(); };
  createEffect(() => {
    const all = marks(), i = inks(), tick = at.instrument(name()).tick / 100;
    for (const key of [...drawn.keys()]) if (!all.some((m) => m.key === key)) drop(key);
    for (const m of all) {
      const look: LevelLook = m.kind === 'held' ? { colour: i.soft, onColour: i.panel } : m.kind === 'alert' ? { colour: i.accent, onColour: i.onAccent, dash: [1, 4] } : { colour: m.kind === 'draft' ? i.accent : m.side === 'buy' ? i.up : i.down, onColour: m.kind === 'draft' ? i.onAccent : i.panel, dash: m.kind === 'draft' ? [2, 3] : [5, 4] }, known = drawn.get(m.key);
      if (known) { known.level.set(m.price, look); continue; }
      const el = document.createElement('div'), { key } = m;
      el.className = 'level';
      el.dataset['kind'] = m.kind;
      if (m.move) el.ariaLabel = m.label;
      const clear = render(m.tag, el), level = new Level(m.price, look, el, tick, m.move && ((price, done) => { marks().find((x) => x.key === key)?.move?.(price, done); }));
      level.within = (from, to) => view.span(from, to);
      view.anchor.attachPrimitive(level);
      drawn.set(key, { level, clear });
    }
  });
  // An arrow for each trade of theirs, on the bar it happened in.
  const fills = createMemo(() => at.account().fills.filter((f) => f.instrument === name()), undefined, { equals: (a, b) => a.length === b.length && a[0] === b[0] });
  createEffect(() => { view.mark(fills().map(({ time, side }) => ({ time, side }))); });
  onCleanup(() => { for (const { clear } of drawn.values()) clear(); });
}

/** A plus sign that goes with the pointer beside the price scale, and what can be done at the price it is on. */
export function AtPrice(p: { name: string; aim: { y: number; price: Paise } | undefined; open: (yes: boolean) => void }): JSX.Element {
  const at = useShell(), [on, setOn] = createSignal<{ y: number; price: Paise }>(), quote = at.quoteOf(p.name), last = () => quote()?.last ?? at.instrument(p.name).previousClose, held = () => at.account().positions.filter((x) => x.instrument === p.name && x.qty);
  let from!: HTMLButtonElement;
  const show = (to: { y: number; price: Paise } | undefined) => { setOn(to); p.open(!!to); }, close = () => show(undefined), px = () => rupees(on()!.price / 100);
  const write = (side: 'buy' | 'sell') => { const { price } = on()!, stop = (price - last()) * (side === 'buy' ? 1 : -1) > 0; close(); void at.strike({ instrument: p.name, side, ...(stop ? { type: 'stop' as const, trigger: price } : { type: 'limit' as const, price }) }); };
  const protect = async (x: Position) => { const { price } = on()!, leg = (price - last()) * x.qty > 0 ? 'target' as const : 'stop' as const; close(); const done = await at.broker.protect(x.instrument, x.product, { ...x.exits, [leg]: price }); at.say(done.ok ? `The ${leg} stands at ${rupees(price / 100)}` : done.refusal.says); };
  const way = (side: 'buy' | 'sell') => ((on()!.price - last()) * (side === 'buy' ? 1 : -1) > 0 ? 'stop' : 'limit');
  return (
    <Show when={on() ?? p.aim}>{(a) => <>
      <button ref={from} class="at-this" style={{ top: `${a().y}px` }} tabindex="-1" aria-label={`Orders and alerts at ${rupees(a().price / 100)}`} aria-haspopup="menu" aria-expanded={!!on()} onClick={() => show(on() ? undefined : { ...a() })}><Icon of="plus" /></button>
      <Show when={on()}><Panel from={from} label={`At ${px()}`} menu close={close}><div class="listmenu">
        <For each={['buy', 'sell'] as const}>{(side) => <button class="pick" role="menuitem" onClick={() => write(side)}><span class={side === 'buy' ? 'up' : 'down'}>{side === 'buy' ? 'Buy' : 'Sell'}</span> {way(side)}<small class="num">{px()}</small></button>}</For>
        <button class="pick" role="menuitem" onClick={() => { const { price } = on()!; close(); void alertAt(at, p.name, price); }}>Tell me when it trades here<small class="num">{px()}</small></button>
        <For each={held()}>{(x) => <button class="pick" role="menuitem" onClick={() => void protect(x)}>{(on()!.price - last()) * x.qty > 0 ? 'Take the profit here' : 'Put the stop here'}<small>{x.product === 'intraday' ? 'Intraday' : 'Delivery'}</small></button>}</For>
      </div></Panel></Show>
    </>}</Show>
  );
}
