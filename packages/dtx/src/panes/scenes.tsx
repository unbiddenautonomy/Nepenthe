/** The scenes there are, what was won in each, and a way into them. */
import { For, Show, type JSX } from 'solid-js';
import { EndButton } from '../after/parts.tsx';
import type { SceneBrief } from '../contract/play.ts';
import type { Rows } from '../desk/table.ts';
import { useShell, type PaneUse } from '../shell/state.ts';
import { whole } from '../shell/stage.tsx';
import { count } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Medal, MEDALS } from '../ui/medal.tsx';

/** The way to the X-ray, where a visitor looks for something to do: what it tells, and the press that is next on the way to it. */
function WayIn(p: { phone?: boolean | undefined }): JSX.Element {
  const at = useShell(), over = () => at.stood() === 'over', what = () => (at.scene ? 'scene' : 'day');
  return (
    <Show when={at.review}><section class="way-in" aria-label="The X-ray">
      <Icon of="eye" />
      <div class="about-it"><h3>The X-ray</h3><Show when={!p.phone} fallback={<p>It opens when your {what()} ends, and shows the real worth of each share, the made-up stories, and who took your trades.</p>}>
        <p>What was hidden while you traded: the real worth of each share, which stories were made up, and who took your trades.</p><span class="note">{over() ? `Your ${what()} is over, so it can be opened.` : `It opens when your ${what()} ends.`}</span></Show></div>
      <Show when={over()} fallback={<EndButton class="ender" />}><button class="ender ready" onClick={() => { at.uncover(false); at.review?.open(); }}>Open the X-ray</button></Show>
    </section></Show>
  );
}

/** A phone has room for one thing at a time, so it says less, and begins with the way to the X-ray, which would be out of sight below the scenes. */
export function SceneCards(p: { phone?: boolean }): JSX.Element {
  const at = useShell(), on = (s: SceneBrief) => at.scene?.id === s.id;
  return (
    <div class="scenes">
      <Show when={!p.phone} fallback={<><WayIn phone /><p class="lead">Each scene is a few minutes of market with a goal. Your day waits for you while you play.</p></>}>
        <p class="lead">Each scene is a few minutes of market with a goal and three medals, and ends with its X-ray. It is dealt from several days, so a second go is a new one. Your free play waits for you where you left it.</p></Show>
      <ul><For each={at.play?.scenes ?? []} fallback={<li class="empty">Scenes need the simulated market.</li>}>{(s) => <li class="scene" data-scene={s.id}>
        <Medal of={at.won()[s.id]?.medal ?? 0} size={44} />
        <div class="about-it"><small>{s.family}</small><h3>{s.title}</h3><p>{s.teaches}</p><span class="note">About {s.minutes} minutes, {count(s.takes)} days<Show when={at.won()[s.id]}>{(w) => <>. Best {w().score < 0 ? 'a loss of ' : ''}{whole(w().score)}</>}</Show></span></div>
        <button class="go" aria-label={`Play ${s.title}`} disabled={!at.stage} onClick={() => at.stage?.open(s.id)}><Icon of="play" />{on(s) ? 'Another day' : 'Play'}</button>
      </li>}</For></ul>
      <Show when={!p.phone}><WayIn /></Show>
      <Show when={at.scene}><button class="back" onClick={() => at.stage?.leave()}>Back to the market</button></Show>
      <Show when={p.phone && at.door}><button class="back" onClick={() => at.greet(true)}>About this desk, and the tour</button></Show>
      <p class="note">Roles, drills, today’s market and Career come later.</p>
    </div>
  );
}

export function Scenes(p: { at: PaneUse }): JSX.Element {
  const at = useShell();
  p.at.tell((): Rows => ({ title: 'Scenes', heads: [{ name: 'Scene', as: 'text' }, { name: 'About', as: 'text' }, { name: 'Minutes', as: 'number' }, { name: 'Best medal', as: 'text' }, { name: 'Best score', as: 'price' }, { name: 'Played', as: 'number' }], rows: (at.play?.scenes ?? []).map((s) => { const w = at.won()[s.id]; return [s.title, s.family, s.minutes, w ? MEDALS[w.medal] : '', w?.score ?? '', w?.times ?? 0]; }) }));
  return <div class="scroll"><SceneCards /></div>;
}
