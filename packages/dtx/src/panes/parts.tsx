/** Pieces that several panes share. */
import { Show, type JSX } from 'solid-js';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Change, Name, Price } from '../ui/figures.tsx';

/** The name a pane is on, in its header. */
export const NameAbout = (p: { at: PaneUse }): JSX.Element => <Name of={p.at.name()} />;

/** The last price and the day's change of a name, kept fresh. */
export function LastOf(p: { id: string }): JSX.Element {
  return <Show when={p.id} keyed>{(id) => { const at = useShell(), quote = at.quoteOf(id), before = at.instrument(id).previousClose; return <Show when={quote()}>{(q) => <><Price of={q().last / 100} /><Change of={(q().last / before - 1) * 100} after="%" /></>}</Show>; }}</Show>;
}
