/** The page: free play on the day's market, and the scenes, each on a market of its own. Free play waits where it was left, until the visitor starts another day of it. */
import { createEffect, createSignal, onCleanup, Show, type JSX } from 'solid-js';
import type { Time } from './contract/feed.ts';
import { keeping } from './desk/passbook.ts';
import { read } from './desk/saved.ts';
import { sceneShelf, type Shelf } from './desk/scene-desk.ts';
import type { Space } from './desk/spaces.ts';
import { playMorning } from './morning.ts';
import { openSimulated, type FreePlay, type Opened } from './open.ts';
import { Desk } from './shell/desk.tsx';
import type { Stage } from './shell/state.ts';

export function App(p: { market: Opened; shelf: Shelf; /** Where the visitor's account is kept. */ account: Shelf; from: Time; link?: Space }): JSX.Element {
  const [free, setFree] = createSignal<{ market: Opened; from: Time }>({ market: p.market, from: p.from }), [on, setOn] = createSignal<Opened>(), [setting, setSetting] = createSignal<string>(), scenes = p.market.play?.scenes ?? [];
  let { link } = p, last = 0;
  createEffect(() => { onCleanup(keeping(free().market, p.account)); });
  /** Opens another session of free play in place of this one. */
  function turnTo(word: string, to: () => Promise<Omit<FreePlay, 'wire'>>): void {
    const now = ++last;
    setSetting(word);
    void to().then((more) => openSimulated({ wire: 'normal', ...more })).then((market) => {
      if (now !== last) { market.close(); return; }
      const before = free();
      setSetting(undefined);
      setFree({ market, from: playMorning(market) });
      before.market.close();
    }, () => { if (now === last) setSetting(undefined); });
  }
  const stage: Stage = {
    open(id, take) {
      const now = ++last, brief = scenes.find((s) => s.id === id);
      if (!brief) return;
      setSetting(brief.title);
      free().market.controls?.speed(0);
      // Each go is dealt the next of its days, so nobody has to remember which they have seen.
      const played = read(p.shelf.read(), '').won[id]?.times ?? 0;
      void openSimulated({ scene: id, take: take ?? played % brief.takes }).then((market) => {
        if (now !== last) { market.close(); return; }
        const before = on();
        setSetting(undefined);
        setOn(market);
        before?.close();
      }, () => { if (now === last) { setSetting(undefined); if (!on()) free().market.controls?.direct(); } });
    },
    onward() { turnTo('The next session', async () => { const passbook = await free().market.broker.passbook!(); p.account.write(JSON.stringify(passbook)); return { passbook }; }); },
    afresh() { const { date } = free().market.feed.clock(); p.account.write(''); turnTo('A new account', () => Promise.resolve({ date })); },
    setting: () => setting() !== undefined,
    leave() { last++; setSetting(undefined); const was = on(); setOn(undefined); was?.close(); },
  };
  /** A layout that came with a link is laid once, on the first desk. */
  const first = (): { link?: Space } => { const l = link; link = undefined; return l ? { link: l } : {}; };
  return (
    <>
      <Show when={on()} keyed fallback={<Show when={free()} keyed>{(f) => <Desk market={f.market} shelf={p.shelf} from={f.from} stage={stage} door {...first()} />}</Show>}>{(m) => <Desk market={m} shelf={sceneShelf(p.shelf, m.play!.scene!)} from={m.play!.scene!.from} stage={stage} />}</Show>
      <Show when={setting()}>{(title) => <div class="veil setting" role="status"><p>Setting the market<b>{title()}</b></p></div>}</Show>
    </>
  );
}
