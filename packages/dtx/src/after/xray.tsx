/** The X-ray of a session: what was really going on, what each share was worth, whose word was true, and who took the visitor's trades. */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import type { Time } from '../contract/feed.ts';
import { KINDS, type Kind, type Settled, type Xray } from '../contract/xray.ts';
import { timeText } from '../desk/table.ts';
import { SOURCES, Told } from '../shell/stage.tsx';
import { useShell } from '../shell/state.ts';
import { count, Name, signed } from '../ui/figures.tsx';
import { Choice } from '../ui/pane.tsx';
import { taken } from '../desk/taken.ts';
import { apart, Sign } from './parts.tsx';
import { SO, soOf, Trace } from './trace.tsx';

const clockText = (t: Time) => timeText(t, 'clock').slice(0, 5), ALL = Object.keys(KINDS) as Kind[];
/** Rows a list shows before it is asked for more. */
const FEW = 8;

/** What the visitor guessed, and what was so. */
function Answers(p: { of: Xray }): JSX.Element {
  const at = useShell(), review = at.review!, right = () => p.of.answers.filter((a, i) => a.right === review.guesses()[i]?.at).length, made = () => review.guesses().filter((g) => g.at !== undefined).length;
  return (
    <section class="answers" aria-label="Your three guesses"><header><h4>Your guesses</h4><span class="quiet">{made() ? `${right()} of ${made()} right` : 'You let them go'}</span></header>
      <ol><For each={review.questions() ?? []}>{(q, i) => { const a = () => p.of.answers[i()], g = () => review.guesses()[i()], ok = () => (g()?.at === undefined ? undefined : g()!.at === a()?.right); return (
        <li><Sign of={ok()} /><div><p class="asks"><Told text={q.asks} /></p><p><b>{q.options[a()?.right ?? 0]}.</b> <Told text={a()?.because ?? ''} /></p><small>{g()?.at === undefined ? 'You made no guess.' : ok() ? `You were right${g()!.sure ? ', and sure of it' : ''}.` : `You said “${q.options[g()!.at!]!.toLowerCase()}”${g()!.sure ? ', and were sure of it' : ''}.`}</small></div></li>); }}</For></ol>
    </section>
  );
}

/** How many more shares each kind of trader bought than they sold. Together the bars come to nothing, because every share bought was sold by somebody. */
function Flows(p: { id: string; of: Xray }): JSX.Element {
  const at = useShell(), told = () => at.review!.trace(p.id)(), most = () => Math.max(1, ...ALL.map((k) => Math.abs(told()?.net[k] ?? 0)));
  return (
    <section class="flows" aria-label="Who bought and who sold"><header><h4>Who bought, who sold</h4><span class="quiet">Shares bought less sold</span></header>
      <ul><For each={ALL}>{(k) => { const net = () => told()?.net[k] ?? 0, part = () => Math.abs(net()) / most() * 50; return (
        <li data-kind={k}><span><b>{KINDS[k].name}</b><small>{KINDS[k].goes}</small></span><span class="num">{signed(net(), count)}</span><i class="leaning" aria-hidden="true"><i class={net() < 0 ? 'sold' : 'bought'} style={{ left: `${net() < 0 ? 50 - part() : 50}%`, width: `${part()}%` }} /></i></li>); }}</For></ul>
    </section>
  );
}

/** Each headline with what was behind it. Pressing one turns the chart to its moment. */
function Lines(p: { of: Xray; name: string; turn: (name: string, time: Time) => void }): JSX.Element {
  const at = useShell(), [every, setEvery] = createSignal(false), [long, setLong] = createSignal(false), mine = () => p.of.lines.filter((l) => p.of.names.includes(l.instrument)), rest = () => p.of.lines.length - mine().length, all = createMemo(() => (every() || !mine().length ? p.of.lines : mine())), some = () => (long() ? all() : all().slice(0, FEW));
  const says = (l: Settled) => (l.id === undefined ? `Word of mouth on {${l.instrument}} that was never printed${(l.many ?? 1) > 1 ? `, ${l.many} times until ${clockText(l.until ?? l.time)}` : ''}` : at.news().find((h) => h.id === l.id)?.text ?? `A story about {${l.instrument}}`);
  const effect = (l: Settled) => (l.true === undefined ? 'It claimed nothing.' : !l.true || !l.moves ? 'It changed nothing about what the share was worth.' : `It moved what the share was worth by ${signed(l.moves * 100, (n) => n.toFixed(2))}%.`);
  return (
    <section class="truths" aria-label="What was said, and what was so"><header><h4>What was said, and what was so</h4><Show when={rest() && mine().length}><button class="tool words" aria-pressed={every()} onClick={() => setEvery(!every())}>{every() ? 'Only your names' : `All ${p.of.lines.length}`}</button></Show></header>
      <ul><For each={some()} fallback={<li class="empty">Nothing was said in this session.</li>}>{(l) => (
        <li><button data-so={soOf(l)} aria-current={p.name === l.instrument && at.review!.on().time === l.time} onClick={() => p.turn(l.instrument, l.time)}><Sign of={l.true} /><span class="told-line"><small><time class="num">{clockText(l.time)}</time>{l.id === undefined ? 'Unprinted' : SOURCES[l.source]}<b>{SO[soOf(l)]}</b></small><span><Told text={says(l)} /></span><small class="behind-it">{effect(l)}<Show when={l.early}>{(e) => <> Somebody {l.way === 1 ? 'bought' : 'sold'} {count(e().qty)} from {clockText(e().from)}, before it was out.</>}</Show></small></span></button></li>
      )}</For></ul>
      <Show when={all().length > some().length}><button class="tool words more-of" onClick={() => setLong(true)}>{all().length - some().length} more</button></Show>
    </section>
  );
}

/** Each of the visitor's trades, with who was on the other side of it. */
function Others(p: { of: Xray; name: string; turn: (name: string, time: Time) => void }): JSX.Element {
  const at = useShell(), all = createMemo(() => taken(at.account().fills, p.of.met)), [long, setLong] = createSignal(false), some = () => (long() ? all() : all().slice(0, FEW));
  return (
    <section class="takers" aria-label="Who took your trades"><header><h4>Who took your trades</h4></header>
      <ul><For each={some()} fallback={<li class="empty">You made no trades.</li>}>{(t) => { const [first, ...more] = t.from; return (
        <li><button aria-current={p.name === t.instrument && at.review!.on().time === t.time} onClick={() => p.turn(t.instrument, t.time)}><i class={`arrow ${t.side === 'buy' ? 'bought' : 'sold'}`} aria-hidden="true" /><span class="told-line"><small><time class="num">{clockText(t.time)}</time>{apart(t.px, t.worth)}</small><span>{t.side === 'buy' ? 'Bought' : 'Sold'} <b class="num">{count(t.qty)}</b> <Name of={t.instrument} /> {t.side === 'buy' ? 'from' : 'to'} {KINDS[first!.kind].name.toLowerCase()}{more.length === 1 ? ` and ${KINDS[more[0]!.kind].name.toLowerCase()}` : more.length ? ' and others' : ''}</span><Show when={t.from.find((x) => x.knew !== undefined)}>{(x) => <small class="behind-it">Some of them knew of the {clockText(x().knew!)} headline.</small>}</Show></span></button></li>); }}</For></ul>
      <Show when={all().length > some().length}><button class="tool words more-of" onClick={() => setLong(true)}>{all().length - some().length} more</button></Show>
    </section>
  );
}

export function XrayView(p: { name?: string | undefined; pick?: (name: string) => void; phone?: boolean }): JSX.Element {
  const at = useShell(), review = at.review!, [whole, setWhole] = createSignal('Session');
  let top!: HTMLElement;
  return (
    <Show when={review.xray()} fallback={<Working />}>{(x) => {
      const known = (id: string | undefined) => (id !== undefined && at.has(id) && at.instrument(id).kind === 'share' ? id : undefined), name = () => known(p.name) ?? known(review.on().name) ?? x().names[0]!, trades = createMemo(() => taken(at.account().fills, x().met)), last = () => review.trace(name())()?.ended;
      const pick = (id: string) => { p.pick?.(id); review.turn(id); }, turn = (id: string, time: Time) => { p.pick?.(id); review.turn(id, time); top.scrollIntoView({ block: 'nearest' }); }, chips = () => [...new Set([...x().names, name()])], reveal = () => at.standing()?.reveal ?? [];
      return (
        <div class="xray" classList={{ 'with-reveal': reveal().length > 0 }}>
          <div class="first"><Show when={reveal().length}><section class="truth" aria-label="What was really going on"><h4>What was really going on</h4><For each={reveal()}>{(t) => <p><Told text={t} /></p>}</For></section></Show><Answers of={x()} /></div>
          <section class="chart-part" ref={top} aria-label="Price and worth">
            <header><div class="names" role="radiogroup" aria-label="Which name"><For each={chips()}>{(id) => <button role="radio" aria-checked={name() === id} onClick={() => pick(id)}><Name of={id} /></button>}</For></div><Show when={at.scene}><Choice label="How much of the day" of={['Session', 'Whole day']} at={whole()} pick={setWhole} /></Show></header>
            <p class="reading"><Show when={last()}>{(l) => <><Name of={name()} /> ended {apart(l().price, l().worth)}.</>}</Show> <span class="quiet">Nobody could see its worth while it traded.</span></p>
            <Trace id={name()} xray={x()} taken={trades()} time={review.on().time} look={review.look} whole={whole() === 'Whole day'} phone={p.phone === true} />
          </section>
          <Flows id={name()} of={x()} />
          <Lines of={x()} name={name()} turn={turn} /><Others of={x()} name={name()} turn={turn} />
        </div>
      );
    }}</Show>
  );
}

/** While the same day is played again without the visitor, to see what their own orders did. */
export function Working(): JSX.Element {
  const at = useShell(), far = () => at.standing()?.measured ?? 0;
  return <div class="working" role="status"><Show when={!at.review?.failed()} fallback={<p>The X-ray did not come: {at.review?.failed()}</p>}><p>Playing the same day again without you, to see what your orders did</p><i style={{ '--far': `${far() * 100}%` }} /><span class="num quiet">{Math.round(far() * 100)}%</span></Show></div>;
}
