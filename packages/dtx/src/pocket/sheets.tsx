/** What rises over a phone screen: the ticket, the day, and the account with the settings. */
import { createEffect, createSignal, For, on, Show, type JSX } from 'solid-js';
import { coming, happened, today } from '../desk/happened.ts';
import { timeText } from '../desk/table.ts';
import { createOrder, keyOf, LASTS, money, PRODUCTS, TYPES, whole } from '../panes/order.ts';
import { CompareMenu, LensMenu, StudiesMenu, TypeMenu } from '../panes/chart-menus.tsx';
import { ListMenu } from '../panes/lists.tsx';
import { LookRows } from '../shell/look.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Change, count, Price, rupees } from '../ui/figures.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { Sheet, Slide, Stepper } from './parts.tsx';
import { PACES, usePocket } from './state.ts';

const px = (n: number) => rupees(n / 100), keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
/** Shares a press of a key adds: ten where a lot is one, and otherwise the lot. */
const TEN = 10;
/** It takes the foot's place, so the chart above it stays in view and in use. */
export function Ticket(): JSX.Element {
  const at = useShell(), pocket = usePocket(), o = createOrder(pocket.name, () => true), [more, setMore] = createSignal(false), close = () => pocket.setSheet(undefined), step = () => Math.max(o.i().lot, TEN);
  // An order that needs a trigger shows its field, wherever it was written.
  createEffect(on(o.waits, (w) => { if (w) setMore(true); }));
  const send = async () => { if (await o.send()) close(); }, up = (n: number, by: number, unit: number) => Math.max(unit, (by > 0 ? Math.floor(n / unit) : Math.ceil(n / unit)) * unit + by * unit), type = (read: (t: string) => number | undefined, set: (n: number) => void) => (text: string) => { const n = read(text); if (n) set(n); };
  const price = (label: string, id: string, value: () => number, set: (n: number) => void) => <Stepper id={id} label={label} value={px(value())} step={(w) => set(up(value(), w, o.i().tick))} type={type(money, set)} />;
  return (
    <Sheet title="Order ticket" class="ticket" open close={close}
      about={<div class="sides" role="radiogroup" aria-label="Side"><For each={['buy', 'sell'] as const}>{(s) => <button role="radio" aria-checked={o.side() === s} data-side={s === 'buy' ? 'B' : 'S'} onClick={() => o.turn(s)}>{s === 'buy' ? 'Buy' : 'Sell'}</button>}</For></div>}>
      <Stepper id="pocket-qty" label="Shares" value={count(o.qty())} step={(w) => o.setQty(up(o.qty(), w, step()))} type={type(whole, o.setQty)} />
      <Show when={o.waits()}>{price('Once it trades at', 'pocket-trigger', o.trigger, o.setTrigger)}</Show>
      <Show when={o.priced()} fallback={<Show when={o.type() === 'market'}><Stepper id="pocket-px" label="At market, near" off value={px(o.last())} step={() => {}} type={() => {}} /></Show>}>{price(o.type() === 'limit' ? 'Limit price' : 'And no worse than', 'pocket-px', o.price, o.setPrice)}</Show>
      <Show when={more()}>
        <Choice label="Type" of={keysOf(TYPES)} at={keyOf(TYPES, o.type())} pick={(k) => o.setType(TYPES[k])} />
        <div class="two"><Choice label="Product" of={keysOf(PRODUCTS)} at={keyOf(PRODUCTS, o.product())} pick={(k) => o.setProduct(PRODUCTS[k])} /><Choice label="How long it waits" of={keysOf(LASTS)} at={keyOf(LASTS, o.validity())} pick={(k) => o.setValidity(LASTS[k])} /></div>
      </Show>
      <button class="cost" aria-expanded={more()} onClick={() => setMore(!more())}><span><b class="num">₹{count(Math.round((o.needs()?.needs ?? 0) / 100))}</b> needed</span><small>{more() ? `₹${px(o.needs()?.charges.total ?? 0)} in charges` : `${keyOf(PRODUCTS, o.product())}, ${o.validity() === 'day' ? 'for the day' : 'at once or not at all'}`}</small><Icon of="down" /></button>
      <Show when={o.says()}>{(s) => <p class="says" classList={{ bad: !s().good }} role="status">{s().says}</p>}</Show>
      <Show when={at.look().send === 'slide'} fallback={<button class="sent-by-tap" data-side={o.side() === 'buy' ? 'B' : 'S'} onClick={() => void send()}>{o.words()}</button>}>
        <Slide side={o.side() === 'buy' ? 'B' : 'S'} words={`Slide to ${o.side()} ${count(o.qty())}`} send={() => void send()} /></Show>
    </Sheet>
  );
}

/** The laptop's timeline, stood on end: what is coming, now, and what has been. */
export function Day(): JSX.Element {
  const at = useShell(), pocket = usePocket(), words = { named, count, rupees }, { day } = at.about, first = day[0]!.from, last = day.at(-1)!.from, place = (t: number) => `${(t - first) / (last - first) * 100}%`, now = () => at.clock().time;
  const next = () => coming(now(), day, at.broker.squareOff).reverse(), past = () => happened(now(), day, at.account(), words).reverse(), key = (icon: IconName, name: string, act: () => void) => <button onClick={act}><Icon of={icon} />{name}</button>;
  return (
    <Sheet title="The day" class="day" close={() => pocket.setSheet(undefined)}>
      <Show when={at.controls}><div class="drive">{key(at.paused() ? 'play' : 'pause', at.paused() ? 'Go on' : 'Pause', at.pause)}{key('step', 'One second', () => at.step(1))}<Choice label="Pace" of={PACES.map((n) => `${n}×`)} at={at.paused() ? '' : `${at.clock().speed}×`} pick={(t) => at.run(parseInt(t))} /></div></Show>
      <div class="run" aria-hidden="true"><For each={day.slice(0, -1)}>{(s, i) => <i data-phase={s.phase} style={{ left: place(s.from), right: `calc(100% - ${place(day[i() + 1]!.from)})` }} />}</For><b style={{ left: place(Math.min(last, now())) }} /></div>
      <For each={today(at.clock().date, at.about.calendar)}>{(t) => <p class="note">{t}.</p>}</For>
      <ol>
        <For each={next()}>{(h) => <li class="next"><time class="num">{timeText(h.time, 'clock').slice(0, 5)}</time><span>{h.text}</span></li>}</For>
        <li class="at"><time class="num">{timeText(now(), 'clock').slice(0, 5)}</time><span>Now</span></li>
        <For each={past()}>{(h) => <li classList={{ mine: h.mine === true }}><time class="num">{timeText(h.time, 'clock').slice(0, 5)}</time><span>{h.text}</span></li>}</For>
      </ol>
    </Sheet>
  );
}

/** Every list, and what is on the visitor's own. The name it speaks of is the one the phone is on. */
export const Lists = (p: { use: PaneUse }): JSX.Element => { const pocket = usePocket(), close = () => pocket.setSheet(undefined); return <Sheet title="Lists" class="lists-sheet" close={close}><div class="list"><ListMenu at={p.use} name={pocket.name} done={close} /></div></Sheet>; };

const SENDS = { 'A slide': 'slide', 'A tap': 'tap' } as const;
/** The money, and how this phone looks and behaves. */
export function Account(): JSX.Element {
  const at = useShell(), pocket = usePocket(), f = () => at.account().funds, line = (name: string, v: () => number, sign = false) => <div><dt>{name}</dt><dd>{sign ? <Change of={v() / 100} /> : <Price of={v() / 100} />}</dd></div>;
  return (
    <Sheet title="Your account" class="account" close={() => pocket.setSheet(undefined)}>
      <div class="list">
        <p class="note">Paper money. Every charge is worked out by the real rates.</p>
        <dl class="facts-list">{line('Worth now', () => f().worth)}{line('Free', () => f().free)}{line('Held back', () => f().used)}{line('Profit taken', () => f().realised, true)}{line('Profit still open', () => f().open, true)}{line('Charges', () => f().charges.total)}</dl>
        <h4>This phone</h4>
        <LookRows /><div class="setting"><span>To send an order</span><Choice label="To send an order" of={keysOf(SENDS)} at={keyOf(SENDS, at.look().send)} pick={(k) => at.dress('changed how an order is sent', { send: SENDS[k] })} /></div>
      </div>
    </Sheet>
  );
}

/** Every lens, and what else a chart can be asked for. */
export function Lens(p: { use: PaneUse }): JSX.Element {
  const at = useShell(), pocket = usePocket(), close = () => pocket.setSheet(undefined), { id } = p.use, versus = () => at.holds(id).versus ?? [];
  return (
    <Sheet title="Lens" class="tall" close={close}>
      <div class="list">
        <button class="onward" onClick={() => pocket.setSheet('studies')}><span>Studies under {at.lensOf(id)}</span><small>{at.studiesOn(id).length}</small><Icon of="right" /></button>
        <button class="onward" onClick={() => pocket.setSheet('compare')}><span>Compare</span><small>{versus().map((v) => named(v)).join(', ') || 'No other name'}</small><Icon of="right" /></button>
        <LensMenu at={p.use} done={close} />
        <h4>How the bars are drawn</h4><TypeMenu at={p.use} done={close} />
        <p class="note">Turn the phone on its side for the drawing tools.</p>
      </div>
    </Sheet>
  );
}
export const Studies = (p: { use: PaneUse }): JSX.Element => { const pocket = usePocket(); return <Sheet title="Studies" class="tall" close={() => pocket.setSheet(undefined)}><StudiesMenu at={p.use} done={() => pocket.setSheet(undefined)} /></Sheet>; };
export const Compare = (p: { use: PaneUse }): JSX.Element => { const pocket = usePocket(); return <Sheet title="Compare" class="tall" close={() => pocket.setSheet(undefined)}><div class="list"><CompareMenu at={p.use} done={() => pocket.setSheet(undefined)} /></div></Sheet>; };
