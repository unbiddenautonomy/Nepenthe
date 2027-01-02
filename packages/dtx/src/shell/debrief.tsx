/** What stands over the desk when a session is over: the result, three questions, and the X-ray with the scorecard. A scene and a day of free play end alike, on the laptop and on the phone. */
import { createEffect, createSignal, For, Show, type JSX } from 'solid-js';
import { Scorecard } from '../after/scorecard.tsx';
import { createScored } from '../after/scored.ts';
import { XrayView } from '../after/xray.tsx';
import { Change, count } from '../ui/figures.tsx';
import { Icon } from '../ui/icons.tsx';
import { Medal, MEDALS, type Won } from '../ui/medal.tsx';
import { Choice } from '../ui/pane.tsx';
import { Evening } from './between.tsx';
import { Brief, Card, inRupees, Told, whole } from './stage.tsx';
import { dateText } from './strip.tsx';
import { useShell } from './state.ts';

const NEXT: Record<Exclude<Won, 0>, string> = { 1: 'bronze', 2: 'silver', 3: 'gold' };
const ENDS = { time: 'The scene has run its time.', left: 'You finished early.' } as const, DAY = { time: 'The market has closed.', left: 'You ended it here.' } as const;
const titleOf = (at: ReturnType<typeof useShell>) => at.scene?.title ?? 'Free play';

/** Another go: the next day of a scene, or the next session of free play. */
function Again(p: { main?: boolean; short?: boolean }): JSX.Element {
  const at = useShell(), { scene } = at;
  return <button class={p.main ? 'main' : 'plain'} disabled={!at.stage} onClick={() => { if (scene) at.stage?.open(scene.id); else at.stage?.onward(); }}>{!scene ? `On to ${at.play?.next ? dateText(at.play.next) : 'the next session'}` : scene.takes < 2 ? 'Play again' : p.short ? 'Another day' : 'Play another day'}</button>;
}

/** What came of it, and the way to what was behind it. */
function Ending(): JSX.Element {
  const at = useShell(), { scene } = at, now = () => at.standing()!, medal = () => now().medal, best = () => scene && at.won()[scene.id], filled = () => at.account().orders.filter((o) => o.filled).length, open = () => at.account().positions.filter((x) => x.qty).length;
  const next = () => { const m = medal(); return !scene || m === 3 || now().ended === 'loss' ? undefined : { name: NEXT[(m + 1) as 1 | 2 | 3], more: scene.medals[m]! - now().score }; };
  const facts = (): [string, JSX.Element][] => [['Orders filled', count(filled())], ['Charges', whole(at.account().funds.charges.total)], ['At its worst', <Change of={Math.round(now().deepest / 100)} show={(n) => `₹${count(n)}`} />]];
  return (
    <Card label={`${titleOf(at)}, the end`} class="ending" escape={() => at.uncover(true)}>
      <header><Show when={scene}><Medal of={medal()} size={76} /></Show><div><small>{titleOf(at)}</small><h3>{scene ? MEDALS[medal()] : 'The day is over'}</h3><p>{now().ended === 'loss' ? `Your loss reached ${whole(scene?.loss ?? 0)}, and that ended it.` : (scene ? ENDS : DAY)[now().ended === 'left' ? 'left' : 'time']}</p></div></header>
      <div class="score"><Change of={Math.round(now().score / 100)} show={(n) => `₹${count(n)}`} /><span>after every charge<Show when={next()}>{(n) => <>. {whole(n().more)} more would have been {n().name}</>}</Show>.</span></div>
      <dl><For each={facts()}>{([k, v]) => <div><dt>{k}</dt><dd class="num">{v}</dd></div>}</For></dl>
      <Show when={open()}><p class="note">What you still held was counted at its last price.{at.account().positions.some((x) => x.product === 'delivery' && x.qty) && !scene ? ' Shares for delivery stay yours, and open with the next session.' : ''}</p></Show>
      <Show when={!scene}><Evening /></Show>
      <p class="opens"><Icon of="eye" /><span>The X-ray shows what was really going on: what each share was worth, whose word was true, and who took your trades.</span></p>
      <Show when={best()}>{(b) => <p class="note">Your best here: {MEDALS[b().medal].toLowerCase()}, {inRupees(b().score)}. Played {b().times === 1 ? 'once' : `${b().times} times`}.</p>}</Show>
      <footer>
        <button data-first class="main" onClick={() => at.review?.open()}>Open the X-ray</button><Again />
        <button class="plain" onClick={() => at.uncover(true)}>See the desk</button>
        <Show when={scene}><button class="plain" onClick={() => at.stage?.leave()}>Back to the market</button></Show>
      </footer>
    </Card>
  );
}

/** Three things to guess before the truth is told. Each may be let go. */
function Asking(): JSX.Element {
  const at = useShell(), review = at.review!, made = () => review.guesses().filter((g) => g.at !== undefined).length;
  // They come a moment after the card, and the first answer has the keyboard as soon as it is there.
  createEffect(() => { if (review.questions()) queueMicrotask(() => { document.querySelector<HTMLElement>('.asking [data-first]')?.focus({ preventScroll: true }); }); });
  return (
    <Card label="Before the X-ray opens" class="asking" escape={() => at.uncover(true)}>
      <header><small>{titleOf(at)}</small><h3>Guess before you look</h3></header>
      <p>Three questions that nobody in a real market can ever settle. Say when you are sure, and the desk keeps count of how often you were.</p>
      <Show when={review.questions()} fallback={<p class="note">{review.failed() ?? 'Writing them'}</p>}>{(all) => <ol><For each={all()}>{(q, i) => { const g = () => review.guesses()[i()]!; return (
        <li><p id={`ask-${i()}`}><Told text={q.asks} /></p>
          <div class="options" role="group" aria-labelledby={`ask-${i()}`}><For each={q.options}>{(o, n) => <button data-first={i() === 0 && n() === 0 ? '' : undefined} aria-pressed={g().at === n()} onClick={() => review.pick(i(), n())}>{o}</button>}</For></div>
          <button class="surely" role="switch" aria-checked={g().sure} disabled={g().at === undefined} onClick={() => review.sure(i(), !g().sure)}><i aria-hidden="true" />I am sure</button></li>); }}</For></ol>}</Show>
      <footer><button class="main" disabled={!review.questions()} onClick={review.tell}>{made() ? 'Show me' : 'Let them go, and show me'}</button><button class="plain" onClick={() => at.uncover(true)}>See the desk</button></footer>
    </Card>
  );
}

/** The whole of it: the truth on one page, and the score on the other. */
function Debrief(p: { phone?: boolean }): JSX.Element {
  const at = useShell(), review = at.review!, { scene } = at, score = createScored(at, () => true), [name, setName] = createSignal<string>();
  let scroll!: HTMLDivElement;
  const turn = (to: 'X-ray' | 'Scorecard') => { review.setPage(to); scroll.scrollTop = 0; };
  return (
    <Card label={`${titleOf(at)}, the X-ray`} class="debrief" escape={() => at.uncover(true)}>
      <header>
        <Show when={scene}><Medal of={at.standing()!.medal} size={34} /></Show><div class="titled"><h3>{titleOf(at)}</h3><Change of={Math.round(at.standing()!.score / 100)} show={(n) => `₹${count(n)}`} /></div>
        <Choice label="Which page" of={['X-ray', 'Scorecard']} at={review.page()} pick={turn} />
        <button data-first class="tool shut" aria-label="See the desk" title="See the desk (Escape)" onClick={() => at.uncover(true)}><Icon of="close" /></button>
      </header>
      <div class="scroll" ref={scroll}><Show when={review.page() === 'X-ray'} fallback={<Scorecard of={score()} brief={p.phone === true} />}><XrayView name={name()} pick={setName} phone={p.phone === true} /></Show>
        <Show when={p.phone}><button class="plain turn-over" onClick={() => turn(review.page() === 'X-ray' ? 'Scorecard' : 'X-ray')}>{review.page() === 'X-ray' ? 'On to the scorecard' : 'Back to the X-ray'}<Icon of="right" /></button></Show></div>
      <footer><Again main short={p.phone === true} /><Show when={scene && scene.takes > 1 && scene}>{(s) => <button class="plain" onClick={() => at.stage?.open(s().id, s().take)}>{p.phone ? 'Same again' : 'Same day again'}</button>}</Show><Show when={!p.phone}><button class="plain" onClick={() => at.uncover(true)}>See the desk</button></Show><Show when={scene}><button class="plain" onClick={() => at.stage?.leave()}>Back to the market</button></Show></footer>
    </Card>
  );
}

/** The card that stands over the desk before a scene, and after any session. */
export function StageCard(p: { phone?: boolean }): JSX.Element {
  const at = useShell(), step = () => (at.stood() !== 'over' ? 'brief' : at.review!.step());
  return <Show when={at.covered() && step()} keyed>{(s) => (s === 'brief' ? <Show when={at.scene}>{(of) => <Brief of={of()} />}</Show> : s === 'end' ? <Ending /> : s === 'ask' ? <Asking /> : <Debrief phone={p.phone === true} />)}</Show>;
}
