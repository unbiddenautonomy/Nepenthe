/** The whole desk: the strip, the workspace keys and the floor, dressed as the visitor likes, with every key they can press. */
import { createEffect, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Desk as Market } from '../contract/connect.ts';
import { actionOn, pressed, type Action } from '../desk/keys.ts';
import { ACCENTS, type Look } from '../desk/saved.ts';
import { SPACES, type Space } from '../desk/spaces.ts';
import { PANES } from '../panes/index.tsx';
import { Icon } from '../ui/icons.tsx';
import { nameFrom } from '../ui/mark.ts';
import { Panel } from '../ui/menu.tsx';
import { Choice } from '../ui/pane.tsx';
import { Floor, type Steps } from './floor.tsx';
import { KeyFor, KeyList } from './keys.tsx';
import { Peek } from './peek.tsx';
import { createShell, ShellContext, useShell, type Shelf } from './state.ts';
import { Strip } from './strip.tsx';

const THEMES = { 'Follow': 'system', 'Day': 'day', 'Night': 'night' } as const, DENSITIES = { Comfortable: 'comfortable', Compact: 'compact', Pro: 'pro' } as const, GROUPINGS = { 'Lakh, crore': 'lakh', 'Million': 'million' } as const;
const keyOf = <T extends string>(of: Record<T, string>, v: string): T => (Object.keys(of) as T[]).find((k) => of[k] === v)!;

/** How the desk looks and counts. Each choice is a setting like any other, so undo covers it. */
function LookPanel(p: { from: Element; close: () => void }): JSX.Element {
  const at = useShell(), look = at.look, row = (name: string, choice: JSX.Element) => <div class="setting"><span>{name}</span>{choice}</div>, dress = (to: Partial<Look>) => at.dress('changed how the desk looks', to);
  return (
    <Panel from={p.from} label="How the desk looks" class="looks" close={p.close}>
      {row('Light', <Choice label="Light" of={Object.keys(THEMES) as (keyof typeof THEMES)[]} at={keyOf(THEMES, look().theme)} pick={(k) => dress({ theme: THEMES[k] })} />)}
      {row('Rows', <Choice label="Rows" of={Object.keys(DENSITIES) as (keyof typeof DENSITIES)[]} at={keyOf(DENSITIES, look().density)} pick={(k) => dress({ density: DENSITIES[k] })} />)}
      {row('Large figures', <Choice label="Large figures" of={Object.keys(GROUPINGS) as (keyof typeof GROUPINGS)[]} at={keyOf(GROUPINGS, look().grouping)} pick={(k) => dress({ grouping: GROUPINGS[k] })} />)}
      {row('Accent', <div class="accents" role="radiogroup" aria-label="Accent"><For each={ACCENTS}>{(a) => <button role="radio" data-accent={a} aria-checked={look().accent === a} aria-label={a} onClick={() => dress({ accent: a })} />}</For></div>)}
      <p class="quiet">Compact and Pro bring more panes to Trade, unless you have arranged it yourself.</p>
    </Panel>
  );
}

function Rail(p: { keys: () => void }): JSX.Element {
  const at = useShell(), [open, setOpen] = createSignal(false);
  let look!: HTMLButtonElement;
  return (
    <nav class="rail" aria-label="Workspaces">
      <For each={SPACES}>{(name, i) => <button aria-current={at.space() === i() + 1 ? 'page' : undefined} onClick={() => at.go(i() + 1)}><kbd>{i() + 1}</kbd>{name}</button>}</For>
      <button class="last" ref={look} aria-haspopup="dialog" aria-expanded={open()} onClick={() => setOpen(!open())}><kbd><Icon of="sun" /></kbd>Look</button>
      <button onClick={() => at.open('LAY')}><kbd><Icon of="flip" /></kbd>Layouts</button>
      <button onClick={() => p.keys()}><KeyFor of="keys" />Keys</button>
      <Show when={open()}><LookPanel from={look} close={() => setOpen(false)} /></Show>
    </nav>
  );
}

function Frame(): JSX.Element {
  const at = useShell(), root = document.documentElement, night = matchMedia('(prefers-color-scheme: dark)'), [dark, setDark] = createSignal(night.matches), [listing, setListing] = createSignal(false);
  let steps!: Steps;
  const turned = () => setDark(night.matches);
  night.addEventListener('change', turned);
  onCleanup(() => night.removeEventListener('change', turned));
  createEffect(() => { const { theme, accent, density } = at.look(); root.dataset['theme'] = (theme === 'system' ? dark() : theme === 'night') ? 'dark' : 'light'; root.dataset['accent'] = accent; root.dataset['density'] = density; at.dressedNow(); });

  const trade = (side: 'buy' | 'sell') => at.write({ instrument: at.nameIn(at.here()), side, type: 'market' });
  const does: Record<Action, () => void> = {
    command: () => document.dispatchEvent(new Event('dtx:command')), commandToo: () => document.dispatchEvent(new Event('dtx:command')), keys: () => setListing(!listing()), undo: at.undo, redo: at.redo,
    pause: at.pause, step: () => at.step(1), faster: () => at.pace(1), slower: () => at.pace(-1),
    buy: () => trade('buy'), sell: () => trade('sell'), depth: () => { at.open('Q', { name: at.nameIn(at.here()) }); }, chart: () => { at.open('GP', { name: at.nameIn(at.here()) }); },
    zoom: () => at.zoom(), flip: () => at.flip(), close: () => at.shut(at.focused()),
    left: () => steps.step('left'), right: () => steps.step('right'), up: () => steps.step('up'), down: () => steps.step('down'),
    moveLeft: () => steps.carry('left'), moveRight: () => steps.carry('right'), moveUp: () => steps.carry('up'), moveDown: () => steps.carry('down'), nextTab: () => steps.tab(),
  };
  onMount(() => {
    const press = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = el.matches('input,textarea,select,[contenteditable]'), key = pressed(e);
      if (!key || e.defaultPrevented) return;
      if (key === 'Escape') { if (listing()) setListing(false); else if (at.zoomed()) at.zoom(); return; }
      // While a field has the keyboard, only a key held with Ctrl or Command is the desk's, and undo there is the field's own.
      const action = actionOn(key, at.arranged().keys);
      if (typing && !(key.startsWith('Mod+') && action && action !== 'undo' && action !== 'redo')) return;
      if (/^[1-8]$/.test(key)) { e.preventDefault(); at.go(Number(key)); return; }
      // A button reached with the keyboard answers to the space bar itself. One that was only clicked does not keep it.
      if (!action || (key === 'Space' && el.closest('button,a')?.matches(':focus-visible'))) return;
      e.preventDefault();
      does[action]();
    };
    addEventListener('keydown', press);
    onCleanup(() => removeEventListener('keydown', press));
    at.start();
  });
  return (
    <div class="desk" data-zoomed={at.zoomed() ? '' : undefined}>
      <Strip /><Rail keys={() => setListing(!listing())} /><Floor steps={(s) => { steps = s; }} /><Peek />
      <Show when={listing()}><aside class="allkeys" aria-label="Keys"><header><h2>Keys</h2><span class="quiet">{PANES[at.here()?.kind ?? 'SOON']!.title} has the keyboard</span><button class="tool words" onClick={() => { setListing(false); at.open('KEYS'); }}>Move a key</button><button class="tool" aria-label="Close" onClick={() => setListing(false)}><Icon of="close" /></button></header><KeyList fixed /></aside></Show>
    </div>
  );
}

export function Desk(p: { market: Market; shelf?: Shelf; link?: Space }): JSX.Element {
  nameFrom(p.market.feed.about);
  return <ShellContext.Provider value={createShell(p.market, p.shelf, p.link)}><Frame /></ShellContext.Provider>;
}
