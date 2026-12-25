/** The screens of the pocket desk. Each has one job. */
import { createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { Change, count, Name, Price, rupees, signed } from '../../src/ui/figures.tsx';
import { Icon } from '../../src/ui/icons.tsx';
import { Choice } from '../../src/ui/pane.tsx';
import { Spark } from '../trade/frame.tsx';
import { rows, SIMULATED } from '../trade/sample.ts';
import { PhoneChart, type Mark } from './chart.tsx';
import { evidence, type Evidence, type LensName } from './lenses.ts';
import { LeanBar } from './parts.tsx';
import { company, pressureCase, snap } from './sample.ts';
import { PAGES, type Page, type Pocket } from './state.ts';

export const named = (id: string): JSX.Element => <Name of={id} simulated={SIMULATED} />;

/** Its job: find a name. */
export function Markets(p: { at: Pocket }): JSX.Element {
  const [list, setList] = createSignal<'All fifty' | 'Moving' | 'Held'>('All fifty'), up = rows.filter((r) => r.change > 0).length;
  const shown = () => (list() === 'All fifty' ? rows : list() === 'Moving' ? [...rows].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 12) : rows.filter((r) => p.at.holdings().some((h) => h.of === r.id)));
  return (
    <section class="screen markets" aria-label="Markets">
      <div class="top"><Choice label="List" of={['All fifty', 'Moving', 'Held']} at={list()} pick={setList} />
        <div class="breadth" style={{ '--share': `${up / rows.length * 100}%` }}><span>{up} up</span><i aria-hidden="true" /><span>{rows.length - up} down</span></div></div>
      <div class="list">
        <For each={shown()}>{(r) => (
          <button class="name-row" onClick={() => p.at.open(r.id)}>
            <span class="who">{named(r.id)}<small>{r.news ? <em>In the news today</em> : r.name}</small></span>
            <Spark path={r.path} way={r.change} />
            <span class="figures"><Price of={r.last} /><Change of={r.change} after="%" /></span>
          </button>
        )}</For>
      </div>
    </section>
  );
}

/** Eight marks, one for each question. Up or down from the middle where a row leans, and filled from the foot where it describes. */
export const Meter = (p: { of: Evidence }): JSX.Element =>
  <span class="meter" classList={{ up: p.of.leans && p.of.at > 0, down: p.of.leans && p.of.at < 0, full: !p.of.leans }} aria-hidden="true">
    <For each={p.of.leans ? [2, 1, 0, -1, -2] : [2, 1, 0]}>{(n) => <i classList={{ on: p.of.leans ? n === 0 || Math.sign(n) === Math.sign(p.of.at) && Math.abs(n) <= Math.abs(p.of.at) : n <= p.of.at, mid: p.of.leans && n === 0 }} />}</For></span>;
export const SHORT: Record<LensName, string> = { Price: 'Price', Trend: 'Trend', Momentum: 'Mom', Volatility: 'Vol', Participation: 'Part', Pressure: 'Press', Positioning: 'Posn', 'Relative strength': 'Rel', News: 'News' };
const FIRST: LensName[] = ['Price', 'Trend', 'Momentum', 'Pressure'];

function ChartPage(p: { at: Pocket; look: string }): JSX.Element {
  const { at } = p, writing = () => at.sheet() === 'ticket', board = () => evidence(at.now()), other = () => !FIRST.includes(at.lens());
  const marks = (): Mark[] => {
    const h = at.held(), mine = at.orders().filter((o) => o.of === at.id()), out: Mark[] = [];
    if (h) out.push({ id: -1, kind: 'held', side: h.qty > 0 ? 'B' : 'S', price: h.average, tag: () => <span class="chip held"><b>{h.qty > 0 ? 'Long' : 'Short'} {count(Math.abs(at.held()?.qty ?? 0))}</b><Change of={(at.now().last - (at.held()?.average ?? 0)) * (at.held()?.qty ?? 0)} show={(n) => count(Math.round(n))} /></span> });
    for (const o of mine) { const id = o.id; out.push({ id, kind: 'working', side: o.side === 'Buy' ? 'B' : 'S', price: o.price, tag: () => <span class="chip" data-side={o.side[0]}><b>{o.type === 'Limit' ? `${o.side} ${count(o.qty)}` : o.type}</b></span> }); }
    if (writing()) out.push({ id: 0, kind: 'draft', side: at.side() === 'Buy' ? 'B' : 'S', price: at.at(), tag: () => <span class="chip draft"><b>{at.side()} {count(at.qty())}</b><span>{rupees(at.at())}</span></span> });
    return out;
  };
  return (
    <div class="page chart-page" classList={{ writing: writing() }}>
      <div class="lenses" role="radiogroup" aria-label="Lens">
        <For each={FIRST}>{(l) => <button role="radio" aria-checked={at.lens() === l} onClick={() => at.setLens(l)}><span>{l}</span></button>}</For>
        <button aria-haspopup="dialog" class="more" classList={{ on: other() }} onClick={() => at.setSheet('lenses')}><span>{other() ? (at.lens() === 'Relative strength' ? 'Relative' : at.lens()) : 'More'}<Icon of="down" /></span></button>
      </div>
      <PhoneChart of={at.now()} lens={at.lens()} look={p.look} marks={marks()} calm={writing()} still={at.still} turn={at.turn} move={at.moveOrder} />
      <button class="strip" aria-label="Open the evidence board" onClick={() => at.setSheet('evidence')}><For each={board()}>{(e) => <span classList={{ on: at.lens() === e.of }}><Meter of={e} />{SHORT[e.of]}</span>}</For></button>
    </div>
  );
}

function Depth(p: { at: Pocket }): JSX.Element {
  const [levels, setLevels] = createSignal(5), c = () => p.at.now(), most = () => Math.max(...[...c().bids, ...c().asks].slice(0, 40).map((l) => l.qty));
  const total = (way: 'bids' | 'asks') => c()[way].reduce((a, l) => a + l.qty, 0) * 31, day = () => c().bars.slice(-107), share = () => total('bids') / (total('bids') + total('asks'));
  const facts = (): [string, string][] => { const b = day(), v = b.reduce((a, x) => a + x.volume, 0); return [['Open', rupees(b[0]!.open)], ['Previous close', rupees(c().before)], ['High', rupees(Math.max(...b.map((x) => x.high)))], ['Low', rupees(Math.min(...b.map((x) => x.low)))], ['Average', rupees(b.reduce((a, x) => a + x.close * x.volume, 0) / v)], ['Volume', `${(v / 1e5).toFixed(2)} lakh`], ['Upper circuit', rupees(snap(c().before * 1.1, c().tick))], ['Lower circuit', rupees(snap(c().before * 0.9, c().tick))]]; };
  const half = (way: 'bids' | 'asks') => <div class={way}><div class="heads"><span>{way === 'bids' ? 'Bid' : 'Ask'}</span><span>Orders</span><span>Shares</span></div>
    <For each={c()[way].slice(0, levels())}>{(l) => <button style={{ '--part': l.qty / most() }} onClick={() => p.at.write(way === 'bids' ? 'Buy' : 'Sell', l.price)}><span class="num">{rupees(l.price)}</span><span class="num quiet">{l.orders}</span><span class="num">{count(l.qty)}</span></button>}</For></div>;
  return (
    <div class="page depth-page">
      <div class="pressure"><p>{pressureCase(c())}</p><LeanBar of="Waiting" at={c().pressure.Waiting} /><LeanBar of="Changing" at={c().pressure.Changing} /><LeanBar of="Done" at={c().pressure.Done} /><p class="note">Thick is the last ten seconds, thin the last minute.</p></div>
      <div class="halves">{half('bids')}{half('asks')}</div>
      <div class="totals" style={{ '--share': `${share() * 100}%` }}><span class="num">{count(total('bids'))}</span><i aria-hidden="true" /><span class="num">{count(total('asks'))}</span><small>All buy orders</small><small>All sell orders</small></div>
      <button class="wide" onClick={() => setLevels(levels() === 5 ? 20 : 5)}>{levels() === 5 ? 'Show twenty levels' : 'Show five levels'}</button>
      <dl><For each={facts()}>{([k, v]) => <div><dt>{k}</dt><dd class="num">{v}</dd></div>}</For></dl>
    </div>
  );
}

/** Tall enough for a thumb. A tap on a size writes the order on the ticket, and nothing is sent from here. */
function Ladder(p: { at: Pocket }): JSX.Element {
  let holder!: HTMLDivElement;
  const c = () => p.at.now(), most = () => Math.max(...c().ladder.map((r) => Math.max(r.bid, r.ask))), near = (price: number) => p.at.orders().filter((o) => o.of === p.at.id() && o.price >= price - 1e-6 && o.price < price + c().step - 1e-6);
  const inside = (row: { price: number }) => { const h = p.at.held(); return h && h.average >= row.price && h.average < row.price + c().step; };
  const centre = () => { const last = holder.querySelector<HTMLElement>('[data-last]'); if (last) holder.scrollTop = last.offsetTop - (holder.clientHeight - last.offsetHeight) / 2; };
  onMount(() => { const watch = new ResizeObserver(centre); watch.observe(holder); onCleanup(() => watch.disconnect()); });
  const cell = (r: { price: number }, qty: number, way: 'bid' | 'ask') => <button class={`size ${way}`} disabled={!qty} style={{ '--part': qty / most() }} aria-label={qty ? `${way === 'bid' ? 'Buy' : 'Sell'} at ${rupees(r.price)}, ${count(qty)} waiting` : undefined} onClick={() => p.at.write(way === 'bid' ? 'Buy' : 'Sell', r.price)}>{qty ? count(qty) : ''}</button>;
  return (
    <div class="page ladder-page">
      <div class="press" aria-label="Pressure over the last ten seconds"><LeanBar short of="Waiting" at={c().pressure.Waiting} /><LeanBar short of="Changing" at={c().pressure.Changing} /><LeanBar short of="Done" at={c().pressure.Done} /></div>
      <div class="heads"><span>Tap to buy</span><span>₹{rupees(c().step)} a row</span><span>Tap to sell</span></div>
      <div class="rungs" ref={holder}>
        <For each={c().ladder}>{(r, i) => (
          <div class="rung" data-last={r.ask && c().ladder[i() + 1]?.bid ? '' : undefined}>
            {cell(r, r.bid, 'bid')}<span class="num price" classList={{ held: !!inside(r) }}>{rupees(r.price)}</span>{cell(r, r.ask, 'ask')}
            <For each={near(r.price)}>{(o) => <span class="chip mine" data-side={o.side[0]}><b>{o.type}</b></span>}</For>
          </div>
        )}</For>
      </div>
      <button class="recentre" aria-label="Centre on the last price" onClick={centre}><Icon of="target" /></button>
    </div>
  );
}

const LATER: Partial<Record<Page, string>> = { Options: 'The chain, with calls on the left and puts on the right.', News: 'The wire for this name, and what each headline did to the price.', About: 'Sector, index weight, coming events and peers.' };
/** One name, and a deck of pages for it. The name stays and the view changes. */
export function Deck(p: { at: Pocket; look: string }): JSX.Element {
  const { at } = p, writing = () => at.sheet() === 'ticket';
  let from: { x: number; y: number } | undefined;
  const turn = (by: number) => { const next = PAGES[PAGES.indexOf(at.page()) + by]; if (next) at.setPage(next); };
  return (
    <section class="screen deck" classList={{ writing: writing() }} aria-label="The name deck"
      onPointerDown={(e) => { from = (e.target as Element).closest('.plot') ? undefined : { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => { if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y; from = undefined; if (Math.abs(x) > 56 && Math.abs(x) > 2 * Math.abs(y)) turn(x < 0 ? 1 : -1); }}>
      <header class="who"><span title={at.now().name}>{named(at.id())}</span><span class="figures"><Price of={at.now().last} /><Change of={at.now().change} after="%" /></span></header>
      <div class="pages" role="tablist" aria-label="Pages for this name"><For each={PAGES}>{(n) => <button role="tab" aria-selected={at.page() === n} onClick={() => at.setPage(n)}>{n}</button>}</For></div>
      <Show when={at.page() === 'Chart'}><ChartPage at={at} look={p.look} /></Show>
      <Show when={at.page() === 'Depth'}><Depth at={at} /></Show>
      <Show when={at.page() === 'Ladder'}><Ladder at={at} /></Show>
      <Show when={LATER[at.page()]}>{(what) => <div class="page later"><p>{what()}</p><p class="note">This page is not drawn for the look test.</p></div>}</Show>
    </section>
  );
}

/** Its job: get out, or stay in. */
export function Positions(p: { at: Pocket }): JSX.Element {
  const worth = (h: ReturnType<Pocket['holdings']>[number]) => (company(h.of).last - h.average) * h.qty - h.cost, total = () => p.at.holdings().reduce((a, h) => a + worth(h), 0);
  return (
    <section class="screen positions" aria-label="Positions">
      <div class="sum"><small>Today, after charges</small><Change of={total()} show={(n) => `₹${rupees(n)}`} /></div>
      <div class="list"><For each={p.at.holdings()} fallback={<p class="empty">Nothing held. Pick a name in Markets to start.</p>}>{(h) => (
        <div><button class="name-row" onClick={() => p.at.open(h.of)}><span class="who">{named(h.of)}<small>{signed(h.qty, count)} at {rupees(h.average)}</small></span><span class="figures"><Change of={worth(h)} /></span></button><button class="out" aria-label={`Exit ${h.of}`} onClick={() => p.at.exit(h.of)}>Exit</button></div>
      )}</For></div>
    </section>
  );
}

const SHORTER: [string, string, string][] = [['Today’s market', 'Everyone gets the same day', '12 min'], ['Spot the spoof', 'Pick the false wall on a ladder', '1 min'], ['Career', 'Twenty sessions in, on the second licence', 'Season']];
/** Its job: start something that fits the time you have. */
export function Play(p: { at: Pocket }): JSX.Element {
  // The scene's morning, a rumour, and two ways it can go.
  const told = [[0, 62], [14, 58], [26, 64], [38, 60], [52, 66], [64, 61], [78, 65], [92, 60], [106, 63], [120, 61], [132, 40], [144, 31], [156, 34], [168, 27], [180, 30]], path = told.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
  return (
    <section class="screen play" aria-label="Play">
      <article class="scene">
        <svg viewBox="0 0 320 124" aria-hidden="true"><path class="floor" d="M0 98H320" /><path class="then" d={path} /><path class="up" d="M180 30C214 22 252 18 306 12" /><path class="down" d="M180 30C206 44 236 74 306 82" /><path class="when" d="M120 10V98" /><circle cx="120" cy="61" r="3.5" /><circle class="now" cx="180" cy="30" r="5" /><text x="112" y="116">Rumour</text><text x="306" y="116" text-anchor="end">Five minutes</text></svg>
        <h2>True or false</h2>
        <p>Talk says {named('LT')} has won a large order. Trade it before anyone confirms.</p>
        <ul><li><i class="medal gold" />Right side, and out within ₹200 of the best exit</li><li><i class="medal silver" />Right side, with a stop in place</li><li><i class="medal bronze" />Finished with less than ₹1,000 lost</li></ul>
        <button class="start" onClick={() => p.at.say('This is a look test, so the scene does not run yet.')}><Icon of="play" />Play, 5 minutes</button>
      </article>
      <div class="list"><For each={SHORTER}>{([name, what, long]) => <button class="name-row" onClick={() => p.at.say(`${name} is not drawn for the look test.`)}><span class="who"><b>{name}</b><small>{what}</small></span><span class="long">{long}</span></button>}</For></div>
    </section>
  );
}
