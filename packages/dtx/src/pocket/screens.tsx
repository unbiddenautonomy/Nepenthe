/** The four screens of the phone. Each has one job. */
import { createEffect, createMemo, createSignal, For, Index, onCleanup, Show, type JSX } from 'solid-js';
import type { Order, Position } from '../contract/broker.ts';
import type { Quote } from '../contract/feed.ts';
import { hits } from '../desk/command.ts';
import { loudest, pushesOn } from '../desk/cues.ts';
import { timeText } from '../desk/table.ts';
import { brieflyOf, held, LIVE, profit, stateText, working } from '../panes/blotter.tsx';
import { Chart, Intervals, LensChips } from '../panes/chart.tsx';
import { CueName, Went } from '../panes/cues.tsx';
import { SceneCards } from '../panes/scenes.tsx';
import { Ladder } from '../panes/ladder.tsx';
import { createList, listTitle } from '../panes/lists.tsx';
import { LastOf } from '../panes/parts.tsx';
import { Quote as Depth } from '../panes/quote.tsx';
import { useShell, type PaneUse } from '../shell/state.ts';
import { brief, Change, count, Live, Name, Price, Real, rupees, signed } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { Spark } from '../ui/spark.tsx';
import { createSigns, SignList } from '../panes/signs.tsx';
import { BOOKS, PAGES, usePocket, type Page } from './state.ts';

/** The three lists at hand. The rest, and the visitor's own, are on the sheet beside them. */
const AT_HAND = ['All fifty', 'Moving', 'Held'] as const;
/** Its job: find a name. */
export function Markets(p: { use: PaneUse }): JSX.Element {
  const at = useShell(), pocket = usePocket(), list = createList(p.use), shares = at.about.instruments.filter((i) => i.kind === 'share').map((i) => i.id), other = () => !AT_HAND.some((l) => l === list.on().name) || list.on().of !== 'ready';
  const ups = createMemo(() => shares.filter((id) => list.move(id) > 0).length), downs = createMemo(() => shares.filter((id) => list.move(id) < 0).length);
  const [typed, setTyped] = createSignal<string>(), found = createMemo(() => hits(typed() ?? '', { instruments: at.about.instruments, spaces: [] }, 24).flatMap((h) => (h.do === 'name' ? [h.id] : []))), rows = () => (typed()?.trim() ? found() : list.ids());
  const nothing = () => (typed()?.trim() ? 'No name fits that.' : list.on().of === 'mine' ? 'No names on this list. Open a name, and put it on from the sheet of lists.' : 'Nothing held yet. Pick a name, and Trade writes an order for it.');
  return (
    <section class="screen markets" aria-label="Markets">
      <div class="top"><Show when={typed() === undefined} fallback={<div class="finder"><Icon of="search" /><input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck={false} aria-label="Find a name" placeholder="A name or a sector" ref={(el) => { queueMicrotask(() => { el.focus(); }); }} onInput={(e) => setTyped(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Escape') setTyped(undefined); if (e.key === 'Enter') { const [first] = found(); e.currentTarget.blur(); if (first) at.open('GP', { name: first }); } }} /><button onClick={() => setTyped(undefined)}>Cancel</button></div>}><div class="lists"><Choice label="List" of={AT_HAND} at={other() ? '' : list.on().name} pick={(l) => p.use.choose(l)} /><button class="more" classList={{ on: other() }} aria-haspopup="dialog" aria-label="More lists" onClick={() => pocket.setSheet('lists')}><Icon of="markets" /></button><button class="more" aria-label="Find a name" onClick={() => setTyped('')}><Icon of="search" /></button></div></Show>
        <Show when={!other()} fallback={<p class="which-list">{listTitle(list.on())}</p>}><div class="breadth" style={{ '--share': `${ups() + downs() ? ups() / (ups() + downs()) * 100 : 50}%` }}><span>{ups()} up</span><i aria-hidden="true" /><span>{downs()} down</span></div></Show></div>
      <div class="list"><Show when={typed() === undefined && !other()}><Outside /></Show><For each={rows()} fallback={<p class="empty">{nothing()}</p>}>{(id) => <Row id={id} quote={list.quotes.get(id)!} />}</For></div>
    </section>
  );
}
/** The outside cause that has gone furthest for what is usual of it, and the way to the rest of them and to today's results. */
function Outside(): JSX.Element {
  const at = useShell(), pocket = usePocket(), most = createMemo(() => loudest(at.moves())), telling = () => at.world().results.filter((r) => r.when !== 'this evening').length;
  return <Show when={most()}>{(m) => <button class="onward outside" onClick={() => pocket.setSheet('cues')}><span class="who"><CueName of={m().cue} /><small>{telling() && !at.scene ? `Six more causes, ${telling()} ${telling() === 1 ? 'result' : 'results'}` : 'And six more causes'}</small></span><Went of={m()} /><Icon of="right" /></button>}</Show>;
}
function Row(p: { id: string; quote: () => Quote | undefined }): JSX.Element {
  const at = useShell(), i = at.instrument(p.id), last = () => p.quote()?.last ?? i.previousClose, change = () => (last() / i.previousClose - 1) * 100;
  return (
    <button class="name-row" data-row={p.id} onClick={() => at.open('GP', { name: p.id })}>
      <span class="who"><Name of={p.id} /><small><Show when={i.kind === 'share'} fallback="Index"><Real name={i.name} /></Show></small></span>
      <Spark of={at.sparkOf(p.id)()} way={change()} w={56} h={22} />
      <span class="tally"><Live of={last()}><Price of={last() / 100} /></Live><Change of={change()} after="%" /></span>
    </button>
  );
}

const LATER: Partial<Record<Page, string>> = {
  Options: 'The chain, with calls on the left and puts on the right. It comes with the options desk.',
  News: 'The wire for this name, and what each headline did to the price. It comes with the living market.',
};
/** How far a finger goes across before it turns the page. */
const SWIPE = 56;
/** One name, and a deck of pages for it. The name stays and the view changes. */
export function Deck(p: { shown: () => boolean }): JSX.Element {
  const pocket = usePocket(), on = (page: Page) => () => p.shown() && pocket.page() === page, chart = pocket.use('pocket-chart', 'GP', on('Chart')), depth = pocket.use('pocket-depth', 'Q', on('Depth')), ladder = pocket.use('pocket-ladder', 'LAD', on('Ladder')), writing = () => pocket.sheet() === 'ticket';
  let from: { x: number; y: number } | undefined, tabs!: HTMLDivElement;
  const turn = (by: number) => { const next = PAGES[PAGES.indexOf(pocket.page()) + by]; if (next) pocket.setPage(next); };
  const key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!by) return; e.preventDefault(); turn(by); queueMicrotask(() => tabs.querySelector<HTMLElement>('[aria-selected=true]')?.focus()); };
  return (
    <section class="screen deck" classList={{ writing: writing() }} aria-label="One name"
      onPointerDown={(e) => { from = (e.target as Element).closest('.plot,.rungs') ? undefined : { x: e.clientX, y: e.clientY }; }} onPointerCancel={() => { from = undefined; }}
      onPointerUp={(e) => { if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y; from = undefined; if (Math.abs(x) > SWIPE && Math.abs(x) > 2 * Math.abs(y)) turn(x < 0 ? 1 : -1); }}>
      <header class="title"><Name of={pocket.name()} /><span class="tally"><LastOf id={pocket.name()} /></span></header>
      <div class="pages" role="tablist" aria-label="Pages for this name" ref={tabs} onKeyDown={key}><For each={PAGES}>{(n) => <button role="tab" aria-selected={pocket.page() === n} tabindex={pocket.page() === n ? 0 : -1} onClick={() => pocket.setPage(n)}>{n}</button>}</For></div>
      <div class="page chart-page" hidden={pocket.page() !== 'Chart'}><LensChips at={chart} more={() => pocket.setSheet('lens')} /><div class="chart"><Chart at={chart} phone /><Intervals at={chart} phone /></div></div>
      <Show when={pocket.page() === 'Depth'}><div class="page quote"><Depth at={depth} phone /></div></Show>
      <Show when={pocket.page() === 'Ladder'}><div class="page ladder"><Ladder at={ladder} phone /></div></Show>
      <Show when={pocket.page() === 'About'}><About id={pocket.name()} /></Show>
      <Show when={LATER[pocket.page()]}>{(what) => <div class="page later"><p>{what()}</p></div>}</Show>
    </section>
  );
}

/** Sessions in a year of trading. */
const YEAR = 250;
/** Who the company is, how far it has ranged, and who it is measured against. */
function About(p: { id: string }): JSX.Element {
  return <Show when={p.id} keyed>{(id) => {
    const at = useShell(), i = at.instrument(id), quote = at.quoteOf(id), signs = createSigns(() => id, () => true), pushes = () => pushesOn(id, at.moves()), peers = at.about.instruments.filter((x) => x.industry && x.industry === i.industry && x.id !== id), [year, setYear] = createSignal<{ low: number; high: number }>();
    createEffect(() => { let gone = false; onCleanup(() => { gone = true; }); void at.feed.candles(id, '1d', 0, Infinity).then((all) => { const last = all.slice(-YEAR); if (!gone && last.length) setYear({ low: Math.min(...last.map((c) => c.low)), high: Math.max(...last.map((c) => c.high)) }); }); });
    const place = () => { const y = year(), now = quote()?.last ?? i.previousClose; return y ? Math.max(0, Math.min(1, (now - y.low) / (y.high - y.low || 1))) : 0; }, fact = (name: string, value: JSX.Element) => <div><dt>{name}</dt><dd>{value}</dd></div>;
    return (
      <div class="page about-page">
        <h3><Real name={i.name} /></h3><Show when={i.industry}><p><Real name={i.industry} /></p></Show>
        <Show when={year()}>{(y) => <div class="range"><span><small>A year’s low</small><Price of={y().low / 100} /></span><i style={{ '--at': `${place() * 100}%` }} aria-hidden="true" /><span><small>A year’s high</small><Price of={y().high / 100} /></span></div>}</Show>
        <Show when={pushes().length}><h4>What pushes it from outside</h4><ul class="pushes"><Index each={pushes()}>{(x) => <li><CueName of={x().of.cue} /><Went of={x().of} /><small>{x().way > 0 ? 'lifts it' : 'hurts it'}</small></li>}</Index></ul></Show>
        <Show when={i.kind === 'share'}><h4>Vital signs</h4><SignList of={signs()} name={id} /></Show>
        <dl class="facts-list">
          <Show when={i.weight}>{(w) => fact('Share of the index', <span class="num">{w().toFixed(2)}%</span>)}</Show>
          {fact('Previous close', <Price of={i.previousClose / 100} />)}
          <Show when={quote()?.bandLow}>{fact('It may trade today from', <Price of={quote()!.bandLow / 100} />)}{fact('and up to', <Price of={quote()!.bandHigh / 100} />)}</Show>
          {fact('Traded today', <span class="num">{brief(quote()?.volume ?? 0)}</span>)}{fact('Smallest step', <Price of={i.tick / 100} />)}
        </dl>
        <Show when={peers.length}><h4>In the same trade</h4><div class="list"><For each={peers}>{(x) => <Row id={x.id} quote={at.quoteOf(x.id)} />}</For></div></Show>
      </div>
    );
  }}</Show>;
}

/** A name, a line under it, and what stands at the end. */
function Line(p: { of: string; small: JSX.Element; children: JSX.Element }): JSX.Element { const at = useShell(); return <button class="name-row" onClick={() => at.open('GP', { name: p.of })}><span class="who"><Name of={p.of} /><small>{p.small}</small></span><span class="tally">{p.children}</span></button>; }

/** Its job: get out, or stay in. */
export function Positions(): JSX.Element {
  const at = useShell(), pocket = usePocket(), total = () => at.account().positions.reduce((a, x) => a + profit(x), 0), titles = { Held: () => held(at).length, Orders: () => working(at).length, Trades: () => at.account().fills.length };
  const keys = createMemo(() => at.account().positions.filter((x) => x.qty !== 0).map((x) => `${x.instrument} ${x.product}`), undefined, { equals: (a, b) => a.join() === b.join() }), orders = createMemo(() => at.account().orders.map((o) => o.id).reverse(), undefined, { equals: (a, b) => a.length === b.length });
  const exit = (x: Position) => at.write({ instrument: x.instrument, side: x.qty > 0 ? 'sell' : 'buy', type: 'market', product: x.product, qty: Math.abs(x.qty) });
  const cancel = async (id: number) => { const ack = await at.broker.cancel(id); if (!ack.ok) at.say(ack.refusal.says); };
  // The account arrives whole each time, so what has already traded is told apart by its number, or every row would be a new one under the thumb.
  const fills = createMemo(() => { const n = at.account().fills.length; return Array.from({ length: Math.min(200, n) }, (_, i) => n - 1 - i); }, undefined, { equals: (a, b) => a.length === b.length && a[0] === b[0] });
  return (
    <section class="screen positions" aria-label="Positions">
      <button class="worth" onClick={() => pocket.setSheet('account')}><small>Today, after charges</small><Change of={total()} show={(n) => `₹${rupees(n)}`} /><span>₹{rupees(at.account().funds.free / 100)} free<Icon of="right" /></span></button>
      <div class="top"><div class="choice" role="radiogroup" aria-label="What to list"><For each={BOOKS}>{(b) => <button role="radio" aria-checked={pocket.book() === b} onClick={() => pocket.setBook(b)}>{b}<Show when={titles[b]()}>{(n) => <i>{n()}</i>}</Show></button>}</For></div></div>
      <div class="list">
        <Show when={pocket.book() === 'Held'}><For each={keys()} fallback={<p class="empty">Nothing held. Pick a name in Markets to start.</p>}>{(key) => { let was!: Position; const x = () => (was = at.account().positions.find((y) => `${y.instrument} ${y.product}` === key) ?? was); return (
          <div><Line of={x().instrument} small={<>{signed(x().qty, count)} at {rupees(x().average / 100)}{x().product === 'delivery' ? ', to keep' : ''}</>}><Change of={profit(x())} /></Line><button class="out" aria-label={`Close ${named(x().instrument)}`} onClick={() => exit(x())}>Exit</button><button class="out others" aria-label={`More for ${named(x().instrument)}: its stop, its target, and other ways out`} onClick={() => pocket.hold(key)}><Icon of="more" /></button></div>
        ); }}</For></Show>
        <Show when={pocket.book() === 'Orders'}><For each={orders()} fallback={<p class="empty">No orders yet. One you send stands here until it fills.</p>}>{(id) => { const o = (): Order => at.account().orders[id - 1]!, r = () => o().request; return (
          <div><Line of={r().instrument} small={stateText(at, o())}><span class={`num ${r().side === 'buy' ? 'up' : 'down'}`}>{r().side === 'buy' ? 'Buy' : 'Sell'} {count(r().qty)}</span><small>{brieflyOf(r())}</small></Line><Show when={LIVE.has(o().state)}><button class="out" aria-label={`Cancel the order for ${named(r().instrument)}`} onClick={() => void cancel(id)}>Cancel</button></Show></div>
        ); }}</For></Show>
        <Show when={pocket.book() === 'Trades'}><For each={fills()} fallback={<p class="empty">No trades yet.</p>}>{(n) => { const f = at.account().fills[n]!; return <div><Line of={f.instrument} small={timeText(f.time, 'clock')}><span class={`num ${f.side === 'buy' ? 'up' : 'down'}`}>{f.side === 'buy' ? 'Bought' : 'Sold'} {count(f.qty)}</span><small>at {rupees(f.px / 100)}</small></Line></div>; }}</For></Show>
      </div>
    </section>
  );
}

/** Its job: start something that fits the time you have. */
export const Play = (): JSX.Element => <section class="screen play" aria-label="Play"><div class="top"><h3>Play</h3></div><div class="list"><SceneCards phone /></div></section>;
