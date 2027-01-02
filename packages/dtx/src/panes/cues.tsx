/** What moves the market from outside it, and the companies that tell their results around this session. */
import { createMemo, createSignal, For, Show, untrack, type JSX } from 'solid-js';
import type { CueAbout, Result } from '../contract/feed.ts';
import { finely, groupsOf, loudest, sizeOf, unitOf, WHEN, type Moved } from '../desk/cues.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Change, count, Name, Real, rupees, signed } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { withMark } from '../ui/mark.ts';

/** Names shown on each side of a cause. */
const MANY = 5;
/** A cause with a real counterpart wears the mark, and a gauge of the market's own does not. */
export const CueName = (p: { of: CueAbout }): JSX.Element => <Show when={!p.of.own} fallback={<span>{p.of.name}</span>}><Real name={p.of.name} /></Show>;
const figure = (n: number, { digits }: CueAbout): string => (digits === 2 ? rupees(n) : digits === 0 ? count(Math.round(n)) : n.toFixed(digits));
const byDigits = (c: CueAbout) => (n: number): string => (finely(c) ? n.toFixed(2) : count(Math.round(n)));
export const Went = (p: { of: Moved; n?: number }): JSX.Element => <Change of={p.n ?? p.of.all} show={byDigits(p.of.cue)} after={unitOf(p.of.cue)} />;
const words = ({ cue }: Moved, n: number): string => `${signed(n, byDigits(cue))}${unitOf(cue)}`;

/** A name that a cause is known to move, with what it has done today, so that a visitor sees whether the link holds. */
function Linked(p: { id: string; pick: (name: string) => void }): JSX.Element {
  const at = useShell(), quote = at.quoteOf(p.id), before = at.instrument(p.id).previousClose;
  return <button class="linked" onClick={() => p.pick(p.id)}><Name of={p.id} /><Change of={((quote()?.last ?? before) / before - 1) * 100} after="%" /></button>;
}
function Side(p: { title: string; names: readonly string[]; pick: (name: string) => void }): JSX.Element {
  return <Show when={p.names.length}><div class="linked-side"><small>{p.title}{p.names.length > MANY ? `, the first ${MANY} of ${p.names.length}` : ''}</small><div><For each={p.names.slice(0, MANY)}>{(id) => <Linked id={id} pick={p.pick} />}</For></div></div></Show>;
}

function CueRow(p: { of: Moved; open: boolean; turn: () => void; pick: (name: string) => void }): JSX.Element {
  const c = untrack(() => p.of.cue), up = () => p.of.usual >= 0;
  return (
    <li class="cue" data-cue={c.id} data-open={p.open ? '' : undefined}>
      <button class="cue-head" aria-expanded={p.open} onClick={() => p.turn()}>
        <span class="who"><b><CueName of={c} /></b><small>{c.what}</small></span>
        <span class="tally"><Show when={c.unit !== 'crore'} fallback={<small>{p.of.all < 0 ? 'Sold' : 'Bought'} so far</small>}><span class="num">{figure(p.of.now.last, c)}{c.unit === 'percent' ? '%' : ''}</span></Show><Went of={p.of} /></span><Icon of="down" />
      </button>
      <Show when={p.open}><div class="cue-more">
        <p><b>{sizeOf(p.of.usual).replace(/^./, (l) => l.toUpperCase())}.</b> <Show when={c.unit !== 'crore'}>{words(p.of, p.of.night)} overnight and {words(p.of, p.of.day)} since this morning.</Show></p>
        <p>When it goes up: {c.rises[0]!.toLowerCase()}{c.rises.slice(1)}</p>
        <Side title={up() ? 'It pushes up' : 'It pulls down'} names={c.lifts} pick={p.pick} /><Side title={up() ? 'It pulls down' : 'It pushes up'} names={c.hurts} pick={p.pick} />
      </div></Show>
    </li>
  );
}

/** One company: how its profit came out against what was expected, and what its shares made of it. */
function ResultRow(p: { of: Result; pick: (name: string) => void }): JSX.Element {
  const at = useShell(), id = untrack(() => p.of.instrument), quote = at.quoteOf(id), before = at.instrument(id).previousClose, pc = (n: number) => `${signed(n, (x) => x.toFixed(1))}%`;
  return (
    <li><button class="cue-head" data-result={id} title={p.of.actual ? `It kept ${p.of.actual.margin.toFixed(1)}% of its sales, against ${p.of.expected.margin.toFixed(1)}%` : 'It has not told them yet'} onClick={() => p.pick(id)}>
      <span class="who"><Name of={id} /><small><Show when={p.of.actual} fallback={<>Profit {pc(p.of.expected.growth)} expected</>}>{(a) => <>Profit <b>{pc(a().growth)}</b>, {pc(p.of.expected.growth)} expected</>}</Show></small></span>
      <span class="tally"><small>Its price</small><Change of={((quote()?.last ?? before) / before - 1) * 100} after="%" /></span>
    </button></li>
  );
}

const rowsOf = (at: Shell): Rows => ({
  title: 'Global cues', heads: [{ name: 'Cause', as: 'text' }, { name: 'Now', as: 'text' }, { name: 'Overnight', as: 'text' }, { name: 'Since this morning', as: 'text' }, { name: 'Usual days', as: 'number' }],
  rows: at.moves().map((m) => [m.cue.own ? m.cue.name : withMark(m.cue.name), figure(m.now.last, m.cue), words(m, m.night), words(m, m.day), m.usual]),
});

/** The one that has gone furthest for what is usual of it stands open until the visitor opens another. */
export function CuesView(p: { pick: (name: string) => void }): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(loudest(untrack(at.moves))?.cue.id), results = createMemo(() => groupsOf(at.world().results));
  return (
    <Show when={at.about.cues.length} fallback={<p class="empty">This feed says nothing of what moves the market from outside.</p>}>
      <div class="cues">
        <ul aria-label="Causes outside the market"><For each={at.about.cues}>{(c) => <Show when={at.moves().find((m) => m.cue.id === c.id)}>{(m) => <CueRow of={m()} open={open() === c.id} turn={() => setOpen(open() === c.id ? undefined : c.id)} pick={p.pick} />}</Show>}</For></ul>
        <Show when={!at.scene}><For each={results()} fallback={<section><h4>Results</h4><p class="quiet">No company tells its results around this session.</p></section>}>{(g) => <section><h4>{WHEN[g.when]}</h4><ul aria-label="Results"><For each={g.all}>{(r) => <ResultRow of={r} pick={p.pick} />}</For></ul></section>}</For></Show>
      </div>
    </Show>
  );
}

export function Cues(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell(() => rowsOf(at));
  return <div class="scroll"><CuesView pick={p.at.pick} /></div>;
}
