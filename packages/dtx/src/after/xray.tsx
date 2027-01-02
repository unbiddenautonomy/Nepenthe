/** The X-ray of a session: what was really going on, what each share was worth, whose word was true, and who took the visitor's trades. */
import { createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import type { Time } from '../contract/feed.ts';
import { KINDS, SOMETIMES, type Kind, type Pull, type Settled, type Weather, type Xray } from '../contract/xray.ts';
import { timeText } from '../desk/table.ts';
import { SOURCES, Told } from '../shell/stage.tsx';
import { useShell } from '../shell/state.ts';
import { Change, count, Name, Price, signed } from '../ui/figures.tsx';
import { Choice } from '../ui/pane.tsx';
import { taken } from '../desk/taken.ts';
import { withMark } from '../ui/mark.ts';
import { apart, lasting, Sign } from './parts.tsx';
import { SO, soOf, Trace } from './trace.tsx';

const clockText = (t: Time) => timeText(t, 'clock').slice(0, 5), ALL = Object.keys(KINDS) as Kind[];
/** Rows a list shows before it is asked for more. */
const FEW = 8, LARGE = 4;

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

const REGIMES: Record<Weather['regime'], string> = { 'quiet rise': 'a quiet rise', 'choppy range': 'a choppy range that led nowhere', correction: 'a correction', panic: 'a panic', recovery: 'a recovery' };
const DAYS: Record<Weather['kind'], string> = { range: 'a day without a direction', trend: 'a day with one direction', gap: 'a day that did most of its work overnight', event: 'a day ruled by what was announced', stress: 'a day under strain' };
const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** The spell the market was in, which a trader can only guess at from the days behind them. */
function Spell(p: { of: Weather }): JSX.Element {
  const at = useShell(), shock = () => at.about.cues.find((c) => c.id === p.of.shock), rough = () => p.of.rough;
  return <p class="spell"><b>The weather.</b> The market was in {REGIMES[p.of.regime]}, {p.of.held ? `in its ${nth(p.of.held + 1)} session` : 'which began that morning'}.<Show when={shock()}>{(c) => <> A jump overnight set it off: {c().what.toLowerCase()}.</>}</Show> It was drawn as {DAYS[p.of.kind]}, {rough() > 1.12 ? `${rough().toFixed(1)} times as rough as usual` : rough() < 0.88 ? 'calmer than usual' : 'about as rough as usual'}.<Show when={p.of.rare}>{(r) => <> <b>Something rare{r().time > at.about.day[0]!.from ? `, ${clockText(r().time)}` : ''}.</b> <Told text={r().says} /></>}</Show></p>;
}

/** Parts of a move shown by themselves. The rest are told as one. */
const PARTS = 6;
const SAID: Record<Exclude<Pull['of'], 'cue'>, [name: string, what: string]> = { market: ['The market', 'What every share moved with'], industry: ['Its industry', 'What its neighbours did too'], company: ['Itself', 'What only this company did'], fixtures: ['Announcements', 'Results, rates, the budget, car sales'], stories: ['True stories', 'Headlines that were so'] };
/** What moved a share's worth. Every part is a share of one whole, so the bars add up to the move. */
function Pulled(p: { id: string }): JSX.Element {
  const at = useShell(), told = () => at.review!.trace(p.id)(), all = createMemo(() => (told()?.pulls ?? []).map((x) => ({ ...x, by: x.night + x.day }))), shown = () => { const some = all().slice(0, PARTS), rest = all().slice(PARTS).reduce((a, x) => a + x.by, 0); return [...some.map((x) => { const cue = at.about.cues.find((c) => c.id === x.cue); return { by: x.by, name: cue ? (cue.own ? cue.name : withMark(cue.name)) : SAID[x.of as Exclude<Pull['of'], 'cue'>][0], what: cue ? cue.what : SAID[x.of as Exclude<Pull['of'], 'cue'>][1]}; }), ...(all().length > PARTS ? [{ by: rest, name: 'Everything else', what: 'Each of it smaller than these' }] : [])]; };
  const most = () => Math.max(1e-9, ...shown().map((x) => Math.abs(x.by))), sum = (of: 'night' | 'day') => all().reduce((a, x) => a + x[of], 0) * 100;
  return (
    <section class="flows pulled" aria-label="What moved its worth"><header><h4>What moved its worth</h4><Change of={sum('night') + sum('day')} after="%" /></header>
      <p class="quiet">{signed(sum('night'), (n) => n.toFixed(2))}% overnight, and {signed(sum('day'), (n) => n.toFixed(2))}% from the open on.</p>
      <ul><For each={shown()}>{(x) => <li><span><b>{x.name}</b><small>{x.what}</small></span><span class="num">{signed(x.by * 100, (n) => n.toFixed(2))}%</span><i class="leaning" aria-hidden="true"><i class={x.by < 0 ? 'sold' : 'bought'} style={{ left: `${x.by < 0 ? 50 - Math.abs(x.by) / most() * 50 : 50}%`, width: `${Math.abs(x.by) / most() * 50}%` }} /></i></li>}</For></ul>
    </section>
  );
}

/** How many more shares each kind of trader bought than they sold. Together the bars come to nothing, because every share bought was sold by somebody. */
function Flows(p: { id: string; of: Xray }): JSX.Element {
  const at = useShell(), told = () => at.review!.trace(p.id)(), most = () => Math.max(1, ...ALL.map((k) => Math.abs(told()?.net[k] ?? 0)));
  return (
    <section class="flows" aria-label="Who bought and who sold"><header><h4>Who bought, who sold</h4><span class="quiet">Shares bought less sold</span></header>
      <ul><For each={ALL.filter((k) => !SOMETIMES.has(k) || told()?.net[k])}>{(k) => { const net = () => told()?.net[k] ?? 0, part = () => Math.abs(net()) / most() * 50; return (
        <li data-kind={k}><span><b>{KINDS[k].name}</b><small>{KINDS[k].goes}</small></span><span class="num">{signed(net(), count)}</span><i class="leaning" aria-hidden="true"><i class={net() < 0 ? 'sold' : 'bought'} style={{ left: `${net() < 0 ? 50 - part() : 50}%`, width: `${part()}%` }} /></i></li>); }}</For></ul>
    </section>
  );
}

/** The institutions' orders in a name, and what was shown there and never meant. */
function Hands(p: { id: string; turn: (name: string, time: Time) => void }): JSX.Element {
  const at = useShell(), told = () => at.review!.trace(p.id)(), all = () => told()?.large ?? [], [long, setLong] = createSignal(false), some = () => (long() ? all() : all().slice(0, LARGE)), walls = () => told()?.walls ?? [], stops = () => told()?.stops;
  return (
    <section class="hands" aria-label="The large orders"><header><h4>The large orders</h4><span class="quiet">Shares today, and how far along</span></header>
      <ul><For each={some()} fallback={<li class="empty">No institution worked an order here.</li>}>{(l) => (
        <li><span class="told-line"><small>{l.who}<b>{l.days > 1 ? `Day ${l.day} of ${l.days}` : 'One day'}</b></small><span>{l.done ? <>{l.side === 'buy' ? 'Bought' : 'Sold'} <b class="num">{count(l.done)}</b>, {l.how}</> : `Had not begun to ${l.side} that day`}</span><small class="behind-it">{l.why}.</small></span>
          <i class={`along ${l.side === 'buy' ? 'bought' : 'sold'}`} role="img" aria-label={`${Math.round((l.before + l.done) / l.total * 100)}% of ${count(l.total)} done`} style={{ '--had': `${l.before / l.total * 100}%`, '--has': `${(l.before + l.done) / l.total * 100}%` }} /></li>)}</For></ul>
      <Show when={all().length > some().length}><button class="tool words more-of" onClick={() => setLong(true)}>{all().length - some().length} more</button></Show>
      <Show when={stops()?.set}><p>Day traders left <b class="num">{count(stops()!.set)}</b> stops here, and the price reached <b class="num">{count(stops()!.hit)}</b> of them.</p></Show>
      <Show when={walls().length}><h4>Shown, and never meant</h4><ul class="walls"><For each={walls()}>{(w) => <li><button aria-current={at.review!.on().time === w.time} onClick={() => p.turn(p.id, w.time)}><i class={`arrow ${w.side === 'buy' ? 'bought' : 'sold'}`} aria-hidden="true" /><span class="told-line"><small><time class="num">{clockText(w.time)}</time>Gone after {lasting(w.until - w.time)}</small><span>Orders to {w.side} <b class="num">{count(w.qty)}</b> from <Price of={w.px} /></span></span></button></li>}</For></ul></Show>
    </section>
  );
}

/** Each headline with what was behind it. Pressing one turns the chart to its moment. */
function Lines(p: { of: Xray; name: string; turn: (name: string, time: Time) => void }): JSX.Element {
  const at = useShell(), [every, setEvery] = createSignal(false), [long, setLong] = createSignal(false), mine = () => p.of.lines.filter((l) => l.instrument === undefined || p.of.names.includes(l.instrument)), rest = () => p.of.lines.length - mine().length, all = createMemo(() => (every() || !mine().length ? p.of.lines : mine())), some = () => (long() ? all() : all().slice(0, FEW));
  const says = (l: Settled) => (l.id === undefined ? `Word of mouth on {${l.instrument}} that was never printed${(l.many ?? 1) > 1 ? `, ${l.many} times until ${clockText(l.until ?? l.time)}` : ''}` : at.news().find((h) => h.id === l.id)?.text ?? (l.instrument ? `A story about {${l.instrument}}` : 'A story about the whole market'));
  const what = (l: Settled) => (l.instrument ? 'what the share was worth' : 'what the whole market was worth'), effect = (l: Settled) => (l.true === undefined ? 'It claimed nothing.' : !l.true || !l.moves ? `It changed nothing about ${what(l)}.` : `It moved ${what(l)} by ${signed(l.moves * 100, (n) => n.toFixed(2))}%.`);
  return (
    <section class="truths" aria-label="What was said, and what was so"><header><h4>What was said, and what was so</h4><Show when={rest() && mine().length}><button class="tool words" aria-pressed={every()} onClick={() => setEvery(!every())}>{every() ? 'Only your names' : `All ${p.of.lines.length}`}</button></Show></header>
      <ul><For each={some()} fallback={<li class="empty">Nothing was said in this session.</li>}>{(l) => (
        <li><button data-so={soOf(l)} aria-current={(l.instrument === undefined || p.name === l.instrument) && at.review!.on().time === l.time} onClick={() => p.turn(l.instrument ?? p.name, l.time)}><Sign of={l.true} /><span class="told-line"><small><time class="num">{clockText(l.time)}</time>{l.id === undefined ? 'Unprinted' : SOURCES[l.source]}<b>{SO[soOf(l)]}</b></small><span><Told text={says(l)} /></span><small class="behind-it">{effect(l)}<Show when={l.early}>{(e) => <> Somebody {l.way === 1 ? 'bought' : 'sold'} {count(e().qty)} from {clockText(e().from)}, before it was out.</>}</Show></small></span></button></li>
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
          <Spell of={x().weather} />
          <div class="xray-main"><section class="chart-part" ref={top} aria-label="Price and worth">
            <header><div class="names" role="radiogroup" aria-label="Which name"><For each={chips()}>{(id) => <button role="radio" aria-checked={name() === id} onClick={() => pick(id)}><Name of={id} /></button>}</For></div><Show when={at.scene}><Choice label="How much of the day" of={['Session', 'Whole day']} at={whole()} pick={setWhole} /></Show></header>
            <p class="reading"><Show when={last()}>{(l) => <><Name of={name()} /> ended {apart(l().price, l().worth)}.</>}</Show> <span class="quiet">Nobody could see its worth while it traded.</span></p>
            <Trace id={name()} xray={x()} taken={trades()} time={review.on().time} look={review.look} whole={whole() === 'Whole day'} phone={p.phone === true} />
          </section>
          <Lines of={x()} name={name()} turn={turn} /><Hands id={name()} turn={turn} /></div>
          <div class="xray-side"><Pulled id={name()} /><Flows id={name()} of={x()} /><Others of={x()} name={name()} turn={turn} /></div>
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
