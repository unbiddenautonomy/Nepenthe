/** The scenes there are, what was won in each, and a way into them. */
import { For, Show, type JSX } from 'solid-js';
import type { SceneBrief } from '../contract/play.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { whole } from '../shell/stage.tsx';
import { count } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Medal, MEDALS } from '../ui/medal.tsx';

export function SceneCards(): JSX.Element {
  const at = useShell(), on = (s: SceneBrief) => at.scene?.id === s.id;
  return (
    <div class="scenes">
      <p class="lead">Each scene is a few minutes of market with a goal and three medals. It is dealt from several days, so a second go is a new one. Your free play waits for you where you left it.</p>
      <ul><For each={at.play?.scenes ?? []} fallback={<li class="empty">Scenes need the simulated market.</li>}>{(s) => <li class="scene" data-scene={s.id}>
        <Medal of={at.won()[s.id]?.medal ?? 0} size={44} />
        <div class="about-it"><small>{s.family}</small><h3>{s.title}</h3><p>{s.teaches}</p><span class="note">About {s.minutes} minutes, {count(s.takes)} days<Show when={at.won()[s.id]}>{(w) => <>. Best {w().score < 0 ? 'a loss of ' : ''}{whole(w().score)}</>}</Show></span></div>
        <button class="go" aria-label={`Play ${s.title}`} disabled={!at.stage} onClick={() => at.stage?.open(s.id)}><Icon of="play" />{on(s) ? 'Another day' : 'Play'}</button>
      </li>}</For></ul>
      <Show when={at.scene}><button class="back" onClick={() => at.stage?.leave()}>Back to the market</button></Show>
      <p class="note">Roles, drills, today’s market and Career come later.</p>
    </div>
  );
}

export function Scenes(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell((): Rows => ({ title: 'Scenes', heads: [{ name: 'Scene', as: 'text' }, { name: 'About', as: 'text' }, { name: 'Minutes', as: 'number' }, { name: 'Best medal', as: 'text' }, { name: 'Best score', as: 'price' }, { name: 'Played', as: 'number' }], rows: (at.play?.scenes ?? []).map((s) => { const w = at.won()[s.id]; return [s.title, s.family, s.minutes, w ? MEDALS[w.medal] : '', w?.score ?? '', w?.times ?? 0]; }) }));
  return <div class="scroll"><SceneCards /></div>;
}
