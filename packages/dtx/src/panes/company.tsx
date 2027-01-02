/** One company, or one index: who it is, how far it has ranged, what is coming for it, what pushes it, and who it is measured against. */
import { createMemo, For, Index, Show, type JSX } from 'solid-js';
import { pushesOn } from '../desk/cues.ts';
import { standOf, usualBy } from '../desk/market.ts';
import { written } from '../desk/happened.ts';
import { timeText } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { dateText } from '../shell/strip.tsx';
import { brief, Change, count, Name, Price, Real, signed } from '../ui/figures.tsx';
import { named, withMark } from '../ui/mark.ts';
import { createPulls, Pulls } from './crowd.tsx';
import { CueName, Went } from './cues.tsx';
import { createPast } from './past.ts';

const HUNDRED = 100, CRORE = 1e9;
/** The last few lines of the wire that are about it. */
const LINES = 3;
const share = (n: number, low: number, high: number): number => Math.max(0, Math.min(1, (n - low) / (high - low || 1)));

/** Where it stands in its year, with its last twenty sessions marked on the same line. */
function Ranged(p: { id: string; last: number }): JSX.Element {
  const past = createPast(), b = () => past().get(p.id);
  return (
    <Show when={b()}>{(x) => {
      const low = () => Math.min(x().year.low, p.last), high = () => Math.max(x().year.high, p.last), at = (n: number) => `${share(n, low(), high()) * 100}%`;
      return <div class="ranged" role="img" aria-label={`Between a year’s low of ${low() / HUNDRED} and a high of ${high() / HUNDRED}, it stands ${Math.round(share(p.last, low(), high()) * 100)}% of the way up`}>
        <span><small>A year’s low</small><Price of={low() / HUNDRED} /></span>
        <i style={{ '--at': at(p.last), '--from': at(x().month.low), '--to': at(x().month.high) }} title="The dark part is the last twenty sessions" />
        <span><small>A year’s high</small><Price of={high() / HUNDRED} /></span>
      </div>;
    }}</Show>
  );
}

/** Everything a visitor may know of a name without its chart. */
export function Company(p: { id: string; pick: (name: string) => void; /** What a phone puts after the range. */ children?: JSX.Element }): JSX.Element {
  return <Show when={p.id} keyed>{(id) => {
    const at = useShell(), i = at.instrument(id), quote = at.quoteOf(id), past = createPast(), { pulls } = createPulls(() => id), last = () => quote()?.last ?? i.previousClose, before = () => past().get(id), stand = createMemo(() => standOf(i, quote(), before(), at.clock().time, 0));
    const pushes = () => pushesOn(id, at.moves()), told = () => at.world().results.find((r) => r.instrument === id), lines = createMemo(() => at.feed.news().filter((h) => h.instrument === id).slice(-LINES).reverse(), undefined, { equals: (a, b) => a.length === b.length && a[0]?.id === b[0]?.id });
    const inside = at.about.instruments.filter((x) => x.members?.some((m) => m.id === id)), peers = at.about.instruments.filter((x) => x.kind === 'share' && x.industry && x.industry === i.industry && x.id !== id).sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
    const fact = (name: string, value: JSX.Element) => <div><dt>{name}</dt><dd>{value}</dd></div>, usual = () => { const b = before(); return b && b.usual.length ? b.usual.at(-1)![1] : undefined; }, pc = (n: number) => `${signed(n, (x) => x.toFixed(1))}%`;
    return (
      <div class="company">
        <header><h3><Real name={i.name} /></h3><p>{i.kind === 'share' ? <Real name={i.industry} /> : i.gauge ? 'Expected moves' : `An index of ${i.members!.length} companies`}</p></header>
        <Show when={i.gauge}>{(says) => <p class="quiet">{says()}</p>}</Show>
        <Ranged id={id} last={last()} />
        {p.children}
        <dl class="facts-list">
          {fact('Week', <Show when={stand().week !== undefined} fallback="…"><Change of={stand().week!} after="%" /></Show>)}{fact('Month', <Show when={stand().month !== undefined} fallback="…"><Change of={stand().month!} after="%" /></Show>)}
          <Show when={i.weight}>{(w) => fact('Part of the index', <span class="num">{w().toFixed(2)}%</span>)}</Show>
          <Show when={i.kind === 'share'}>
            {fact('Trades in a usual day', <span class="num">{usual() === undefined ? '…' : `₹${count(Math.round(usual()! * i.previousClose / CRORE))} cr`}</span>)}{fact('Traded today', <span class="num">{brief(stand().volume)}<Show when={stand().busy !== undefined && usualBy(before()!, at.clock().time)}> <small>{stand().busy!.toFixed(1)}× usual</small></Show></span>)}
            <Show when={quote()?.bandLow}>{fact('May trade today from', <Price of={quote()!.bandLow / HUNDRED} />)}{fact('and up to', <Price of={quote()!.bandHigh / HUNDRED} />)}</Show>
          </Show>
          {fact('Previous close', <Price of={i.previousClose / HUNDRED} />)}{fact('Smallest step', <Price of={i.tick / HUNDRED} />)}
        </dl>
        <Show when={i.kind === 'share'}>
          <h4>Results</h4>
          <Show when={told()} fallback={<p class="quiet">{before()?.results ? `It tells its next results on ${dateText(before()!.results!)}.` : 'No date for its next results is known yet.'}</p>}>{(r) => <p class="quiet">{r().actual ? <>Profit {pc(r().actual!.growth)} on the year, where {pc(r().expected.growth)} was expected. It kept {r().actual!.margin.toFixed(1)}% of its sales.</> : <>It tells them {r().when === 'today' ? 'today, while the exchange is open' : 'this evening, after the close'}. Profit {pc(r().expected.growth)} on the year is expected.</>}</p>}</Show>
        </Show>
        <Show when={lines().length}><h4>On the wire today</h4><ul class="wired"><For each={lines()}>{(h) => <li><time class="num">{timeText(h.time, 'clock').slice(0, 5)}</time><span>{written(h, { named })}</span></li>}</For></ul></Show>
        <Show when={pushes().length}><h4>What pushes it from outside</h4><ul class="pushes"><Index each={pushes()}>{(x) => <li><CueName of={x().of.cue} /><Went of={x().of} /><small>{x().way > 0 ? 'lifts it' : 'hurts it'}</small></li>}</Index></ul></Show>
        <Show when={i.members}><Pulls index={i} of={pulls()} pick={p.pick} /></Show>
        <Show when={inside.length}><h4>It is part of</h4><p class="linked-side"><For each={inside}>{(x) => <Peer id={x.id} pick={p.pick} />}</For></p></Show>
        <Show when={i.kind === 'share'}><h4>In the same trade</h4><Show when={peers.length} fallback={<p class="quiet">No other of the fifty is in {withMark(i.industry)}.</p>}><p class="linked-side"><For each={peers}>{(x) => <Peer id={x.id} pick={p.pick} />}</For></p></Show></Show>
      </div>
    );
  }}</Show>;
}
function Peer(p: { id: string; pick: (name: string) => void }): JSX.Element {
  const at = useShell(), quote = at.quoteOf(p.id), before = at.instrument(p.id).previousClose;
  return <button class="linked" onClick={() => p.pick(p.id)}><Name of={p.id} /><Change of={((quote()?.last ?? before) / before - 1) * 100} after="%" /></button>;
}
export const CompanyPane = (p: { at: PaneUse }): JSX.Element => <div class="scroll"><Company id={p.at.name()} pick={p.at.pick} /></div>;
