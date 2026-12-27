/** The X-ray and the scorecard as panes. The X-ray waits for the end of the session, and the scorecard keeps up with it. */
import { Show, type JSX } from 'solid-js';
import { EndButton } from '../after/parts.tsx';
import { taken } from '../desk/taken.ts';
import { Scorecard, scoreRows } from '../after/scorecard.tsx';
import { createScored } from '../after/scored.ts';
import { XrayView } from '../after/xray.tsx';
import { KINDS } from '../contract/xray.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { Icon } from '../ui/icons.tsx';

export function Xray(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), told = () => at.review?.step() === 'told', ended = () => at.stood() === 'over';
  p.at.tell((): Rows => ({ title: 'X-ray', heads: [{ name: 'Name', as: 'name' }, { name: 'Time', as: 'time' }, { name: 'Side', as: 'text' }, { name: 'Shares', as: 'count' }, { name: 'Price', as: 'price' }, { name: 'Worth', as: 'price' }, { name: 'Taken by', as: 'text' }], rows: taken(at.account().fills, at.review?.xray()?.met ?? []).map((t) => [t.instrument, t.time, t.side === 'buy' ? 'Buy' : 'Sell', t.qty, Math.round(t.px), Math.round(t.worth), t.from.map((x) => KINDS[x.kind].name).join(', ')]) }));
  return (
    <div class="scroll">
      <Show when={ended() && told()} fallback={
        <div class="not-yet"><Icon of="eye" /><h3>{ended() ? 'The X-ray is ready to open' : `The X-ray opens when the ${at.scene ? 'scene' : 'session'} ends`}</h3>
          <p>{at.review ? 'It shows what no real market can: what each share was worth under its price, whose word was true, who took each of your trades, and what your own orders did.' : 'It needs a market whose truth is known, and this feed has none.'}</p>
          <Show when={ended()} fallback={<EndButton class="main" />}><button class="main" onClick={() => { at.uncover(false); at.review?.open(); }}>Guess first, then look</button></Show></div>}>
        <XrayView name={p.at.name()} pick={p.at.pick} /></Show>
    </div>
  );
}

export function Score(p: { at: PaneUse }): JSX.Element {
  const at = useShell(), score = createScored(at, p.at.shown);
  p.at.tell(() => scoreRows(score()));
  return <div class="scroll"><Scorecard of={score()} /></div>;
}
