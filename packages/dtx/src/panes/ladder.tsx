/** The ladder: every price as a row, with what waits there, what is yours, and what has traded. A press on a side writes an order at that price. */
import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, type Accessor, type JSX } from 'solid-js';
import type { Order, OrderRequest, Side } from '../contract/broker.ts';
import type { Level, Paise, Print } from '../contract/feed.ts';
import type { Rows } from '../desk/table.ts';
import { TOO_FAST, useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { brief, count, Name, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Choice } from '../ui/pane.tsx';
import { LIVE } from './blotter.tsx';
import { BEAT, DEEP } from './book.ts';
import { whole } from './order.ts';
import { LiveChip, moveOrder, placeOf } from './parts.tsx';
import { Box } from './ticket.tsx';

/** Ticks to a row, and the least pixels a hand has to move before it is dragging. */
const STEPS = ['1', '5', '10'] as const, SLIP = 6;
const stepOf = (use: PaneUse): number => Number(STEPS.find((s) => s === use.choice()) ?? STEPS[0]);
const LEAST = 6;

interface Standing { bids: readonly Level[]; asks: readonly Level[]; last: Paise; traded: ReadonlyMap<Paise, number> }
/** The book of one name, and every share that traded today by its price. */
function createStanding(name: Accessor<string>, shown: Accessor<boolean>): Accessor<Standing | undefined> {
  const at = useShell(), [now, setNow] = createSignal<Standing>();
  createEffect(() => {
    const id = name();
    setNow(undefined);
    if (!shown() || at.instrument(id).kind !== 'share') return;
    const traded = new Map<Paise, number>(), early: Print[] = [], quote = at.quoteOf(id), more = (all: readonly Print[]) => { for (const t of all) { traded.set(t.px, (traded.get(t.px) ?? 0) + t.qty); last = t.px; } };
    let bids: readonly Level[] = [], asks: readonly Level[] = [], last = 0, from: number | undefined, due: ReturnType<typeof setTimeout> | undefined, gone = false;
    const draw = () => { due = undefined; setNow({ bids, asks, last: last || (quote()?.last ?? at.instrument(id).previousClose), traded }); };
    const stop = at.feed.subscribe({ ids: [id], depth: DEEP, trades: true }, (updates) => {
      for (const u of updates) { if (u.kind === 'depth') ({ bids, asks } = u); else if (u.kind === 'trades') { if (from === undefined) early.push(...u.trades); else more(u.trades.filter((t) => t.time >= from!)); } }
      if (at.feed.clock().speed <= TOO_FAST) { clearTimeout(due); draw(); } else due ??= setTimeout(draw, BEAT);
    });
    void at.feed.traded(id).then(({ until, at: had }) => { if (gone) return; for (const [px, qty] of had) traded.set(px, qty); from = until; more(early.filter((t) => t.time >= until)); draw(); });
    onCleanup(() => { gone = true; stop(); clearTimeout(due); });
  });
  return now;
}

export function LadderTools(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), label = () => `₹${rupees(stepOf(p.at) * at.instrument(p.at.name()).tick / 100)}`, next = () => p.at.choose(STEPS[(STEPS.findIndex((s) => Number(s) === stepOf(p.at)) + 1) % STEPS.length]!);
  return <><button class="tool words" title="Rupees to a row. Press for the next" aria-label={`${label()} to a row. Press for the next`} onClick={next}><span class="num">{label()}</span></button>
    <button class="tool" title="Centre on the last price (C)" aria-label="Centre on the last price" onClick={() => document.getElementById(`ladder-${p.at.id}`)?.dispatchEvent(new Event('dtx:centre'))}><Icon of="target" /></button></>;
}

/** The order a press on a side of a price means. Beside the market it waits, across it it trades, and with Shift held it waits for the price to come. */
function meant(at: Shell, id: string, side: Side, px: Paise, last: Paise, stop: boolean): void {
  if (stop && (px - last) * (side === 'buy' ? 1 : -1) <= 0) { at.say(`A stop to ${side} goes ${side === 'buy' ? 'above' : 'below'} the last price`); return; }
  void at.strike({ instrument: id, side, ...(stop ? { type: 'stop' as const, trigger: px } : { type: 'limit' as const, price: px }) });
}

export function Ladder(p: { at: PaneUse; phone?: boolean }): JSX.Element {
  const at = useShell();
  return <Show when={at.instrument(p.at.name()).kind === 'share'} fallback={<p class="empty"><Name of={p.at.name()} /> is made from its members, and has no ladder of its own.</p>}><Rungs at={p.at} {...(p.phone ? { phone: true } : {})} /></Show>;
}
function Rungs(p: { at: PaneUse; phone?: boolean }): JSX.Element {
  const at = useShell(), standing = createStanding(p.at.name, p.at.shown), i = () => at.instrument(p.at.name()), step = createMemo(() => stepOf(p.at) * i().tick), [many, setMany] = createSignal(0), [high, setHigh] = createSignal(24), [middle, setMiddle] = createSignal<Paise>(), [cursor, setCursor] = createSignal<Paise>(), [carried, setCarried] = createSignal<{ order: Order; px: Paise }>();
  const quote = createMemo(() => at.quoteOf(p.at.name())), last = () => standing()?.last ?? quote()()?.last ?? i().previousClose, down = (px: Paise) => Math.floor(px / step()) * step(), up = (px: Paise) => Math.ceil(px / step()) * step();
  let list!: HTMLDivElement, over = false;
  const centre = () => batch(() => { setMiddle(down(last())); setCursor(undefined); }), top = () => (middle() ?? down(last())) + Math.floor(many() / 2) * step(), priceAt = (n: number): Paise => top() - n * step(), rowOf = (px: Paise) => Math.round((top() - px) / step());
  const roll = (by: number) => setMiddle((m) => Math.max(step(), (m ?? down(last())) + by * step()));
  createEffect(on([p.at.name, step], centre));
  // It follows the market in steps, and holds still while a hand is over it.
  createEffect(() => { const n = rowOf(down(last())); if (!many() || over || carried() || cursor() !== undefined) return; if (n < 3 || n > many() - 4) centre(); });

  /** Shares at each row. A buyer's price is taken down to its row and a seller's up, so a row never promises a better price than there is. */
  const sums = createMemo(() => {
    const now = standing(), sum = (levels: readonly Level[], to: (px: Paise) => Paise) => { const out = new Map<Paise, number>(); for (const l of levels) out.set(to(l.px), (out.get(to(l.px)) ?? 0) + l.qty); return out; };
    const bids = sum(now?.bids ?? [], down), asks = sum(now?.asks ?? [], up), traded = new Map<Paise, number>(), low = priceAt(many()), high = top() + step();
    for (const [px, qty] of now?.traded ?? []) if (px >= low && px < high) traded.set(down(px), (traded.get(down(px)) ?? 0) + qty);
    return { bids, asks, traded, most: Math.max(1, ...bids.values(), ...asks.values()), busiest: Math.max(1, ...traded.values()) };
  });
  const mine = createMemo(() => { const out = new Map<Paise, Order[]>(); for (const o of at.account().orders) { const px = o.request.instrument === p.at.name() && LIVE.has(o.state) ? placeOf(o) : undefined; if (px !== undefined) out.set(down(px), [...(out.get(down(px)) ?? []), o]); } return out; });
  const average = createMemo(() => { const x = at.account().positions.find((y) => y.instrument === p.at.name() && y.qty); return x && down(x.average); });
  const write = (side: Side, px: Paise, stop = false) => meant(at, p.at.name(), side, px, last(), stop);

  // The last row may be cut, so that the rows always reach the bottom.
  const measure = () => { const tall = list.querySelector<HTMLElement>('.row')?.offsetHeight; if (!tall) return; batch(() => { setHigh(tall); setMany(Math.max(LEAST, Math.ceil(list.clientHeight / tall))); }); };
  onMount(() => {
    const watch = new ResizeObserver(measure);
    setMany(LEAST);
    queueMicrotask(measure);
    watch.observe(list);
    list.addEventListener('dtx:centre', centre);
    const wheel = (e: WheelEvent) => { e.preventDefault(); roll(e.deltaY < 0 ? 2 : -2); };
    list.addEventListener('wheel', wheel, { passive: false });
    onCleanup(() => watch.disconnect());
  });
  createEffect(on(at.look, () => { queueMicrotask(measure); }, { defer: true }));

  // A finger on the rows moves them, and a hand on one of its own orders moves that.
  let from: { y: number; middle: Paise; order?: Order } | undefined, slid = false;
  const under = (y: number) => priceAt(Math.max(0, Math.min(many() - 1, Math.floor((y - list.getBoundingClientRect().top) / high()))));
  const press = (e: PointerEvent) => {
    slid = false;
    const chip = (e.target as Element).closest<HTMLElement>('.chip'), order = chip && !(e.target as Element).closest('button') ? at.account().orders.find((o) => o.id === Number(chip.dataset['order'])) : undefined;
    if (e.button || (!order && e.pointerType === 'mouse')) return;
    from = { y: e.clientY, middle: middle() ?? down(last()), ...(order ? { order } : {}) };
  };
  const pull = (e: PointerEvent) => {
    // Where a press sends an order at once, the price holds still for the hand that is over it.
    if (at.arranged().rules.click && e.pointerType === 'mouse') at.touch(p.at.name());
    if (!from) return;
    if (!slid && Math.abs(e.clientY - from.y) < SLIP) return;
    if (!slid) list.setPointerCapture(e.pointerId);
    slid = true;
    if (from.order) setCarried({ order: from.order, px: under(e.clientY) });
    else setMiddle(Math.max(step(), from.middle + Math.round((e.clientY - from.y) / high()) * step()));
  };
  const lift = () => { const c = carried(); from = undefined; setCarried(undefined); if (c && down(placeOf(c.order) ?? 0) !== c.px) void moveOrder(at, c.order, c.px); };
  // A press that turned into a pull was no click.
  const clicked = (side: Side, px: Paise) => (e: MouseEvent) => { if (slid) { slid = false; return; } write(side, px, e.shiftKey); };

  const keys = (e: KeyboardEvent) => {
    const steps = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key], key = e.key.toLowerCase(), c = cursor();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (steps) { const to = Math.max(step(), (c ?? down(last())) + (c === undefined ? 0 : steps * step())); setCursor(to); const n = rowOf(to); if (n < 1) roll(1 - n); else if (n > many() - 2) roll(many() - 2 - n); }
    else if (key === 'c' && !e.shiftKey) centre();
    else if (e.key === 'Escape' && c !== undefined) setCursor(undefined);
    else if (c !== undefined && (key === 'b' || key === 's')) write(key === 'b' ? 'buy' : 'sell', c, e.shiftKey);
    else if (c !== undefined && (e.key === 'Delete' || e.key === 'Backspace')) for (const o of mine().get(c) ?? []) void at.broker.cancel(o.id);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  p.at.tell((): Rows => ({ title: 'ladder', of: p.at.name(), heads: [{ name: 'Bid shares', as: 'count' }, { name: 'Price', as: 'price' }, { name: 'Ask shares', as: 'count' }, { name: 'Traded today', as: 'count' }], rows: Array.from({ length: many() }, (_, n) => { const px = priceAt(n), s = sums(); return [s.bids.get(px) ?? '', px, s.asks.get(px) ?? '', s.traded.get(px) ?? '']; }) }));
  const live = createMemo(() => at.account().orders.filter((o) => o.request.instrument === p.at.name() && LIVE.has(o.state))), told = () => { const o = live().find((x) => x.id === at.lit()) ?? live().find((x) => at.aheadOf(x) !== undefined); return o && at.aheadOf(o) !== undefined ? o : undefined; };
  const rungs = createMemo(() => Array.from({ length: many() }, (_, n) => n)), row = (n: number): JSX.Element => {
    const px = () => priceAt(n), bid = () => sums().bids.get(px()) ?? 0, ask = () => sums().asks.get(px()) ?? 0, there = () => mine().get(px()) ?? [], moving = () => carried()?.px === px(), says = (side: Side) => { const o: OrderRequest['side'] = side, across = side === 'buy' ? px() >= (standing()?.asks[0]?.px ?? Infinity) : px() <= (standing()?.bids[0]?.px ?? 0); return `${o === 'buy' ? 'Buy' : 'Sell'} at ${rupees(px() / 100)}${across ? ', which trades at once' : ''}`; };
    return (
      <div class="row" role="row" data-last={px() === down(last()) ? '' : undefined} data-half={px() % (10 * step()) ? '' : undefined} data-at={px() === cursor() ? '' : undefined} data-drop={moving() ? '' : undefined}>
        <span role="cell" class="yours"><For each={moving() ? [carried()!.order] : there().filter((o) => o.id !== carried()?.order.id).slice(0, 1)}>{(o) => <LiveChip order={o} bare />}</For><Show when={there().length > 1}><i title={`${there().length} orders here`}>+{there().length - 1}</i></Show></span>
        <button role="cell" tabindex="-1" class="size bid" style={{ '--part': bid() / sums().most }} aria-label={`${says('buy')}. ${bid() ? `${count(bid())} wait there` : 'Nobody waits there'}`} title={says('buy')} onClick={(e) => clicked('buy', px())(e)}>{bid() ? count(bid()) : ''}</button>
        <span role="cell" class="num price" classList={{ held: px() === average() }} title={px() === average() ? 'The average of what you hold' : undefined}>{rupees(px() / 100)}</span>
        <button role="cell" tabindex="-1" class="size ask" style={{ '--part': ask() / sums().most }} aria-label={`${says('sell')}. ${ask() ? `${count(ask())} wait there` : 'Nobody waits there'}`} title={says('sell')} onClick={(e) => clicked('sell', px())(e)}>{ask() ? count(ask()) : ''}</button>
        <Show when={!p.phone}><span role="cell" class="num traded" style={{ '--part': (sums().traded.get(px()) ?? 0) / sums().busiest }}>{sums().traded.has(px()) ? brief(sums().traded.get(px())!) : ''}</span></Show>
      </div>
    );
  };
  return (
    <div class="rungs" onPointerEnter={(e) => { over = e.pointerType === 'mouse'; }} onPointerLeave={() => { over = false; }}>
      <div class="heads" aria-hidden="true"><span>Yours</span><span>Bid</span><span>Price</span><span>Ask</span><Show when={!p.phone}><span>Traded</span></Show></div>
      <div id={`ladder-${p.at.id}`} ref={list} class="list" role="table" aria-label="Prices, the highest first. The arrow keys move along them, B buys and S sells at the one you are on" tabindex="0" onKeyDown={keys} onPointerDown={press} onPointerMove={pull} onPointerUp={lift} onPointerCancel={() => { from = undefined; setCarried(undefined); }}>
        <For each={rungs()}>{row}</For>
      </div>
      <Show when={!p.phone}><footer>
        <p class="quiet"><Show when={at.clock().speed > TOO_FAST} fallback={<Show when={told()} fallback="Press a side to write an order there. With Shift it is a stop.">{(o) => <>About <b class="num">{count(at.aheadOf(o())!)}</b> shares stand before your {o().request.side === 'buy' ? 'bid' : 'offer'} at <span class="num">{rupees(placeOf(o())! / 100)}</span>.</>}</Show>}>Too fast to aim at this pace, so a press fills the ticket.</Show></p>
        <div class="pair"><Box id={`${p.at.id}-shares`} label="Shares" value={at.qty()} show={count} read={whole} step={i().lot} set={at.setQty} />
          <div class="field"><span>A press</span><Choice label="What a press does" of={['Fills the ticket', 'Sends'] as const} at={at.arranged().rules.click ? 'Sends' : 'Fills the ticket'} pick={(t) => { const click = t === 'Sends'; if (click !== at.arranged().rules.click) { at.rule(click ? 'let a press send orders' : 'stopped a press from sending orders', { click }); at.say(click ? 'A press on a price now sends the order at once. Undo turns that off' : 'A press fills the ticket and waits for Enter'); } }} /></div></div>
      </footer></Show>
    </div>
  );
}
