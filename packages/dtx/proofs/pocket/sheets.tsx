/** What rises over a phone screen: the ticket, the lenses, the evidence board, the day and what the assistant has said. */
import { createSignal, For, Show, type JSX } from 'solid-js';
import { count, rupees } from '../../src/ui/figures.tsx';
import { Icon, type IconName } from '../../src/ui/icons.tsx';
import { Choice } from '../../src/ui/pane.tsx';
import { charges, due, fills, happened, NOW, paces } from '../trade/sample.ts';
import { ASKS, evidence, LENSES } from './lenses.ts';
import { Sheet, Slide, Stepper } from './parts.tsx';
import { snap } from './sample.ts';
import { Meter, named } from './screens.tsx';
import type { Pocket } from './state.ts';

export function Ticket(p: { at: Pocket }): JSX.Element {
  const { at } = p, [more, setMore] = createSignal(false), key = Math.random().toString(36).slice(2, 7), value = () => at.qty() * at.at(), risk = () => Math.abs(at.at() - at.stop()) * at.qty();
  const number = (text: string, use: (n: number) => void) => { const n = Number(text); if (n > 0) use(n); };
  return (
    <Sheet title="Order ticket" class="ticket" close={() => at.setSheet(undefined)}
      about={<div class="sides" role="radiogroup" aria-label="Side"><For each={['Buy', 'Sell'] as const}>{(s) => <button role="radio" aria-checked={at.side() === s} data-side={s[0]} onClick={() => at.write(s)}>{s}</button>}</For></div>}>
      <Stepper id={`q${key}`} label="Shares" value={count(at.qty())} step={(w) => at.setQty((q) => Math.max(10, q + w * 10))} type={(t) => number(t, (n) => at.setQty(Math.round(n)))} />
      <Stepper id={`p${key}`} label={at.type() === 'Market' ? 'At market, near' : 'Limit price'} off={at.type() === 'Market'} value={rupees(at.at())} step={(w) => at.setPrice((q) => snap(q + w * at.now().tick, at.now().tick))} type={(t) => number(t, (n) => at.setPrice(snap(n, at.now().tick)))} />
      <Show when={more()}>
        <Stepper id={`s${key}`} label="Stop" value={rupees(at.stop())} step={(w) => at.setStopAway((s) => Math.max(0.0008, s - w * (at.side() === 'Buy' ? 1 : -1) * 5 * at.now().tick / at.at()))} type={(t) => number(t, (n) => at.setStopAway(Math.max(0.0008, Math.abs(1 - n / at.at()))))} />
        <div class="pair"><Choice label="Type" of={['Limit', 'Market']} at={at.type()} pick={at.setType} /><Choice label="Product" of={['Intraday', 'Delivery']} at={at.product()} pick={at.setProduct} /></div>
      </Show>
      <button class="risk" aria-expanded={more()} onClick={() => setMore(!more())}><span><b class="num">₹{count(Math.round(risk()))}</b> at risk</span><small>{more() ? `Margin ₹${count(Math.round(value() / (at.product() === 'Intraday' ? 5 : 1)))}, charges ₹${count(Math.round(charges(at.side(), value())))}` : `Stop ${rupees(at.stop())}, ${at.product().toLowerCase()}`}</small><Icon of="down" /></button>
      <Slide side={at.side()[0]!} words={`Slide to ${at.side().toLowerCase()} ${count(at.qty())}`} send={at.send} />
    </Sheet>
  );
}

export const Lenses = (p: { at: Pocket }): JSX.Element =>
  <Sheet title="Lenses" close={() => p.at.setSheet(undefined)}>
    <div class="options" role="radiogroup" aria-label="Lens"><For each={LENSES}>{(l) => <button role="radio" aria-checked={p.at.lens() === l} onClick={() => { p.at.setLens(l); p.at.setSheet(undefined); }}><b>{l}</b><small>{ASKS[l]}</small></button>}</For></div>
  </Sheet>;

/** Eight questions with a reading, a spread, a grade and a horizon. Nothing here adds them up. */
export const Board = (p: { at: Pocket }): JSX.Element =>
  <Sheet title="Evidence" about={<span class="on-name">{named(p.at.id())}</span>} close={() => p.at.setSheet(undefined)}>
    <div class="options board"><For each={evidence(p.at.now())}>{(e) => <button onClick={() => { p.at.setLens(e.of); p.at.setTab('Chart'); p.at.setPage('Chart'); p.at.setSheet(undefined); }}>
      <Meter of={e} /><span><b>{e.of}</b><small>{e.lasts}, studies {e.apart}</small></span><span class="end"><b>{e.word}</b><small>Right <span class="num">{e.right}%</span> of <span class="num">{e.cases}</span></small></span></button>}</For></div>
    <p class="note">There is no total. Trend and Momentum have moved together on this name, so read them as nearly one.</p>
  </Sheet>;

/** The laptop's timeline, stood on end. */
export function Day(p: { at: Pocket }): JSX.Element {
  const place = (clock: string) => { const [h, m] = clock.split(':').map(Number); return (h! * 60 + m! - 540) / 405 * 100; };
  const line = [...due.map((d) => ({ ...d, next: true })), ...happened.map((h) => ({ ...h, next: false })), ...fills.map((f) => ({ at: f.at, what: f.side === 'B' ? 'You bought' : 'You sold', next: false }))].sort((a, b) => b.at.localeCompare(a.at));
  const key = (icon: IconName, name: string, act?: () => void) => <button onClick={act}><Icon of={icon} />{name}</button>;
  return (
    <Sheet title="The day" close={() => p.at.setSheet(undefined)}>
      <div class="drive">{key(p.at.paused() ? 'play' : 'pause', p.at.paused() ? 'Go on' : 'Pause', () => p.at.setPaused(!p.at.paused()))}{key('step', 'One second')}{key('next', 'Next event')}{key('lock', 'Hold 30×')}</div>
      <div class="run" aria-hidden="true"><For each={paces}>{([from, to, pace]) => <i class={pace} style={{ left: `${place(from)}%`, width: `${place(to) - place(from)}%` }} />}</For><b style={{ left: `${place('11:02')}%` }} /></div>
      <ol><For each={line}>{(x, i) => <><Show when={!x.next && line[i() - 1]?.next}><li class="now"><time class="num">{NOW.slice(0, 5)}</time><span>Now</span></li></Show><li classList={{ next: x.next }}><time class="num">{x.at}</time><span>{x.what}</span><Show when={!x.next}><button>Rewind</button></Show></li></>}</For></ol>
    </Sheet>
  );
}

export const Said = (p: { at: Pocket }): JSX.Element =>
  <Sheet title="Assistant" close={() => p.at.setSheet(undefined)}>
    <ol class="said"><For each={p.at.said().toReversed()}>{(s) => <li><time class="num">{s.at}</time><p>{s.text}</p></li>}</For></ol>
    <p class="note">It can fill a ticket and never sends one.</p>
  </Sheet>;
