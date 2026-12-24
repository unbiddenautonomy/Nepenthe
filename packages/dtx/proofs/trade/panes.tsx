/** The five panes of the Trade workspace, drawn from the sample. */
import { createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { OrderChip } from '../../src/ui/chip.tsx';
import { Change, count, Name, Price, rupees, signed } from '../../src/ui/figures.tsx';
import { Icon } from '../../src/ui/icons.tsx';
import { Choice, Pane } from '../../src/ui/pane.tsx';
import { Spark } from './frame.tsx';
import { charges, ladder, LAST, NAME, orders, positions, rows, SIMULATED } from './sample.ts';

const named = (id: string) => <Name of={id} simulated={SIMULATED} />;

export function Watchlist(): JSX.Element {
  const [at, setAt] = createSignal(NAME), [list, setList] = createSignal<'Nifty 50' | 'Mine' | 'Held'>('Nifty 50');
  const shown = () => (list() === 'Nifty 50' ? rows : list() === 'Held' ? rows.filter((r) => r.held) : rows.filter((_, i) => i % 6 === 0));
  return (
    <Pane title="Watchlist" class="watch" link={1} tools={<Choice label="List" of={['Nifty 50', 'Mine', 'Held']} at={list()} pick={setList} class="quiet" />}>
      <div class="table" role="grid" aria-label="Names on this list">
        <div class="heads" role="row"><span role="columnheader">Name</span><span role="columnheader" class="line">Today</span><span role="columnheader">Last</span><span role="columnheader">Change</span></div>
        <div class="scroll">
          <For each={shown()}>{(r) => (
            <div class="row" role="row" aria-selected={at() === r.id} onClick={() => setAt(r.id)}>
              <span role="gridcell" title={r.name}>{named(r.id)}<Show when={r.news}><i class="dot news" title="In the news today" /></Show><Show when={r.held}><i class="dot held" title="You hold this" /></Show></span>
              <span role="gridcell" class="line"><Spark path={r.path} way={r.change} /></span>
              <span role="gridcell"><Price of={r.last} /></span><span role="gridcell"><Change of={r.change} after="%" /></span>
              <span class="quick"><button data-side="B">B</button><button data-side="S">S</button><button>D</button></span>
            </div>
          )}</For>
        </div>
        <p class="hint"><kbd>B</kbd> buys, <kbd>S</kbd> sells, <kbd>D</kbd> opens the depth</p>
      </div>
    </Pane>
  );
}

export function Ticket(): JSX.Element {
  const [side, setSide] = createSignal<'Buy' | 'Sell'>('Buy'), [product, setProduct] = createSignal<'Intraday' | 'Delivery'>('Intraday'), [type, setType] = createSignal<'Market' | 'Limit' | 'SL' | 'SL-M'>('Limit');
  const [qty, setQty] = createSignal(100), [price, setPrice] = createSignal(1384.5);
  const keyed = (e: KeyboardEvent) => { if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return; if (e.key === 'b') setSide('Buy'); if (e.key === 's') setSide('Sell'); };
  onMount(() => { addEventListener('keydown', keyed); onCleanup(() => removeEventListener('keydown', keyed)); });
  const stop = () => (side() === 'Buy' ? 1376.5 : 1391.5), target = () => (side() === 'Buy' ? 1394 : 1374);
  const at = () => (type() === 'Market' ? LAST : price()), value = () => qty() * at(), way = () => (side() === 'Buy' ? 1 : -1);
  const box = (label: string, value: () => number, show: (n: number) => string, move: (n: number) => void, by: number) => (
    <label class="field"><span>{label}</span><span class="box"><button tabIndex={-1} aria-label={`Less ${label.toLowerCase()}`} onClick={() => move(-by)}><Icon of="minus" /></button><input inputMode="decimal" value={show(value())} /><button tabIndex={-1} aria-label={`More ${label.toLowerCase()}`} onClick={() => move(by)}><Icon of="plus" /></button></span></label>
  );
  return (
    <Pane title="Order ticket" class={`ticket ${side() === 'Buy' ? 'buy' : 'sell'}`} link={1} about={named(NAME)}>
      <div class="form">
        <div class="sides" role="radiogroup" aria-label="Side"><For each={['Buy', 'Sell'] as const}>{(s) => <button role="radio" aria-checked={side() === s} data-side={s[0]} onClick={() => setSide(s)}><kbd>{s[0]}</kbd>{s}</button>}</For></div>
        <div class="pair"><Choice label="Product" of={['Intraday', 'Delivery']} at={product()} pick={setProduct} /><Choice label="Type" of={['Market', 'Limit', 'SL', 'SL-M']} at={type()} pick={setType} /></div>
        <div class="pair">{box('Shares', qty, count, (n) => setQty(Math.max(10, qty() + n)), 10)}{box('Price', at, rupees, (n) => setPrice(Math.round((price() + n) * 10) / 10), 0.1)}</div>
        <div class="pair small"><div class="keys"><For each={[50, 100, 250]}>{(n) => <button onClick={() => setQty(n)}>{n}</button>}</For><button title="Work the size out from the rupees you choose to risk">By risk</button></div>
          <div class="keys"><button onClick={() => setPrice(1386)}>Bid</button><button onClick={() => setPrice(1386.5)}>Ask</button><button onClick={() => setPrice(LAST)}>Last</button></div></div>
        <div class="pair">{box('Stop', stop, rupees, () => {}, 0.1)}{box('Target', target, rupees, () => {}, 0.1)}</div>
        <dl>
          <div><dt>Margin</dt><dd class="num">₹{rupees(value() / (product() === 'Intraday' ? 5 : 1))}</dd></div>
          <div><dt>Charges</dt><dd class="num">₹{rupees(charges(side(), value()))}</dd></div>
          <div><dt>Cost to fill</dt><dd class="num">{type() === 'Market' ? `₹${rupees(qty() * 0.1)}` : 'None'}</dd></div>
          <div><dt>At risk</dt><dd class="num">₹{rupees(Math.max(0, way() * (at() - stop())) * qty())}</dd></div>
        </dl>
        <ul class="cautions" aria-label="Before you send"><li>{side() === 'Buy' ? 'You would hold 300. This raises the risk on a trade you are already in.' : 'You would hold 100. This takes the profit on half the trade.'}</li><li>Your price is <span class="num">{rupees(Math.abs(LAST - at()))}</span> from the last trade, so it may not fill.</li></ul>
        <button class="send" data-side={side()[0]}><span>{side()} {count(qty())} at {type() === 'Market' ? 'market' : rupees(at())}</span><kbd>Enter</kbd></button>
      </div>
    </Pane>
  );
}

export function Ladder(): JSX.Element {
  const most = Math.max(...ladder.map((r) => Math.max(r.bid, r.ask))), busiest = Math.max(...ladder.map((r) => r.traded));
  const mine = (price: number) => orders.find((o) => o.type === 'Limit' && o.price === price);
  let holder!: HTMLDivElement;
  onMount(() => {
    const centre = () => { const last = holder.querySelector<HTMLElement>('[data-last]')!; holder.scrollTop = last.offsetTop - holder.offsetTop - (holder.clientHeight - last.offsetHeight) / 2; };
    const watch = new ResizeObserver(centre);
    watch.observe(holder);
    onCleanup(() => watch.disconnect());
  });
  return (
    <Pane title="Ladder" class="ladder" link={1} about={<span class="quiet">₹0.50 a row</span>} tools={<button class="tool" title="Centre on the last price (C)" aria-label="Centre on the last price"><Icon of="target" /></button>}>
      <div class="table">
        <div class="heads"><span>Yours</span><span>Bid</span><span>Price</span><span>Ask</span><span>Traded</span></div>
        <div class="scroll" ref={holder}>
          <For each={ladder}>{(r) => (
            <div class="row" data-last={Math.abs(r.price - 1386.5) < 0.01 ? '' : undefined} data-half={r.price % 1 ? '' : undefined}>
              <span><Show when={mine(r.price)}>{(o) => <OrderChip order={o()} bare />}</Show></span>
              <button class="size bid" style={{ '--part': r.bid / most }} disabled={!r.bid}>{r.bid ? count(r.bid) : ''}</button>
              <span class="num price">{rupees(r.price)}</span>
              <button class="size ask" style={{ '--part': r.ask / most }} disabled={!r.ask}>{r.ask ? count(r.ask) : ''}</button>
              <span class="num traded" style={{ '--part': r.traded / busiest }}>{r.traded > 999 ? `${(r.traded / 1000).toFixed(1)}k` : r.traded}</span>
            </div>
          )}</For>
        </div>
      </div>
    </Pane>
  );
}

export function Blotter(): JSX.Element {
  const [tab, setTab] = createSignal('Positions');
  const tabs: [string, number?][] = [['Positions', 3], ['Orders', 3], ['Trades', 7], ['Funds'], ['Alerts', 2]], profit = (p: (typeof positions)[number]) => (p.last - p.average) * p.qty - p.cost;
  const total = positions.reduce((a, p) => a + profit(p), 0);
  return (
    <Pane title="Blotter" class="blotter" about={
      <div class="tabs" role="tablist"><For each={tabs}>{([name, n]) => <button role="tab" aria-selected={tab() === name} onClick={() => setTab(name)}>{name}<Show when={n}><i>{n}</i></Show></button>}</For></div>
    } tools={<button class="exit">Exit all</button>}>
      <Show when={tab() === 'Positions'} fallback={<Show when={tab() === 'Orders'} fallback={<p class="empty">Not drawn for this test. {tab()} uses the same rows.</p>}>
        <div class="table orders"><For each={orders}>{(o) => <div class="row"><span class="num">10:46</span>{named(NAME)}<OrderChip order={o} /><span class="quiet">{o.type === 'Limit' ? 'Working, 4,210 shares ahead' : 'Waiting on the position'}</span></div>}</For></div>
      </Show>}>
        <div class="table holdings">
          <div class="heads"><span>Name</span><span class="wide">Product</span><span>Shares</span><span>Average</span><span>Last</span><span class="wide">Stop</span><span class="wide">Target</span><span>Profit after charges</span><span /></div>
          <For each={positions}>{(p) => (
            <div class="row"><span>{named(p.id)}</span><span class="wide quiet">{p.product}</span><span class="num">{signed(p.qty, count)}</span><span><Price of={p.average} /></span><span><Price of={p.last} /></span>
              <span class="wide">{p.stop ? <Price of={p.stop} /> : <span class="quiet">None</span>}</span><span class="wide">{p.target ? <Price of={p.target} /> : <span class="quiet">None</span>}</span>
              <span><Change of={profit(p)} /></span><span class="acts"><button>Exit</button><button>Add</button><button class="wide">Reverse</button></span></div>
          )}</For>
          <div class="row sum"><span>All positions</span><span class="wide" /><span /><span /><span /><span class="wide" /><span class="wide" /><span><Change of={total} /></span><span /></div>
        </div>
      </Show>
    </Pane>
  );
}
