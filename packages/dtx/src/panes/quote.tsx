import { For, Show, type JSX } from 'solid-js';
import type { Side } from '../contract/broker.ts';
import type { Level, Paise } from '../contract/feed.ts';
import { caseOf, wayOf, type Lean } from '../desk/pressure.ts';
import { timeText, type Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { brief, Change, count, Live, Price, Real, rupees } from '../ui/figures.tsx';
import { Choice } from '../ui/pane.tsx';
import { createBook, DEEP, FIVE, type Book } from './book.ts';
import { createPulls, Pulls } from './crowd.tsx';
import { TapeOf } from './tape.tsx';

/** Buyers on one side and sellers on the other, with how many orders stand at each price. A tap on a level writes an order at that price. */
export function Depth(p: { bids: readonly Level[]; asks: readonly Level[]; levels: number; take?: (side: Side, px: Paise) => void }): JSX.Element {
  const rows = () => Array.from({ length: p.levels }, (_, i) => i), most = () => Math.max(1, ...p.bids.slice(0, p.levels).map((l) => l.qty), ...p.asks.slice(0, p.levels).map((l) => l.qty));
  const side = (l: () => Level | undefined, way: 'bid' | 'ask') => {
    const cells = <><span class={`num ${way === 'bid' ? 'up' : 'down'}`}>{l() ? rupees(l()!.px / 100) : ''}</span><span class="num quiet">{l()?.orders ?? ''}</span><span class="num">{l() ? count(l()!.qty) : ''}</span></>, style = () => ({ '--part': (l()?.qty ?? 0) / most() });
    return <Show when={p.take} fallback={<div class={`side ${way}`} style={style()}>{cells}</div>}>{(take) => <button tabindex="-1" class={`side ${way}`} style={style()} disabled={!l()} aria-label={l() ? `${way === 'bid' ? 'Buy' : 'Sell'} at ${rupees(l()!.px / 100)}. ${count(l()!.qty)} shares wait there in ${count(l()!.orders)} orders` : 'Nothing at this level'} onClick={() => take()(way === 'bid' ? 'buy' : 'sell', l()!.px)}>{cells}</button>}</Show>;
  };
  const heads = (way: 'bid' | 'ask') => <div class={`side ${way}`}><span>{way === 'bid' ? 'Bid' : 'Ask'}</span><span title="Orders standing at that price">Orders</span><span>Shares</span></div>;
  return (
    <div class="depth" role="group" aria-label={`The ${p.levels} best prices of each side`}>
      <div class="heads">{heads('bid')}{heads('ask')}</div>
      <For each={rows()}>{(i) => <div class="level">{side(() => p.bids[i], 'bid')}{side(() => p.asks[i], 'ask')}</div>}</For>
    </div>
  );
}
/** Every share that waits, near or far. It counts orders that may never trade, so it is the weakest thing on this screen. */
const Totals = (p: { of: Book }): JSX.Element => <Show when={p.of.all}>{(all) => <div class="totals" style={{ '--share': `${all().bids / (all().bids + all().asks || 1) * 100}%` }}><span class="num">{count(all().bids)}</span><i aria-hidden="true" /><span class="num">{count(all().asks)}</span><small>All buy orders</small><small>All sell orders</small></div>}</Show>;

const PLAIN = { Waiting: 'orders resting', Changing: 'added and pulled', Done: 'trades paid for' };
/** One kind of evidence, leaning left for sellers and right for buyers. The thick bar is ten seconds and the thin one a minute. */
export function LeanBar(p: { of: keyof typeof PLAIN; at: Lean; short?: boolean; /** Ten seconds go by too fast to be read. */ gone?: boolean }): JSX.Element {
  const bar = (n: () => number, thin: boolean) => <i classList={{ up: n() > 0, down: n() < 0, thin, gone: !thin && !!p.gone }} style={{ left: `${50 + Math.min(0, n()) * 50}%`, width: `${Math.abs(n()) * 50}%` }} />, read = () => p.at[p.gone ? 1 : 0], words = () => (wayOf(read()) ? `${Math.round(Math.abs(read()) * 100)}% to ${read() > 0 ? 'buyers' : 'sellers'}` : 'even');
  return <div class="lean" classList={{ short: !!p.short }}><span>{p.of}<Show when={!p.short}><small>{PLAIN[p.of]}</small></Show></span><span class="track" role="img" aria-label={`${p.of}: ${words()}`}>{bar(() => p.at[0], false)}{bar(() => p.at[1], true)}</span><Show when={!p.short}><b>{words()}</b></Show></div>;
}

const OfIndex = (p: { id: string; pick: (name: string) => void }): JSX.Element => { const { index, pulls } = createPulls(() => p.id); return <Show when={index()}>{(i) => <Pulls index={i()} of={pulls()} pick={p.pick} each={10} />}</Show>; };

/** Trades under the depth on a phone. */
const FEW = 12;
const LEVELS = [String(FIVE), String(DEEP)] as const;
const levelsOf = (at: PaneUse): number => (at.choice() === String(DEEP) ? DEEP : FIVE);
export const LevelChoice = (p: { at: PaneUse }): JSX.Element => <Choice label="Levels" of={LEVELS} at={String(levelsOf(p.at)) as (typeof LEVELS)[number]} pick={(l) => p.at.choose(l)} class="quiet" />;

export function Quote(p: { at: PaneUse; /** A phone puts the way to twenty levels under the five, and the latest trades under those. */ phone?: boolean }): JSX.Element {
  const at = useShell(), { book, prints, pressure, fast } = createBook(p.at.name, p.at.shown), levels = () => levelsOf(p.at);
  p.at.tell((): Rows => ({
    title: 'depth', of: p.at.name(), heads: [{ name: 'Orders', as: 'count' }, { name: 'Bid shares', as: 'count' }, { name: 'Bid', as: 'price' }, { name: 'Ask', as: 'price' }, { name: 'Ask shares', as: 'count' }, { name: 'Orders ', as: 'count' }],
    rows: Array.from({ length: Math.max(book().bids.length, book().asks.length) }, (_, i) => { const b = book().bids[i], a = book().asks[i]; return [b?.orders ?? '', b?.qty ?? '', b?.px ?? '', a?.px ?? '', a?.qty ?? '', a?.orders ?? '']; }),
  }));
  return (
    <Show when={p.at.name()} keyed>{(id) => {
      const quote = at.quoteOf(id), i = at.instrument(id), fact = (name: string, v: () => JSX.Element) => <div><dt>{name}</dt><dd>{v()}</dd></div>, px = (n: number | undefined) => (n ? <Price of={n / 100} /> : <span class="quiet">None</span>), take = (side: Side, price: Paise) => at.write({ instrument: id, side, type: 'limit', price }), done = () => prints()[0];
      return (
        <div class="scroll figures-pane">
          <Show when={!p.phone}><div class="now"><Live of={quote()?.last ?? 0}><Price of={(quote()?.last ?? i.previousClose) / 100} /></Live><Change of={((quote()?.last ?? i.previousClose) - i.previousClose) / 100} /><Change of={((quote()?.last ?? i.previousClose) / i.previousClose - 1) * 100} after="%" /></div></Show>
          <Show when={i.kind === 'share'} fallback={<><p class="empty"><Real name={i.name} /> {i.gauge ? `is a gauge, and nobody trades it. ${i.gauge}` : 'is made from its members, and has no book of its own.'}</p><Show when={i.members}><OfIndex id={id} pick={p.at.pick} /></Show></>}>
            <Show when={pressure()}>{(now) => (
              <section class="pressure" aria-label="Pressure">
                <p>{caseOf(now(), fast() ? 1 : 0)}</p><LeanBar of="Waiting" at={now().waiting} gone={fast()} /><LeanBar of="Changing" at={now().changing} gone={fast()} /><LeanBar of="Done" at={now().done} gone={fast()} />
                <p class="quiet"><Show when={fast()} fallback="Thick is the last ten seconds, thin the last minute.">Ten seconds are gone at once at this pace, so this reads the minute. <button class="tool words" onClick={() => at.run(5)}>Slow to 5×</button></Show></p>
              </section>
            )}</Show>
            <Depth bids={book().bids} asks={book().asks} levels={levels()} take={take} /><Totals of={book()} />
            <Show when={p.phone}><button class="wide" onClick={() => p.at.choose(String(levels() === FIVE ? DEEP : FIVE))}>{levels() === FIVE ? 'Show twenty levels' : 'Show five levels'}</button></Show>
            <dl class="facts">
              {fact('Open', () => px(quote()?.open))}{fact('Prev. close', () => px(i.previousClose))}{fact('High', () => px(quote()?.high))}{fact('Low', () => px(quote()?.low))}
              {fact('Average', () => px(quote()?.volume ? Math.round(quote()!.value / quote()!.volume) : 0))}{fact('Volume', () => <span class="num">{brief(quote()?.volume ?? 0)}</span>)}
              {fact('Last traded', () => <span class="num">{done() ? count(done()!.qty) : ''}</span>)}{fact('at', () => <span class="num">{done() ? timeText(done()!.time, 'clock') : ''}</span>)}
              {fact('Lower circuit', () => px(quote()?.bandLow))}{fact('Upper circuit', () => px(quote()?.bandHigh))}
            </dl>
            <Show when={p.phone}><h4>The latest trades</h4><TapeOf of={prints()} fast={fast()} many={FEW} /></Show>
          </Show>
        </div>
      );
    }}</Show>
  );
}
