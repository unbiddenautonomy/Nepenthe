/** What the visitor wants to be told of: a price, a reading, a line of the wire, or a name that joins a scan. The laptop's pane and the phone's sheet share it. */
import { createMemo, createSignal, For, Match, Show, Switch, untrack, type Accessor, type JSX } from 'solid-js';
import { awaited, wayTo, type Alert, type Awaits } from '../desk/alerts.ts';
import { everyOf, keepScan, kindOf, SCANS, written, type Condition } from '../desk/screen.ts';
import { brieflyAt, timeText } from '../desk/table.ts';
import { chime } from '../shell/chime.ts';
import { useShell, type PaneUse, type Shell } from '../shell/state.ts';
import { Name, rupees } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { named } from '../ui/mark.ts';
import { Choice } from '../ui/pane.tsx';
import { Typed } from '../ui/typed.tsx';
import { Ask, Pick, WORDS } from './asks.tsx';
import { createPast } from './past.ts';

const KINDS = ['A price', 'A reading', 'The wire', 'A scan'] as const, LINES = ['Any line', 'Notices only'] as const, WHOSE = ['This name', 'The whole market'] as const;
/** What a reading alert begins with. */
const BEGINS: Condition = { left: { study: 'RSI', line: 0, every: '5m' }, is: 'below', right: 30 };
const DAY = 86_400, whole = (typed: string): number | undefined => { const n = Number(typed); return typed && Number.isFinite(n) && n > 0 ? Math.round(n * 100) : undefined; };

/** Sets an alert at a price, from wherever the price was pointed at. */
export async function alertAt(at: Shell, id: string, px: number): Promise<boolean> {
  const way = wayTo(px, await at.lastOf(id));
  if (!way) { at.say(`${named(id)} trades there now. Pick a price away from it`); return false; }
  const done = at.alertOn({ of: 'price', id, px, way });
  if (done) at.say(`Alert set at ${rupees(px / 100)}`);
  return done;
}

function SetAlert(p: { name: Accessor<string> }): JSX.Element {
  const at = useShell(), [kind, setKind] = createSignal<(typeof KINDS)[number]>('A price'), [typed, setTyped] = createSignal<number>(), [when, setWhen] = createSignal(BEGINS), [lines, setLines] = createSignal<(typeof LINES)[number]>('Any line'), [whose, setWhose] = createSignal<(typeof WHOSE)[number]>('This name'), [scan, setScan] = createSignal(keepScan({ of: 'ready', name: SCANS[0]!.name }));
  const i = () => at.instrument(p.name()), quote = createMemo(() => at.quoteOf(p.name())), last = () => quote()()?.last || i().previousClose, past = createPast(), before = () => past().get(p.name());
  /** It begins a usual step away from the price, and holds still while the price moves. */
  const traded = createMemo(() => !!quote()()), begins = createMemo(() => { traded(); p.name(); return untrack(() => Math.round(last() * 1.005 / i().tick) * i().tick); }), px = () => typed() ?? begins();
  const marks = () => { const q = quote()(), b = before(); return ([['Day high', q?.high], ['Day low', q?.low], ['Month high', b?.month.high], ['Month low', b?.month.low]] as const).filter((m): m is readonly [(typeof m)[0], number] => !!m[1] && m[1] !== last()); };
  const on = (): Awaits => (kind() === 'A reading' ? { of: 'reading', id: p.name(), when: when() } : kind() === 'The wire' ? { of: 'news', ...(whose() === 'This name' ? { id: p.name() } : {}), ...(lines() === 'Notices only' ? { only: 'filing' as const } : {}) } : { of: 'scan', scan: scan() });
  const set = async (e: Event) => { e.preventDefault(); if (kind() === 'A price') { if (await alertAt(at, p.name(), px())) setTyped(undefined); } else at.alertOn(on()); };
  return (
    <form class="set-alert" onSubmit={(e) => void set(e)}>
      <Choice label="What to be told of" of={KINDS} at={kind()} pick={setKind} />
      <Show when={kind() !== 'A scan' && !(kind() === 'The wire' && whose() === 'The whole market')}><Name of={p.name()} /></Show>
      <Switch>
        <Match when={kind() === 'A price'}>
          <span class="asked-number">₹<Typed aria-label="Price to be told at" text={rupees(px() / 100)} each={(t) => { const n = whole(t); if (n) setTyped(n); }} step={(w) => setTyped(px() + w * i().tick)} /></span>
          <span class="levels"><For each={marks()}>{([name, v]) => <button type="button" title={rupees(v / 100)} aria-pressed={typed() === v} onClick={() => setTyped(v)}>{name}</button>}</For></span>
        </Match>
        <Match when={kind() === 'A reading'}><Ask of={when()} put={setWhen} about={i()} /></Match>
        <Match when={kind() === 'The wire'}><Choice label="Whose news" of={WHOSE} at={whose()} pick={setWhose} /><Choice label="Which lines" of={LINES} at={lines()} pick={setLines} /></Match>
        <Match when={kind() === 'A scan'}><Pick label="Which scan" at={scan()} pick={setScan} class="asked"><For each={SCANS}>{(s) => <option value={s.name}>{s.name}</option>}</For><For each={at.arranged().scans}>{(s) => <option value={keepScan({ of: 'mine', name: s.name })}>{s.name}</option>}</For></Pick></Match>
      </Switch>
      <button class="put">Tell me</button>
    </form>
  );
}

/** When it last rang, as a time of today or as a day. */
const rangText = (at: Shell, rang: number): string => (Math.floor(at.feed.clock().time / DAY) === Math.floor(rang / DAY) ? `Rang at ${timeText(rang, 'clock').slice(0, 5)}` : `Rang ${brieflyAt(rang)}`);
/** Where things stand against what it waits for. */
function Standing(p: { of: Alert }): JSX.Element {
  const at = useShell(), { on } = p.of;
  if (on.of === 'price') { const quote = at.quoteOf(on.id), off = () => (on.px / (quote()?.last || at.instrument(on.id).previousClose) - 1) * 100; return <span class="num">{Math.abs(off()).toFixed(2)}% away</span>; }
  if (on.of === 'reading') { const now = createMemo(() => { at.readings.beat(); return untrack(() => at.readings.valueOf(on.id)(on.when.left, 0, everyOf(on.when))); }); return <Show when={now() !== undefined}><span class="num">Now {written(kindOf(on.when.left), now()!, WORDS)}</span></Show>; }
  return '';
}
function Row(p: { of: Alert; pick: (name: string) => void }): JSX.Element {
  const at = useShell(), on = () => p.of.on, id = () => { const o = on(); return o.of === 'scan' ? undefined : o.id; }, does = (what: string, to: Partial<Record<keyof Alert, unknown>> | undefined) => at.realert(what, p.of.key, to as Partial<Alert> | undefined);
  /** One that is woken waits from where the price is now. */
  const wake = async () => { const o = on(); if (o.of === 'price') { const way = wayTo(o.px, await at.lastOf(o.id)); if (!way) { at.say(`${named(o.id)} trades there now`); return; } does('woke an alert', { rests: undefined, on: { ...o, way } }); } else does('woke an alert', { rests: undefined }); };
  return (
    <li class="alert" data-alert={p.of.key} classList={{ rests: p.of.rests }}>
      <button type="button" class="tool" aria-pressed={!p.of.rests} aria-label={p.of.rests ? 'Wake this alert' : 'Let this alert rest'} title={p.of.rests ? 'Wake it' : 'Let it rest'} onClick={() => { if (p.of.rests) void wake(); else does('let an alert rest', { rests: true }); }}><Icon of="bell" /></button>
      <span class="who"><Show when={id()} fallback={<b>{on().of === 'scan' ? 'Any of the fifty' : 'The market'}</b>}>{(x) => <button type="button" onClick={() => p.pick(x())}><Name of={x()} /></button>}</Show></span>
      <span class="awaits">{awaited(on(), WORDS)}</span>
      <span class="stands"><Show when={p.of.rests} fallback={<Standing of={p.of} />}>{p.of.rang === undefined ? 'Resting' : ''}</Show><Show when={p.of.rang}>{(r) => <b>{rangText(at, r())}</b>}</Show></span>
      <button type="button" class="tool words often" aria-pressed={!!p.of.again} title={p.of.again ? 'It rings every time' : 'It rings once, and then rests'} onClick={() => does('changed how often an alert rings', { again: p.of.again ? undefined : true })}>{p.of.again ? 'Every time' : 'Once'}</button>
      <button type="button" class="tool" aria-label="Take this alert away" title="Take it away" onClick={() => does('took an alert away', undefined)}><Icon of="close" /></button>
    </li>
  );
}
export function AlertBoard(p: { name: Accessor<string>; pick: (name: string) => void; /** A finger has no plus sign beside the prices. */ phone?: boolean }): JSX.Element {
  const at = useShell(), all = createMemo(() => { const { alerts } = at.arranged(); return [...alerts.filter((a) => !a.rests), ...alerts.filter((a) => a.rests)]; }), keys = createMemo(() => all().map((a) => a.key), [], { equals: (a, b) => a.join() === b.join() }), by = createMemo(() => new Map(all().map((a) => [a.key, a])));
  return (
    <div class="alert-board">
      <SetAlert name={p.name} />
      <ul class="scroll" aria-label="Your alerts"><For each={keys()} fallback={<li class="empty">Nothing is set. Pick what to be told of{p.phone ? '' : ', or press the plus sign beside a chart’s prices'}.</li>}>{(k) => <Show when={by().get(k)}>{(a) => <Row of={a()} pick={p.pick} />}</Show>}</For></ul>
    </div>
  );
}
export function AlertsPane(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell(() => ({ title: 'Alerts', heads: [{ name: 'Name', as: 'text' }, { name: 'Waits for', as: 'text' }, { name: 'How often', as: 'text' }, { name: 'State', as: 'text' }], rows: at.arranged().alerts.map(({ on, again, rests, rang }) => [on.of === 'scan' ? 'Any of the fifty' : on.id ? named(on.id) : 'The market', awaited(on, WORDS), again ? 'Every time' : 'Once', rang !== undefined ? rangText(at, rang) : rests ? 'Resting' : 'Waiting']) }));
  return <AlertBoard name={p.at.name} pick={p.at.pick} />;
}
/** Whether an alert makes a sound. Turning it on plays it once, which also tells the browser that it is wanted. */
export function SoundButton(): JSX.Element { const at = useShell(), on = () => at.look().sound; return <button type="button" class="tool words sound" aria-pressed={on()} title={on() ? 'Alerts make a sound' : 'Alerts are silent'} onClick={() => { at.dress(on() ? 'turned the sound off' : 'turned the sound on', { sound: !on() }); if (on()) chime(); }}><Icon of={on() ? 'sound' : 'silent'} /><span>Sound</span></button>; }
