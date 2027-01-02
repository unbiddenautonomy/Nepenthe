/** The desk on a phone: a time bar, one screen at a time, and four tabs with Trade in the middle. */
import { createEffect, createSignal, For, Match, onCleanup, onMount, Show, Switch, untrack, type JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { pressed } from '../desk/keys.ts';
import { timeText } from '../desk/table.ts';
import { Peek } from '../shell/peek.tsx';
import { StageCard } from '../shell/debrief.tsx';
import { Calls, Meter, plainly, stillWord } from '../shell/stage.tsx';
import { ShellContext, useShell, type Shell } from '../shell/state.ts';
import { Change, count, Name } from '../ui/figures.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { FirstMinute } from './first.tsx';
import { Deck, Markets, Play, Positions } from './screens.tsx';
import { Account, AlertsSheet, Compare, Crowd, Cues, Day, Holding, Lens, Lists, Note, Score, Studies, Ticket, ScanSheet } from './sheets.tsx';
import { createPocket, PocketContext, ROUND, usePocket, type Tab } from './state.ts';

const ICONS: Record<Tab, IconName> = { Markets: 'markets', Chart: 'chart', Positions: 'positions', Play: 'play' }, INDEX = 'NIFTY';
/** How far the time bar is pulled before the day comes down, in pixels. */
const PULL = 24;

function TimeBar(): JSX.Element {
  const at = useShell(), pocket = usePocket(), { day } = at.about, first = at.scene?.from ?? day[0]!.from, last = at.scene?.to ?? day.at(-1)!.from, index = at.has(INDEX) ? at.quoteOf(INDEX) : () => undefined, before = at.has(INDEX) ? at.instrument(INDEX).previousClose : 1;
  const ran = () => Math.max(0, Math.min(1, (at.clock().time - first) / (last - first))), open = () => pocket.setSheet('day');
  let from: number | undefined;
  return (
    <header class="time">
      <div class="glass moment" onPointerDown={(e) => { from = e.clientY; }} onPointerUp={() => { from = undefined; }} onPointerCancel={() => { from = undefined; }}
        onPointerMove={(e) => { if (from === undefined) return; const by = e.clientY - from; if (by > PULL) { from = undefined; open(); } else if (by > 6) e.currentTarget.setPointerCapture(e.pointerId); }}>
        <button class="pausing" aria-label={!at.controls ? 'The day' : at.paused() ? 'Go on' : 'Pause the market'} onClick={() => { if (at.controls) at.pause(); else open(); }}>
          <Show when={at.controls}><Icon of={at.paused() ? 'play' : 'pause'} /></Show><time class="num">{timeText(at.clock().time, 'clock').slice(0, 5)}</time><Show when={at.controls}><span class="speed num" classList={{ still: at.paused() }}>{at.paused() ? stillWord(at) : `${at.clock().speed}×`}</span></Show></button>
        <button class="nifty" aria-label="The day" aria-haspopup="dialog" onClick={open}><Show when={index()}>{(q) => <><Name of={INDEX} /><span class="num">{count(Math.round(q().last / 100))}</span><Change of={(q().last / before - 1) * 100} after="%" /></>}</Show></button>
        <i class="ran" aria-hidden="true" style={{ width: `${ran() * 100}%` }} />
      </div>
      <button class="flip" aria-label={at.night() ? 'Turn to day' : 'Turn to night'} onClick={() => at.dress('changed how the desk looks', { theme: at.night() ? 'day' : 'night' })}><Icon of={at.night() ? 'sun' : 'moon'} /></button>
    </header>
  );
}

function Foot(): JSX.Element {
  const at = useShell(), pocket = usePocket(), latest = () => at.line()?.text ?? (at.scene ? plainly(at.scene.goal) : at.story().at(-1)?.text ?? '');
  // A phone has one line for both, so what has become of an order takes the place of the words that it was sent.
  const [past, setPast] = createSignal(''), says = () => { const now = at.said(); return now && now !== past() ? now : latest(); };
  createEffect(() => { if (at.line()?.of === 'trade') setPast(untrack(at.said)); }); createEffect(() => { if (!at.said()) setPast(''); });
  const tab = (name: Tab) => <button role="tab" data-tab={name} aria-selected={pocket.tab() === name} onClick={() => { if (name === 'Chart' && pocket.tab() === name) pocket.round(); else pocket.to(name); }}><Icon of={ICONS[name]} />{name}<Show when={name === 'Chart' && pocket.tab() === name && ROUND.includes(pocket.page())}><span class="rounds" aria-hidden="true"><For each={ROUND}>{(r) => <i classList={{ on: pocket.page() === r }} />}</For></span></Show></button>;
  return (
    <div class="foot">
      <Calls turn={(name) => pocket.shell.open('GP', { name })} />
      <Show when={at.past()}>{(t) => <button class="squawk then" onClick={() => at.lookBack(undefined)}><span>Looking at {timeText(t(), 'clock').slice(0, 5)}</span><b>Back to now</b></button>}</Show>
      <button class="squawk" hidden={at.past() !== undefined} onClick={() => pocket.setSheet('day')}><i class="light" aria-hidden="true" /><span role="status">{says()}</span></button>
      <nav class="dock" role="tablist" aria-label="Screens">{tab('Markets')}{tab('Chart')}<button class="trade" onClick={() => at.write(at.begun({ instrument: pocket.name(), side: 'buy', type: 'limit' }))}><Icon of="trade" />Trade</button>{tab('Positions')}{tab('Play')}</nav>
    </div>
  );
}

function Frame(): JSX.Element {
  const at = useShell(), pocket = usePocket(), [met, setMet] = createSignal(false), chart = () => pocket.tab() === 'Chart', close = () => pocket.setSheet(undefined), markets = pocket.use('pocket-markets', 'WL', () => pocket.tab() === 'Markets'), graph = pocket.use('pocket-chart', 'GP', chart), SHEETS = { day: Day, account: Account, note: Note, score: Score, holding: Holding, cues: Cues, crowd: Crowd, lists: () => <Lists use={markets} />, lens: () => <Lens use={graph} />, studies: () => <Studies use={graph} />, compare: () => <Compare use={graph} />, alerts: AlertsSheet, scan: () => <ScanSheet use={markets} /> };
  onMount(() => {
    // Some phones have keys. These few work without a field to type in.
    const does: Record<string, () => void> = { Space: at.pause, Escape: close, b: () => at.write(at.begun({ instrument: pocket.name(), side: 'buy', type: 'limit' })), s: () => at.write(at.begun({ instrument: pocket.name(), side: 'sell', type: 'limit' })), 'Mod+z': at.undo, 'Mod+Shift+z': at.redo };
    const press = (e: KeyboardEvent) => { const act = does[pressed(e) ?? '']; if (!act || e.defaultPrevented || at.covered() || (e.target as Element).matches('input,button')) return; e.preventDefault(); act(); };
    addEventListener('keydown', press);
    onCleanup(() => removeEventListener('keydown', press));
  });
  // A name's deck stays when another tab is open, with its chart where it was left.
  const over = () => { const s = pocket.sheet(); return s === 'ticket' ? undefined : s; }, deck = () => { if (chart()) setMet(true); return met(); };
  return (
    <div class="phone" classList={{ writing: pocket.sheet() === 'ticket', charting: chart() && pocket.page() === 'Chart' }}>
      <div class="head-room"><TimeBar /><Show when={at.scene}>{(s) => <Meter of={s()} />}</Show></div>
      <div class="screens">
        <Show when={deck()}><div class="kept" hidden={!chart()}><Deck shown={chart} /></div></Show>
        <Switch><Match when={pocket.tab() === 'Markets'}><Markets use={markets} /></Match><Match when={pocket.tab() === 'Positions'}><Positions /></Match><Match when={pocket.tab() === 'Play'}><Play /></Match></Switch>
      </div>
      <Show when={pocket.sheet() === 'ticket'} fallback={<Foot />}><Ticket /></Show>
      <Show when={over()} keyed>{(name) => <><div class="behind" onClick={close} /><Dynamic component={SHEETS[name]} /></>}</Show>
      <Peek />
      <StageCard phone />
      <FirstMinute />
    </div>
  );
}

export function Pocket(p: { desk: Shell }): JSX.Element {
  const pocket = createPocket(p.desk);
  return <ShellContext.Provider value={pocket.shell}><PocketContext.Provider value={pocket}><Frame /></PocketContext.Provider></ShellContext.Provider>;
}
