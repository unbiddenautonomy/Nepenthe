/** The page: free play on the day's market, and the scenes, each on a market of its own. Free play waits where it was left. */
import { createSignal, Show, type JSX } from 'solid-js';
import type { Desk as Market } from './contract/connect.ts';
import type { Time } from './contract/feed.ts';
import { read } from './desk/saved.ts';
import { sceneShelf, type Shelf } from './desk/scene-desk.ts';
import type { Space } from './desk/spaces.ts';
import { openSimulated, type Opened } from './open.ts';
import { Desk } from './shell/desk.tsx';
import type { Stage } from './shell/state.ts';

export function App(p: { market: Market; shelf: Shelf; from: Time; link?: Space }): JSX.Element {
  const [on, setOn] = createSignal<Opened>(), [setting, setSetting] = createSignal<string>(), titleOf = (id: string) => p.market.play?.scenes.find((s) => s.id === id)?.title ?? 'The scene';
  let { link } = p, last = 0;
  const stage: Stage = {
    open(id, take) {
      const now = ++last, brief = p.market.play?.scenes.find((s) => s.id === id);
      if (!brief) return;
      setSetting(id);
      p.market.controls?.speed(0);
      // Each go is dealt the next of its days, so nobody has to remember which they have seen.
      const played = read(p.shelf.read(), '').won[id]?.times ?? 0;
      void openSimulated({ scene: id, take: take ?? played % brief.takes }).then((market) => {
        if (now !== last) { market.close(); return; }
        const before = on();
        setSetting(undefined);
        setOn(market);
        before?.close();
      }, () => { if (now === last) { setSetting(undefined); if (!on()) p.market.controls?.direct(); } });
    },
    leave() { last++; setSetting(undefined); const was = on(); setOn(undefined); was?.close(); },
  };
  /** A layout that came with a link is laid once, on the first desk. */
  const first = (): { link?: Space } => { const l = link; link = undefined; return l ? { link: l } : {}; };
  return (
    <>
      <Show when={on()} keyed fallback={<Desk market={p.market} shelf={p.shelf} from={p.from} stage={stage} {...first()} />}>{(m) => <Desk market={m} shelf={sceneShelf(p.shelf, m.play!.scene!)} from={m.play!.scene!.from} stage={stage} />}</Show>
      <Show when={setting()}>{(id) => <div class="veil setting" role="status"><p>Setting the scene<b>{titleOf(id())}</b></p></div>}</Show>
    </>
  );
}
