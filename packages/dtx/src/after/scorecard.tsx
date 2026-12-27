/** The scorecard: thirteen numbers in four groups that any market could give, and four that need the truth. Each says how many cases it rests on. */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import type { Paise } from '../contract/feed.ts';
import { KINDS, KNEW } from '../contract/xray.ts';
import { ENOUGH, type Score } from '../desk/score.ts';
import type { Rows } from '../desk/table.ts';
import { inRupees, whole } from '../shell/stage.tsx';
import { useShell } from '../shell/state.ts';
import { Change, count, Name, signed } from '../ui/figures.tsx';
import { thin } from '../desk/taken.ts';
import { lasting, Sign } from './parts.tsx';

const cases = (n: number, one = 'trade', many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`, enough = (n: number, one?: string, many?: string) => `${cases(n, one, many)}${n < ENOUGH ? ', too few to judge by' : ''}`, part = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const Money = (p: { of: Paise }): JSX.Element => <Change of={Math.round(p.of / 100)} show={(n) => `₹${count(n)}`} />, None = (): JSX.Element => <span class="nothing-yet">None yet</span>;

/** `twice` takes the room of two. */
function Tile(p: { name: string; value: JSX.Element; says: JSX.Element; cases?: string | undefined; twice?: boolean; more?: JSX.Element; id: string }): JSX.Element {
  return <div class="tile" classList={{ twice: p.twice === true }} data-tile={p.id}><dt>{p.name}</dt><dd><span class="value">{p.value}</span><Show when={p.cases}><small class="cases">{p.cases}</small></Show><p>{p.says}</p>{p.more}</dd></div>;
}

const W = 300, H = 46;
/** What the account was worth, from its first trade on. Under it, how far it stood below its best. */
function Curve(p: { of: Score; start: number; under?: boolean }): JSX.Element {
  const drawn = createMemo(() => {
    const { path } = p.of, first = path[0]?.[0] ?? 0, last = path.at(-1)?.[0] ?? 1;
    let peak = p.start;
    const line = thin(path.map(([t, w]) => { peak = Math.max(peak, w); return [t, p.under ? w - peak : w - p.start] as const; })), high = Math.max(p.under ? 0 : 1, ...line.map(([, v]) => v)), low = Math.min(-1, ...line.map(([, v]) => v)), y = (v: number) => 2 + (high - v) / (high - low) * (H - 4), x = (t: number) => (t - first) / Math.max(1, last - first) * W;
    const d = line.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    return line.length > 1 ? { d, area: `${d}L${W} ${y(0).toFixed(1)}L0 ${y(0).toFixed(1)}Z`, zero: y(0) } : undefined;
  });
  return <Show when={drawn()}>{(l) => <svg class="curve" classList={{ under: p.under === true }} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={p.under ? 'How far the account stood below its best' : 'What the account made, from the first trade on'}><path class="area" d={l().area} /><path class="nil" d={`M0 ${l().zero}H${W}`} vector-effect="non-scaling-stroke" /><path class="told-line" d={l().d} vector-effect="non-scaling-stroke" /></svg>}</Show>;
}

type TileOf = (p: { of: Score }) => JSX.Element;
const Net: TileOf = (p) => { const at = useShell(); return <Tile twice id="net" name="Result, after every charge" value={<Money of={p.of.net} />} cases={cases(p.of.trips.length)} says={<>{inRupees(p.of.gross)} before {whole(p.of.charges)} in charges.</>} more={<Curve of={p.of} start={at.account().funds.start} />} />; };
const Costs: TileOf = (p) => <Tile id="costs" name="Charges, out of what you won" value={p.of.costs === undefined ? <None /> : <span class="num">{part(p.of.costs)}</span>} says={p.of.costs === undefined ? 'No trade made money before charges.' : 'Of what your winning trades made before charges.'} cases={p.of.costs === undefined ? undefined : enough(p.of.trips.filter((t) => t.gross > 0).length, 'winning trade')} />;
const House: TileOf = () => <Tile id="house" name="Against the house strategies" value={<span class="nothing-yet">Later</span>} says="Eleven simple strategies will trade the same session beside you. They come with the bots." />;
const Rate: TileOf = (p) => { const n = () => p.of.trips.length; return <Tile id="rate" name="Win rate" value={n() ? <span class="num">{part(p.of.wins / n())}</span> : <None />} says={n() ? `${count(p.of.wins)} of ${count(n())} made money after charges.` : 'It needs a trade.'} cases={n() ? enough(n()) : undefined} />; };
const Factor: TileOf = (p) => <Tile id="factor" name="Profit factor" value={p.of.factor === undefined ? <None /> : <span class="num">{p.of.factor.toFixed(2)}</span>} says={p.of.factor !== undefined ? 'What winners made for each rupee losers lost. Above 1 is a profit.' : p.of.trips.length ? 'No trade lost, so there is nothing to divide by.' : 'It needs a winner and a loser.'} cases={p.of.factor === undefined ? undefined : enough(p.of.trips.length)} />;
const Each: TileOf = (p) => <Tile id="each" name="What a trade makes" value={p.of.each ? <Money of={p.of.each.of} /> : <None />} says={!p.of.each ? 'It needs a trade.' : p.of.units ? <><b class="num">{signed(p.of.units.of, (n) => n.toFixed(2))}</b> times what you risked, on {cases(p.of.units.cases)} with a stop.</> : 'On average. With a stop it is also told in units of what you risked.'} cases={p.of.each ? enough(p.of.each.cases) : undefined} />;
const Sizes: TileOf = (p) => <Tile id="sizes" name="Average win, average loss" value={p.of.win || p.of.loss ? <span class="pair-of">{p.of.win ? <Money of={p.of.win.of} /> : <span class="nothing-yet">No win</span>}{p.of.loss ? <Money of={p.of.loss.of} /> : <span class="nothing-yet">No loss</span>}</span> : <None />} says={p.of.win && p.of.loss ? (p.of.win.of >= -p.of.loss.of ? 'Your winners are the larger ones.' : 'Your losers are the larger ones.') : 'It needs a winner and a loser.'} cases={p.of.trips.length ? enough(p.of.trips.length) : undefined} />;
const Fall: TileOf = (p) => { const at = useShell(), { drawdown: d } = p.of; return <Tile twice id="fall" name="Largest fall from your best" value={<Money of={-p.of.drawdown.most} />} says={p.of.drawdown.of ? `Below its best for ${lasting(p.of.drawdown.under)} of ${lasting(p.of.drawdown.of)}.` : 'It needs a trade.'} cases={cases(p.of.trips.length)} more={d.of ? <Curve of={p.of} start={at.account().funds.start} under /> : undefined} />; };
const Largest: TileOf = (p) => { const at = useShell(), rule = () => at.arranged().rules.risk; return <Tile id="largest" name="Largest loss" value={p.of.largest ? <Money of={p.of.largest.net} /> : <span class="nothing-yet">No loss</span>} says={p.of.largest ? <span class="ruled"><Sign of={-p.of.largest.net <= rule()} /><span><Name of={p.of.largest.instrument} />, {-p.of.largest.net <= rule() ? 'within' : 'past'} your rule of {whole(rule())} a trade.</span></span> : `Your rule is ${whole(rule())} a trade.`} />; };
const Stops: TileOf = (p) => { const n = () => p.of.trips.length; return <Tile id="stops" name="Trades with a stop" value={n() ? <span class="num">{part(p.of.stops / n())}</span> : <None />} says={n() ? `${count(p.of.stops)} of ${count(n())} had one under them.` : 'It needs a trade.'} cases={n() ? enough(n()) : undefined} />; };
const Kept: TileOf = (p) => <Tile twice id="kept" name="What you kept" value={p.of.kept ? <span class="num">{part(p.of.kept.share)}</span> : <None />} says={p.of.kept ? <>Your trades stood at {whole(p.of.kept.best)} at their best. You kept {whole(p.of.kept.share * p.of.kept.best)} of it, before charges.</> : 'No trade stood at a profit.'} cases={p.of.kept ? enough(p.of.kept.cases) : undefined} more={p.of.kept ? <i class="keeps" aria-hidden="true" style={{ '--part': part(p.of.kept.share) }} /> : undefined} />;
const Heat: TileOf = (p) => <Tile id="heat" name="Heat" value={<Money of={p.of.heat} />} says="The worst open loss you sat through on one trade." cases={cases(p.of.trips.length)} />;
const Held: TileOf = (p) => { const { held: h } = p.of; return <Tile id="held" name="How long you held" value={h.winners || h.losers ? <span class="spans"><span><small>Winners</small>{h.winners ? lasting(h.winners.of) : 'None'}</span><span><small>Losers</small>{h.losers ? lasting(h.losers.of) : 'None'}</span></span> : <None />} says={h.winners && h.losers ? (h.losers.of > h.winners.of * 1.1 ? 'You held losers longer than winners.' : 'You let losers go no later than winners.') : 'It needs a winner and a loser.'} cases={p.of.trips.length ? enough(p.of.trips.length) : undefined} />; };
const GROUPS: [string, TileOf[]][] = [['Result', [Net, Costs, House]], ['Edge', [Rate, Factor, Each, Sizes]], ['Risk', [Fall, Largest, Stops]], ['Behaviour', [Kept, Heat, Held]]];

/** What only a market whose truth is known can say. */
function Known(): JSX.Element {
  const at = useShell(), x = () => at.review?.xray(), split = (rows: [string, Paise][]) => <dl class="split"><For each={rows}>{([k, v]) => <div><dt>{k}</dt><dd><Money of={v} /></dd></div>}</For></dl>;
  const calls = () => at.calls(), told = (name: string, [right, of]: readonly [number, number]) => (of ? `${name}, right ${right} of ${of} times. ` : '');
  return (
    <Show when={x()} fallback={<p class="note">{at.stood() === 'over' ? 'These open with the X-ray, after its three questions.' : 'These need the truth of the session, so they open once it has ended.'}</p>}>{(r) => {
      const cost = () => r().cost, all = () => r().against.reduce((a, o) => a + o.qty, 0), knew = () => r().against.filter((o) => KNEW.has(o.kind)).reduce((a, o) => a + o.qty, 0), { worth: w } = r(), side = (by: number, bought: boolean) => `${part(Math.abs(by), 2)} ${(by > 0) === bought ? 'below' : 'above'}`, fills = () => at.account().fills.length;
      return (
        <Show when={fills()} fallback={<p class="note">They need a trade of yours.</p>}><dl class="tiles">
          <Tile twice id="cost" name="What trading cost, beside the charges" value={<Money of={-(cost().spread + cost().pushed + cost().drift)} />} cases={cases(fills(), 'fill')} says="Measured against the same day without you." more={split([['The gap between buyers and sellers', -cost().spread], ['Your own orders moved the price', -cost().pushed], ['The price was going there anyway', -cost().drift]])} />
          <Tile twice id="against" name="Traded with somebody who knew more" value={<span class="num">{part(all() ? knew() / all() : 0)}</span>} cases={`of ${cases(all(), 'share')}`} says="Early and value traders know more than the tape shows. Your result with each kind, before charges:" more={split(r().against.map((o) => [KINDS[o.kind].name, o.result]))} />
          <Tile twice id="worth" name="Price against what it was worth" value={<span class="pair-of words">{w.bought === undefined ? '' : <span>Bought {side(w.bought, true)}</span>}{w.sold === undefined ? '' : <span>Sold {side(w.sold, false)}</span>}</span>} cases={cases(fills(), 'fill')} says="Your profit before charges came from two places." more={split([['What you held changed in worth', w.moved], ['The price you got against its worth', w.price]])} />
          <Tile twice id="calls" name="When you were sure" value={calls().sure[1] ? <span class="num">{part(calls().sure[0] / calls().sure[1])}</span> : <None />} cases={calls().sure[1] ? enough(calls().sure[1], 'guess', 'guesses') : undefined} says={calls().sure[1] || calls().guess[1] ? `${told('When sure', calls().sure)}${told('When not', calls().guess)}Counted over every session.` : 'Say that you are sure of a guess before an X-ray, and this shows how often you were right.'} />
        </dl></Show>
      );
    }}</Show>
  );
}

/** `brief` shows a phone's first four, and the rest on a press. */
export function Scorecard(p: { of: Score | undefined; brief?: boolean }): JSX.Element {
  const [all, setAll] = createSignal(!p.brief), at = useShell();
  return (
    <Show when={p.of} keyed fallback={<p class="empty">Adding it up.</p>}>{(s) => (
      <div class="scorecard">
        <Show when={all()} fallback={<><dl class="tiles"><Net of={s} /><Fall of={s} /><Each of={s} /><Rate of={s} /></dl><button class="plain every" onClick={() => setAll(true)}>All thirteen numbers</button></>}>
          <For each={GROUPS}>{([name, tiles]) => <section aria-label={name}><h4>{name}</h4><dl class="tiles"><For each={tiles}>{(T) => <T of={s} />}</For></dl></section>}</For>
          <Show when={at.review}><section class="known" aria-label="What only this market can tell"><h4>What only this market can tell</h4><Known /></section></Show>
        </Show>
      </div>
    )}</Show>
  );
}

/** The numbers behind the scorecard, for the other face of its pane. */
export function scoreRows(s: Score | undefined): Rows {
  const rupee = (n: number | undefined) => (n === undefined ? '' : Math.round(n)), n = s?.trips.length ?? 0;
  return {
    title: 'Scorecard', heads: [{ name: 'Group', as: 'text' }, { name: 'Measure', as: 'text' }, { name: 'Rupees', as: 'price' }, { name: 'Share or ratio', as: 'number' }, { name: 'Seconds', as: 'count' }, { name: 'Cases', as: 'count' }],
    rows: s ? [
      ['Result', 'After charges', rupee(s.net), '', '', n], ['Result', 'Before charges', rupee(s.gross), '', '', n], ['Result', 'Charges, out of what winners made', rupee(s.charges), s.costs ?? '', '', n],
      ['Edge', 'Win rate', '', n ? s.wins / n : '', '', n], ['Edge', 'Profit factor', '', s.factor ?? '', '', n], ['Edge', 'A trade makes', rupee(s.each?.of), s.units?.of ?? '', '', n], ['Edge', 'Average win', rupee(s.win?.of), '', '', s.win?.cases ?? 0], ['Edge', 'Average loss', rupee(s.loss?.of), '', '', s.loss?.cases ?? 0],
      ['Risk', 'Largest fall from the best', rupee(s.drawdown.most), '', s.drawdown.under, n], ['Risk', 'Largest loss', rupee(s.largest?.net), '', '', s.largest ? 1 : 0], ['Risk', 'Trades with a stop', '', n ? s.stops / n : '', '', n],
      ['Behaviour', 'Kept of the best', rupee(s.kept?.best), s.kept?.share ?? '', '', s.kept?.cases ?? 0], ['Behaviour', 'Heat', rupee(s.heat), '', '', n], ['Behaviour', 'Winners held', '', '', s.held.winners ? Math.round(s.held.winners.of) : '', s.held.winners?.cases ?? 0], ['Behaviour', 'Losers held', '', '', s.held.losers ? Math.round(s.held.losers.of) : '', s.held.losers?.cases ?? 0],
    ] : [],
  };
}
