/** What lies between two sessions: the evening's papers, and the card for a visitor whose account goes on from an earlier day. */
import { createResource, For, Show, type JSX } from 'solid-js';
import type { Flow, Papers } from '../contract/feed.ts';
import type { Away } from '../contract/play.ts';
import { timeText } from '../desk/table.ts';
import { Change, count, Name } from '../ui/figures.tsx';
import { Card, inRupees } from './stage.tsx';
import { useShell } from './state.ts';
import { dateText } from './strip.tsx';

const CRORE = 1e9;
/** Names one after another, with a word before the last. */
const Names = (p: { of: readonly string[] }): JSX.Element => <For each={p.of}>{(id, i) => <>{i() === 0 ? '' : i() === p.of.length - 1 ? ' and ' : ', '}<Name of={id} /></>}</For>;
/** What one side did in all, in crores as the papers have it. */
const Side = (p: { who: string; of: Flow }): JSX.Element => { const net = () => p.of.bought - p.of.sold; return <span><b>{p.who}</b> <span class={net() < 0 ? 'down' : 'up'}>{net() < 0 ? 'sold' : 'bought'} ₹{count(Math.round(Math.abs(net()) / CRORE))} crore</span> more than they {net() < 0 ? 'bought' : 'sold'}</span>; };
/** At most this many names of companies that tell their results. */
const TOLD = 4;
function Told(p: { of: Papers; due?: string }): JSX.Element {
  const all = () => p.of.due.slice(0, TOLD), more = () => p.of.due.length - all().length;
  return (
    <ul class="papers">
      <li><Side who="Foreign institutions" of={p.of.flows.foreign} />. <Side who="Those at home" of={p.of.flows.domestic} />.</li>
      <For each={p.of.blocks}>{(b) => <li><b>A block</b> of {count(b.qty)} <Name of={b.instrument} /> changed hands at ₹{count(Math.round(b.px / 100))}.</li>}</For>
      <Show when={p.due && p.of.due.length}><li><b>{p.due}</b> <Names of={all()} />{more() > 0 ? `, and ${more()} more` : ''}.</li></Show>
    </ul>
  );
}

/** The papers of a day that has just ended. A day that was broken off has none yet. */
export function Evening(): JSX.Element {
  const at = useShell(), [papers] = createResource(async () => (await at.feed.papers(1)).find((x) => x.date === at.clock().date));
  return <Show when={papers()}>{(x) => <section class="evening"><h4>This evening’s papers</h4><Told of={x()} due="Results next" /></section>}</Show>;
}

/** What the market did while the visitor was away, and what it did to what they hold. */
export function Back(p: { of: Away }): JSX.Element {
  const at = useShell(), { missed, from, index, holds } = p.of, [papers] = createResource(async () => (await at.feed.papers(1)).at(-1));
  const row = ({ instrument, was, qty }: { instrument: string; was: number; qty?: number }): JSX.Element => {
    const quote = at.quoteOf(instrument), last = () => quote()?.last ?? was;
    return <li><span class="who"><Name of={instrument} /><Show when={qty}>{(n) => <small>{count(n())} shares</small>}</Show></span><Change of={(last() / was - 1) * 100} after="%" /><span class="num made">{qty ? inRupees((last() - was) * qty) : ''}</span></li>;
  };
  return (
    <Card label="Since you were here" class="greeting back" escape={() => at.greet(false)}>
      <header><small>{dateText(at.clock().date)}</small><h3>{missed ? `The market ran ${missed === 1 ? 'a session' : `${count(missed)} sessions`} without you` : 'A new session'}</h3></header>
      <p class="running"><i class="light" aria-hidden="true" /><Show when={!at.early()} fallback="Playing the morning so far"><time class="num">{timeText(at.clock().time, 'clock')}</time><span>Since the close of {dateText(from)}</span></Show></p>
      <ul class="since">{index ? row(index) : ''}{holds.map(row)}</ul>
      <Show when={papers()}>{(x) => <section class="evening"><h4>Last evening’s papers</h4><Told of={x()} due="Results today" /></section>}</Show>
      <footer><button data-first class="main" onClick={() => at.greet(false)}>Go on trading</button></footer>
    </Card>
  );
}
