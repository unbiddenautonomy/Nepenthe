/** The whole desk: the strip, the workspace keys and the floor, dressed as the visitor likes, with every key they can press. */
import { createEffect, createSignal, For, onCleanup, onMount, Show, type JSX } from 'solid-js';
import type { Desk as Market } from '../contract/connect.ts';
import type { Time } from '../contract/feed.ts';
import { actionOn, pressed, type Action } from '../desk/keys.ts';
import { panesOf, sizeOf } from '../desk/layout.ts';
import { SPACES, type Space } from '../desk/spaces.ts';
import { turnLens } from '../panes/chart.tsx';
import { chartAt } from '../panes/chart-use.ts';
import { PANES } from '../panes/index.tsx';
import { Pocket } from '../pocket/pocket.tsx';
import { Icon } from '../ui/icons.tsx';
import { nameFrom } from '../ui/mark.ts';
import { FirstMinute } from './first-laptop.tsx';
import { Floor, type Steps } from './floor.tsx';
import { KeyFor, KeyList } from './keys.tsx';
import { LookPanel } from './look.tsx';
import { Peek } from './peek.tsx';
import { Ribbon, SquawkLine } from './ribbon.tsx';
import { StageCard } from './debrief.tsx';
import { Calls } from './stage.tsx';
import { createShell, ShellContext, useShell, type Shelf, type Stage } from './state.ts';
import { Strip } from './strip.tsx';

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

function Wall(): JSX.Element {
  const at = useShell(), [listing, setListing] = createSignal(false);
  let steps!: Steps;

  const trade = (side: 'buy' | 'sell') => at.here()?.kind === 'TICKET' ? at.turnTo(side) : at.write(at.begun({ instrument: at.nameIn(at.here()), side, type: 'market' }));
  /** The chart that has the keyboard, or else the first there is. */
  const onChart = (act: (id: string) => void) => () => { const here = at.here(), id = (here?.kind === 'GP' ? here : panesOf(at.root()).find((p) => p.kind === 'GP'))?.id; if (id) act(id); };
  const does: Record<Action, () => void> = {
    lens: onChart((id) => { turnLens(at, id, 1); }), lensBefore: onChart((id) => { turnLens(at, id, -1); }), studies: onChart((id) => { chartAt(id).setMenu('studies'); }), draw: onChart((id) => { at.hold(id, { tools: !(at.holds(id).tools ?? chartAt(id).wide()) }); }),
    command: () => document.dispatchEvent(new Event('dtx:command')), commandToo: () => document.dispatchEvent(new Event('dtx:command')), keys: () => setListing(!listing()), undo: at.undo, redo: at.redo,
    pause: at.pause, step: () => at.step(1), skip: at.skip, direct: at.direct, now: () => at.lookBack(undefined), faster: () => at.pace(1), slower: () => at.pace(-1),
    buy: () => trade('buy'), sell: () => trade('sell'), depth: () => { at.open('Q', { name: at.nameIn(at.here()) }); }, chart: () => { at.open('GP', { name: at.nameIn(at.here()) }); },
    zoom: () => at.zoom(), flip: () => at.flip(), close: () => at.shut(at.focused()),
    left: () => steps.step('left'), right: () => steps.step('right'), up: () => steps.step('up'), down: () => steps.step('down'),
    moveLeft: () => steps.carry('left'), moveRight: () => steps.carry('right'), moveUp: () => steps.carry('up'), moveDown: () => steps.carry('down'), nextTab: () => steps.tab(),
  };
  onMount(() => {
    const press = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = el.matches('input,textarea,select,[contenteditable]'), key = pressed(e);
      // While a card stands over the desk, the desk has no keys.
      if (!key || e.defaultPrevented || at.covered()) return;
      if (key === 'Escape') { if (listing()) setListing(false); else if (at.past() !== undefined) at.lookBack(undefined); else if (at.zoomed()) at.zoom(); return; }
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
  });
  return (
    <div class="desk" data-zoomed={at.zoomed() ? '' : undefined}>
      <Strip /><Rail keys={() => setListing(!listing())} /><Floor steps={(s) => { steps = s; }} /><SquawkLine /><Ribbon /><Peek /><Calls /><StageCard /><FirstMinute />
      <Show when={listing()}><aside class="allkeys" aria-label="Keys"><header><h2>Keys</h2><span class="quiet">{PANES[at.here()?.kind ?? 'SOON']!.title} has the keyboard</span><button class="tool words" onClick={() => { setListing(false); at.open('KEYS'); }}>Move a key</button><button class="tool" aria-label="Close" onClick={() => setListing(false)}><Icon of="close" /></button></header><KeyList fixed /></aside></Show>
    </div>
  );
}

/** Dresses the page, and gives it the desk that suits its size. */
function Frame(): JSX.Element {
  const at = useShell(), root = document.documentElement, phone = () => sizeOf(innerWidth, innerHeight) === 'phone', [pocket, setPocket] = createSignal(phone()), see = () => setPocket(phone());
  addEventListener('resize', see);
  onCleanup(() => removeEventListener('resize', see));
  // The bar above the page, where a browser has one, takes the colour of the strip under it.
  const bar = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
  // A phone has one density. What a laptop was set to waits for the laptop.
  createEffect(() => { const { accent, density } = at.look(); root.dataset['theme'] = at.night() ? 'dark' : 'light'; root.dataset['accent'] = accent; root.dataset['density'] = pocket() ? 'comfortable' : density; if (bar) bar.content = getComputedStyle(root).getPropertyValue('--edge').trim(); at.dressedNow(); });
  onMount(at.start);
  return <Show when={pocket()} fallback={<Wall />}><Pocket desk={at} /></Show>;
}

/** `from` is the time at which the visit begins, when the day has already run for a while. */
export function Desk(p: { market: Market; shelf?: Shelf; link?: Space; from?: Time; stage?: Stage; door?: boolean }): JSX.Element {
  nameFrom(p.market.feed.about);
  return <ShellContext.Provider value={createShell(p.market, { shelf: p.shelf, link: p.link, from: p.from, stage: p.stage, door: p.door })}><Frame /></ShellContext.Provider>;
}
