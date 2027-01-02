/** What rises over a phone screen: the ticket, the day, and the account with the settings. */
import { createEffect, createMemo, createSignal, For, Match, on, Show, Switch, type JSX } from 'solid-js';
import type { Position } from '../contract/broker.ts';
import { EndButton, NewAccount } from '../after/parts.tsx';
import { Scorecard } from '../after/scorecard.tsx';
import { createScored } from '../after/scored.ts';
import { heatAt, HEATS } from '../desk/market.ts';
import { listAt } from '../desk/lists.ts';
import { RANGES } from '../desk/plan.ts';
import { scanAt, scanOn } from '../desk/screen.ts';
import { today } from '../desk/happened.ts';
import { timeText } from '../desk/table.ts';
import { addTo, ContractNote, convert, exitAll, held, PRODUCT, protect, reverse } from '../panes/blotter.tsx';
import { createOrder, keyOf, LASTS, MEASURES, money, PRODUCTS, TYPES, whole, type Leg } from '../panes/order.ts';
import { legField, Thoughts } from '../panes/ticket.tsx';
import { createMarket, createPulls, MarketList, Pulls, Risers } from '../panes/crowd.tsx';
import { CuesView } from '../panes/cues.tsx';
import { CompareMenu, LensMenu, StudiesMenu, TypeMenu } from '../panes/chart-menus.tsx';
import { AlertBoard, SoundButton } from '../panes/alerts.tsx';
import { ListMenu } from '../panes/lists.tsx';
import { createScans, ScanBell, ScanRules } from '../panes/screener.tsx';
import { createFlows, createSectors, createStands, Flows, HeatMap, Sectors } from '../panes/market.tsx';
import { LookRows } from '../shell/look.tsx';
import { Lanes, paceText, Recent } from '../shell/ribbon.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Change, count, Price, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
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
  const leg = (which: Leg) => { const f = legField(o, which); return <Stepper id={`pocket-${which}`} label={f.label} aside={f.away()} blank={f.blank()} value={f.value() === undefined ? '' : f.show(f.value()!)} off={!o.opens()} step={(w) => { const v = f.value(); if (v === undefined) f.first(); else f.set(up(v, w, f.step())); }} type={(text) => { const n = f.read(text); if (n) f.set(n); else if (!text.trim()) f.clear(); }} />; };
  return (
    <Sheet title="Order ticket" class="ticket" open close={close}
      about={<div class="sides" role="radiogroup" aria-label="Side"><For each={['buy', 'sell'] as const}>{(s) => <button role="radio" aria-checked={o.side() === s} data-side={s === 'buy' ? 'B' : 'S'} onClick={() => o.turn(s)}>{s === 'buy' ? 'Buy' : 'Sell'}</button>}</For></div>}>
      <div class="fields">
        <Stepper id="pocket-qty" label="Shares" value={count(o.qty())} step={(w) => o.setQty(up(o.qty(), w, step()))} type={type(whole, o.setQty)} />
        <Show when={o.waits()}>{price('Once it trades at', 'pocket-trigger', o.trigger, o.setTrigger)}</Show>
        <Show when={o.priced()} fallback={<Show when={o.type() === 'market'}><Stepper id="pocket-px" label="At market, near" off value={px(o.last())} step={() => {}} type={() => {}} /></Show>}>{price(o.type() === 'limit' ? 'Limit price' : 'And no worse than', 'pocket-px', o.price, o.setPrice)}</Show>
        <Show when={more()}>
          {leg('stop')}{leg('target')}
          <div class="chips"><button onClick={() => void o.byRisk()}>Size by risk</button><button disabled={!o.opens()} onClick={() => void o.byRange()}>{RANGES}× range</button><button aria-pressed={o.follows()} disabled={!o.opens()} onClick={() => void o.follow(!o.follows())}>Follow</button><Choice label="How the stop and the target are measured" of={keysOf(MEASURES)} at={keyOf(MEASURES, o.by())} pick={(k) => o.measure(MEASURES[k])} /></div>
          <Choice label="Type" of={keysOf(TYPES)} at={keyOf(TYPES, o.type())} pick={(k) => o.setType(TYPES[k])} />
          <div class="two"><Choice label="Product" of={keysOf(PRODUCTS)} at={keyOf(PRODUCTS, o.product())} pick={(k) => o.setProduct(PRODUCTS[k])} /><Choice label="How long it waits" of={keysOf(LASTS)} at={keyOf(LASTS, o.validity())} pick={(k) => o.setValidity(LASTS[k])} /></div>
        </Show>
      </div>
      <button class="cost" aria-expanded={more()} onClick={() => setMore(!more())}><span><b class="num">₹{count(Math.round((o.needs()?.needs ?? 0) / 100))}</b> needed</span><small>{o.risk() !== undefined ? `₹${count(Math.round(o.risk()! / 100))} at risk` : more() ? `₹${px(o.needs()?.charges.total ?? 0)} in charges` : `${keyOf(PRODUCTS, o.product())}, ${o.validity() === 'day' ? 'for the day' : 'at once or not at all'}`}</small><Icon of="down" /></button>
      <Thoughts of={o} most={more() ? 1 : 2} />
      <Show when={at.look().send === 'slide'} fallback={<button class="sent-by-tap" data-side={o.side() === 'buy' ? 'B' : 'S'} onClick={() => void send()}>{o.words()}</button>}>
        <Slide side={o.side() === 'buy' ? 'B' : 'S'} words={`Slide to ${o.side()} ${count(o.qty())}`} send={() => void send()} /></Show>
    </Sheet>
  );
}

/** The laptop's timeline: its lanes, what is coming, and what has been. Pressing a moment turns to the chart and looks back at it. */
export function Day(): JSX.Element {
  const at = useShell(), pocket = usePocket(), chart = () => pocket.to('Chart', 'Chart'), auto = at.scene ? 'Scene' : 'Director';
  return (
    <Sheet title="The day" class="day" close={() => pocket.setSheet(undefined)}>
      <Show when={at.controls}><div class="drive"><button onClick={at.pause}><Icon of={at.paused() ? 'play' : 'pause'} />{at.paused() ? 'Go on' : 'Pause'}</button><button onClick={() => at.step(1)}><Icon of="step" />One second</button><Show when={!at.scene}><button onClick={() => { at.skip(); pocket.setSheet(undefined); }}><Icon of="next" />Next event</button></Show>
        <Choice label="Pace" of={[auto, ...PACES.filter((n) => at.speeds.includes(n)).map((n) => `${n}×`)]} at={at.held() ? `${at.held()}×` : auto} pick={(t) => { const n = PACES.find((x) => `${x}×` === t); if (n) at.run(n); else at.direct(); }} /></div></Show>
      <Lanes bare />
      <Show when={at.past()}>{(t) => <button class="onward" onClick={chart}><span>See {timeText(t(), 'clock').slice(0, 5)} on the chart</span><Icon of="right" /></button>}</Show>
      <div class="scroll">
        <p class="note">{paceText(at)}.</p>
        <For each={today(at.clock().date, at.about.calendar)}>{(t) => <p class="note">{t}.</p>}</For>
        <ol><For each={at.ahead().toReversed()}>{(h) => <li class="next"><time class="num">{timeText(h.time, 'clock').slice(0, 5)}</time><span>{h.text}</span></li>}</For>
          <li class="at"><time class="num">{timeText(at.clock().time, 'clock').slice(0, 5)}</time><span>Now</span></li></ol>
        <Recent done={chart} />
        <Show when={!at.scene && at.stood() === 'over'} fallback={<EndButton class="wide" done={() => pocket.setSheet(undefined)} />}><button class="wide" onClick={() => { pocket.setSheet(undefined); at.uncover(false); }}>See how it went</button></Show>
      </div>
    </Sheet>
  );
}

/** Every list, and what is on the visitor's own. The name it speaks of is the one the phone is on. */
export const Lists = (p: { use: PaneUse }): JSX.Element => { const pocket = usePocket(), close = () => pocket.setSheet(undefined); return <Sheet title="Lists" class="lists-sheet" close={close}><div class="list"><ListMenu at={p.use} name={pocket.name} done={close} /></div></Sheet>; };

/** What to be told of. It speaks of the name the phone is on. */
export function AlertsSheet(): JSX.Element { const pocket = usePocket(); return <Sheet title="Alerts" class="tall alerting" about={<SoundButton />} close={() => pocket.setSheet(undefined)}><AlertBoard phone name={pocket.name} pick={(name) => pocket.shell.open('GP', { name })} /></Sheet>; }
/** What the scan that Markets is on asks, and the way to change it. */
export function ScanSheet(p: { use: PaneUse }): JSX.Element {
  const at = useShell(), pocket = usePocket(), close = () => pocket.setSheet(undefined), scans = createScans(at, (kept) => { const { of } = scanAt(kept); if (of === 'ready') close(); p.use.choose(`!${kept}`); }), on = createMemo(() => { const l = listAt(p.use.choice()); return scanAt(l.of === 'scan' ? l.name : undefined); }), [open, setOpen] = createSignal(on().of === 'mine');
  return <Show when={scanOn(on(), scans.mine())}>{(s) => <Sheet title={s().name} class="tall scanning" about={<ScanBell scan={on()} />} close={close}><div class="list"><ScanRules at={on()} scan={s()} scans={scans} open={open()} setOpen={(to) => { if (to) setOpen(true); else close(); }} /></div></Sheet>}</Show>;
}

const SENDS = { 'A slide': 'slide', 'A tap': 'tap' } as const;
/** The money, and how this phone looks and behaves. */
export function Account(): JSX.Element {
  const at = useShell(), pocket = usePocket(), f = () => at.account().funds, line = (name: string, v: () => number, sign = false) => <div><dt>{name}</dt><dd>{sign ? <Change of={v() / 100} /> : <Price of={v() / 100} />}</dd></div>;
  return (
    <Sheet title="Your account" class="account" close={() => pocket.setSheet(undefined)}>
      <div class="list">
        <p class="note">Paper money. Every charge is worked out by the real rates.</p>
        <dl class="facts-list">{line('Worth now', () => f().worth)}{line('Free', () => f().free)}{line('Held back', () => f().used)}{line('Profit taken', () => f().realised, true)}{line('Profit still open', () => f().open, true)}{line('Charges', () => f().charges.total)}</dl>
        <button class="onward" onClick={() => pocket.setSheet('note')}><span>Contract note</span><small>Every trade and charge</small><Icon of="right" /></button>
        <button class="onward to-score" onClick={() => pocket.setSheet('score')}><span>Scorecard</span><small>How you trade</small><Icon of="right" /></button>
        <button class="onward" onClick={() => pocket.setSheet('alerts')}><span>Alerts</span><small>{at.arranged().alerts.filter((a) => !a.rests).length || 'None set'}</small><Icon of="right" /></button>
        <h4>This phone</h4>
        <LookRows /><div class="setting"><span>To send an order</span><Choice label="To send an order" of={keysOf(SENDS)} at={keyOf(SENDS, at.look().send)} pick={(k) => at.dress('changed how an order is sent', { send: SENDS[k] })} /></div>
        <p class="afresh"><NewAccount /></p>
      </div>
    </Sheet>
  );
}

export function Note(): JSX.Element { const pocket = usePocket(); return <Sheet title="Contract note" class="tall" close={() => pocket.setSheet(undefined)}><div class="list"><ContractNote at={pocket.use('pocket-note', 'CHG', () => true)} /></div></Sheet>; }

/** How the visitor trades, in the four numbers that say most and then the rest. */
export function Score(): JSX.Element { const at = useShell(), pocket = usePocket(), score = createScored(at, () => true); return <Sheet title="Scorecard" class="tall" close={() => pocket.setSheet(undefined)}><div class="list"><Scorecard of={score()} brief /></div></Sheet>; }

/** The whole market: its six signs, how many rise, and what moves the index. */
export function Crowd(): JSX.Element {
  const pocket = usePocket(), at = useShell(), { crowd, signs } = createMarket(() => true), { index, pulls } = createPulls(pocket.name), pick = (name: string) => pocket.shell.open('GP', { name }), view = createMemo(() => VIEWS.find((v) => v === at.holds('pocket-crowd').choice) ?? 'Signs');
  return (
    <Sheet title="The whole market" class="tall held" close={() => pocket.setSheet(undefined)}>
      <Choice label="What to see of it" of={VIEWS} at={view()} pick={(choice) => at.hold('pocket-crowd', { choice })} class="views" />
      <div class="list whole-market"><Switch>
        <Match when={view() === 'Signs'}>
          <Show when={crowd()?.minutes.length ? crowd() : undefined}>{(c) => <Risers of={c()} />}</Show>
          <Show when={index()}>{(i) => <Pulls index={i()} of={pulls()} pick={pick} each={5} />}</Show>
          <MarketList of={signs()} />
        </Match>
        <Match when={view() === 'Map'}><CrowdMap pick={pick} /></Match>
        <Match when={view() === 'Sectors'}><CrowdSectors pick={pick} /></Match>
        <Match when={view() === 'Flows'}><CrowdFlows pick={pick} /></Match>
      </Switch></div></Sheet>
  );
}
/** The parts of the whole market, each a screen of its own. */
const VIEWS = ['Signs', 'Map', 'Sectors', 'Flows'] as const;
/** A tile is too small for a finger to be sure of, so a tap tells what it is, and a button below opens it. */
function CrowdMap(p: { pick: (name: string) => void }): JSX.Element {
  const at = useShell(), all = createStands(() => true), lens = createMemo(() => heatAt(at.holds('pocket-map').choice)), [on, setOn] = createSignal(usePocket().name());
  return <><Choice label="What the colours say" of={HEATS.map((h) => h.name)} at={lens().name} pick={(choice) => at.hold('pocket-map', { choice })} class="views lenses-of-map" /><HeatMap all={all()} lens={lens()} on={on()} pick={setOn}>{(name) => <button class="opens" onClick={() => p.pick(name)}>Open chart</button>}</HeatMap></>;
}
const CrowdSectors = (p: { pick: (name: string) => void }): JSX.Element => { const all = createSectors(() => true); return <Sectors short all={all()} on={usePocket().name()} pick={p.pick} />; };
const CrowdFlows = (p: { pick: (name: string) => void }): JSX.Element => { const all = createFlows(); return <Flows of={all()} pick={p.pick} />; };
/** What moves the market from outside, and who tells their results. */
export function Cues(): JSX.Element { const pocket = usePocket(); return <Sheet title="What moves the market" class="tall" close={() => pocket.setSheet(undefined)}><div class="list"><CuesView pick={(name) => pocket.shell.open('GP', { name })} /></div></Sheet>; }

/** One position: where to leave it, and the ways out of it. */
export function Holding(): JSX.Element {
  const at = useShell(), pocket = usePocket(), close = () => pocket.setSheet(undefined);
  let was: Position | undefined;
  const x = createMemo(() => { const now = held(at).find((p) => `${p.instrument} ${p.product}` === pocket.holding()); return now ?? was; }, undefined, { equals: false });
  createEffect(() => { was = x(); if (!held(at).some((p) => `${p.instrument} ${p.product}` === pocket.holding())) close(); });
  const tick = () => at.instrument(x()!.instrument).tick, act = (does: (at: ReturnType<typeof useShell>, x: Position) => void) => () => { const now = x()!; close(); does(at, now); };
  const leg = (which: Leg) => { const v = () => x()!.exits?.[which], begin = () => Math.round(x()!.last * (1 + (x()!.qty > 0 ? 1 : -1) * (which === 'stop' ? -0.005 : 0.01)) / tick()) * tick(); return <Stepper id={`holding-${which}`} label={which === 'stop' ? 'Stop' : 'Target'} aside={which === 'stop' && x()!.exits?.trail ? 'follows' : ''} blank="None" value={v() === undefined ? '' : px(v()!)} step={(w) => void protect(at, x()!, which, v() === undefined ? begin() : v()! + w * tick())} type={(text) => { const n = money(text); if (n || !text.trim()) void protect(at, x()!, which, n); }} />; };
  return (
    <Show when={x()}>{(p) => <Sheet title={`${p().qty > 0 ? 'Long' : 'Short'} ${count(Math.abs(p().qty))} ${named(p().instrument)}`} class="holding" close={close}>
      <p class="note">{PRODUCT[p().product]}, at {px(p().average)}. Now {px(p().last)}.</p>
      {leg('stop')}{leg('target')}
      <div class="ways"><button class="wide" onClick={act((a, y) => void exitAll(a, [y]))}>Exit at market</button><button class="wide" onClick={act(addTo)}>Add</button><button class="wide" onClick={act(reverse)}>Reverse</button><button class="wide" disabled={p().qty < 0} onClick={act((a, y) => void convert(a, y))}>{p().product === 'intraday' ? 'Take delivery' : 'Make it intraday'}</button></div>
    </Sheet>}</Show>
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
