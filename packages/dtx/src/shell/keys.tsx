/** The keys: what is written on a key, the list of them all, and the pane where they can be moved. */
import { createSignal, For, Show, type JSX } from 'solid-js';
import { ACTION_NAMES, ACTIONS, actionOn, keyFor, pressed, TAKEN, written, type Action } from '../desk/keys.ts';
import { useShell, type Shell } from './state.ts';

export const onMac = /Mac|iPhone|iPad/.test(navigator.platform);
/** A key by its name, for a title. */
export const keyName = (at: Shell, of: Action): string => written(keyFor(of, at.arranged().keys), onMac);
export const KeyFor = (p: { of: Action }): JSX.Element => { const at = useShell(); return <kbd>{written(keyFor(p.of, at.arranged().keys), onMac)}</kbd>; };

const PARTS = ['Trade', 'Chart', 'Panes', 'Time', 'Desk'] as const;
export function KeyList(p: { fixed?: boolean }): JSX.Element {
  const at = useShell(), [waits, setWaits] = createSignal<Action>(), [wrong, setWrong] = createSignal('');
  const take = (action: Action) => (e: KeyboardEvent) => {
    if (waits() !== action) return;
    const key = pressed(e), mine = at.arranged().keys;
    if (!key) return;
    e.preventDefault();
    e.stopPropagation();
    if (key === 'Escape') { setWaits(undefined); setWrong(''); return; }
    const other = actionOn(key, mine);
    if (TAKEN.has(key) || /^[1-8]$/.test(key)) { setWrong(`${written(key, onMac)} is needed elsewhere. Try another`); return; }
    if (other && other !== action) { setWrong(`${written(key, onMac)} already does this: ${ACTIONS[other][1].toLowerCase()}`); return; }
    at.rekey(`moved a key`, { ...mine, [action]: key });
    setWaits(undefined);
    setWrong('');
  };
  return (
    <div class="keylist scroll">
      <For each={PARTS}>{(part) => (
        <section><h3>{part}</h3>
          <Show when={part === 'Desk'}><p><span>Turn to a workspace</span><kbd>1</kbd><i>to</i><kbd>8</kbd></p><p><span>Look at any name without leaving</span><i>hold</i><kbd>{onMac ? '⌥' : 'Alt'}</kbd></p></Show>
          <For each={ACTION_NAMES.filter((a) => ACTIONS[a][2] === part)}>{(a) => (
            <p><span>{ACTIONS[a][1]}<Show when={waits() === a}><small role="status">{wrong() || 'Press the new key, or Escape'}</small></Show></span>
              <Show when={!p.fixed} fallback={<KeyFor of={a} />}><button class="rekey" aria-label={`Move the key for: ${ACTIONS[a][1]}`} aria-pressed={waits() === a} onClick={() => { setWaits(waits() === a ? undefined : a); setWrong(''); }} onKeyDown={take(a)} onBlur={() => { if (waits() === a) setWaits(undefined); }}><KeyFor of={a} /></button></Show></p>
          )}</For>
        </section>
      )}</For>
      <Show when={!p.fixed}><button class="tool words" disabled={!Object.keys(at.arranged().keys).length} onClick={() => at.rekey('put every key back', {})}>Put every key back</button></Show>
    </div>
  );
}
