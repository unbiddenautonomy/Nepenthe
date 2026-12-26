/** The settings of how the desk looks and counts. Each is a setting like any other, so undo covers it. */
import { For, Show, type JSX } from 'solid-js';
import { ACCENTS, type Look } from '../desk/saved.ts';
import { Panel } from '../ui/menu.tsx';
import { Choice } from '../ui/pane.tsx';
import { useShell } from './state.ts';

const THEMES = { 'Follow': 'system', 'Day': 'day', 'Night': 'night' } as const, DENSITIES = { Comfortable: 'comfortable', Compact: 'compact', Pro: 'pro' } as const, GROUPINGS = { 'Lakh, crore': 'lakh', 'Million': 'million' } as const;
const keyOf = <T extends string>(of: Record<T, string>, v: string): T => (Object.keys(of) as T[]).find((k) => of[k] === v)!;

/** A phone has one density, so only the laptop asks about rows. */
export function LookRows(p: { rows?: boolean }): JSX.Element {
  const at = useShell(), { look } = at, row = (name: string, choice: JSX.Element) => <div class="setting"><span>{name}</span>{choice}</div>, dress = (to: Partial<Look>) => at.dress('changed how the desk looks', to);
  return (
    <>
      {row('Light', <Choice label="Light" of={Object.keys(THEMES) as (keyof typeof THEMES)[]} at={keyOf(THEMES, look().theme)} pick={(k) => dress({ theme: THEMES[k] })} />)}
      <Show when={p.rows}>{row('Rows', <Choice label="Rows" of={Object.keys(DENSITIES) as (keyof typeof DENSITIES)[]} at={keyOf(DENSITIES, look().density)} pick={(k) => dress({ density: DENSITIES[k] })} />)}</Show>
      {row('Large figures', <Choice label="Large figures" of={Object.keys(GROUPINGS) as (keyof typeof GROUPINGS)[]} at={keyOf(GROUPINGS, look().grouping)} pick={(k) => dress({ grouping: GROUPINGS[k] })} />)}
      {row('Accent', <div class="accents" role="radiogroup" aria-label="Accent"><For each={ACCENTS}>{(a) => <button role="radio" data-accent={a} aria-checked={look().accent === a} aria-label={a} onClick={() => dress({ accent: a })} />}</For></div>)}
    </>
  );
}
export const LookPanel = (p: { from: Element; close: () => void }): JSX.Element =>
  <Panel from={p.from} label="How the desk looks" class="looks" close={p.close}><LookRows rows /><p class="quiet">Compact and Pro bring more panes to Trade, unless you have arranged it yourself.</p></Panel>;
