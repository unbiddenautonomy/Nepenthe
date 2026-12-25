/** The fourth proof task: the desk on a phone. On a phone this page is the real layout. On a laptop it stands five phones side by side. */
import '../../look/fonts.css';
import '../../look/tokens.css';
import '../../look/desk.css';
import '../../look/ui.css';
import './page.css';
import { createEffect, createSignal, For, Match, onCleanup, Show, Switch, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { Change, count } from '../../src/ui/figures.tsx';
import { Icon, type IconName } from '../../src/ui/icons.tsx';
import { Choice } from '../../src/ui/pane.tsx';
import { indices } from '../trade/sample.ts';
import { Deck, Markets, named, Play, Positions } from './screens.tsx';
import { Board, Day, Lenses, Said, Ticket } from './sheets.tsx';
import { pocket, type Start, type Tab } from './state.ts';

type Theme = 'Day' | 'Night';
const root = document.documentElement, TABS: [Tab, IconName][] = [['Markets', 'markets'], ['Chart', 'chart'], ['Positions', 'positions'], ['Play', 'play']];

function Phone(p: { start: Start; theme: Theme; flip: () => void }): JSX.Element {
  const at = pocket(p.start), nifty = indices[0]!;
  let pulled = 0;
  const tab = ([name, icon]: [Tab, IconName]) => <button role="tab" aria-selected={at.tab() === name} onClick={() => { at.setTab(name); at.setSheet(undefined); }}><Icon of={icon} />{name}</button>;
  const over = () => at.sheet() !== undefined && at.sheet() !== 'ticket';
  return (
    <div class="phone">
      <header class="time">
        <button class="glass clock" aria-label={at.paused() ? 'Go on. Pull down for the day' : 'Pause the market. Pull down for the day'} onPointerDown={(e) => { pulled = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerUp={(e) => { if (e.clientY - pulled > 24) at.setSheet('day'); else at.setPaused(!at.paused()); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); at.setPaused(!at.paused()); } if (e.key === 'ArrowDown') at.setSheet('day'); }}>
          <Icon of={at.paused() ? 'play' : 'pause'} /><time class="num">11:02</time><span class="pace num">{at.paused() ? 'Paused' : '30×'}</span>
          <span class="nifty">{named(nifty.id)}<span class="num">{count(Math.round(nifty.last))}</span><Change of={nifty.change} after="%" /></span>
          <i class="ran" aria-hidden="true" />
        </button>
        <button class="flip" aria-label={p.theme === 'Day' ? 'Turn to night' : 'Turn to day'} onClick={() => p.flip()}><Icon of={p.theme === 'Day' ? 'moon' : 'sun'} /></button>
      </header>
      <div class="body">
        <Switch><Match when={at.tab() === 'Markets'}><Markets at={at} /></Match><Match when={at.tab() === 'Chart'}><Deck at={at} look={p.theme} /></Match><Match when={at.tab() === 'Positions'}><Positions at={at} /></Match><Match when={at.tab() === 'Play'}><Play at={at} /></Match></Switch>
      </div>
      <Show when={at.sheet() === 'ticket'} fallback={<div class="foot">
        <button class="squawk" onClick={() => at.setSheet('assistant')}><i class="light" aria-hidden="true" /><span role="status">{at.said().at(-1)!.text}</span></button>
        <nav class="tabs" role="tablist" aria-label="Screens">{tab(TABS[0]!)}{tab(TABS[1]!)}<button class="trade" onClick={() => at.write('Buy')}><Icon of="trade" />Trade</button>{tab(TABS[2]!)}{tab(TABS[3]!)}</nav>
      </div>}><Ticket at={at} /></Show>
      <Show when={over()}><div class="behind" onClick={() => at.setSheet(undefined)} />
        <Switch><Match when={at.sheet() === 'lenses'}><Lenses at={at} /></Match><Match when={at.sheet() === 'evidence'}><Board at={at} /></Match><Match when={at.sheet() === 'day'}><Day at={at} /></Match><Match when={at.sheet() === 'assistant'}><Said at={at} /></Match></Switch></Show>
    </div>
  );
}

const FIVE: [string, string, Start][] = [
  ['Markets', 'Find a name', { tab: 'Markets' }], ['Chart', 'Read it, one lens at a time', { tab: 'Chart', lens: 'Momentum' }], ['Ticket', 'Slide to send', { tab: 'Chart', sheet: 'ticket' }], ['Ladder', 'Pick a price with a thumb', { tab: 'Chart', page: 'Ladder' }], ['Play', 'Start something short', { tab: 'Play' }],
];

function Page(): JSX.Element {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches && root.dataset['theme'] !== 'light' || root.dataset['theme'] === 'dark', wide = matchMedia('(min-width:600px) and (min-height:500px)');
  const [theme, setTheme] = createSignal<Theme>(dark ? 'Night' : 'Day'), [wall, setWall] = createSignal(wide.matches), [size, setSize] = createSignal(1);
  // The charts read their colours when `shown` changes, which is after the page has them.
  const [shown, setShown] = createSignal<Theme>(theme());
  const dress = () => { root.dataset['theme'] = theme() === 'Day' ? 'light' : 'dark'; root.dataset['accent'] = 'blue'; setShown(theme()); };
  dress();
  createEffect(dress);
  const fit = () => { setWall(wide.matches); const w = innerWidth - 48, n = w > 1040 ? 5 : w > 860 ? 3 : 2; setSize(Math.min(1, (w - (n - 1) * 20) / n / 390)); };
  fit();
  addEventListener('resize', fit);
  onCleanup(() => removeEventListener('resize', fit));
  const flip = () => setTheme(theme() === 'Day' ? 'Night' : 'Day');
  return (
    <Show when={wall()} fallback={<Phone start={{ tab: 'Chart' }} theme={shown()} flip={flip} />}>
      <div class="wall">
        <header><h1>The desk on a phone</h1><p>Five of its screens. Open this page on your phone to use them for real. Prices are made up and nothing trades.</p><Choice label="Theme" of={['Day', 'Night']} at={theme()} pick={setTheme} /></header>
        <div class="five" style={{ '--size': size() }}><For each={FIVE}>{([name, job, start]) => <figure><div class="case"><Phone start={{ ...start, still: true }} theme={shown()} flip={flip} /></div><figcaption>{name}<small>{job}</small></figcaption></figure>}</For></div>
      </div>
    </Show>
  );
}
// The chart draws its words on a canvas, which does not wait for a font to arrive.
void Promise.all(['500 12px "Inter"', '500 12px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'A₹1'))).then(() => render(() => <Page />, document.getElementById('desk')!));
