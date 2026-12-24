/** The third proof task: the Trade workspace in the approved look, as a finished page. The chart moves, and nothing trades. */
import '../../look/fonts.css';
import '../../look/tokens.css';
import '../../look/desk.css';
import '../../look/ui.css';
import './page.css';
import { createEffect, createSignal, For, type JSX } from 'solid-js';
import { render } from 'solid-js/web';
import { Choice } from '../../src/ui/pane.tsx';
import { ChartPane } from './chart-pane.tsx';
import { Rail, Ribbon, Squawk, Strip } from './frame.tsx';
import { Blotter, Ladder, Ticket, Watchlist } from './panes.tsx';

const ACCENTS = ['blue', 'cyan', 'violet', 'mint', 'amber', 'coral', 'lime'], root = document.documentElement;

function Page(): JSX.Element {
  const asked = matchMedia('(prefers-color-scheme: dark)').matches && root.dataset['theme'] !== 'light' || root.dataset['theme'] === 'dark';
  const [theme, setTheme] = createSignal<'Day' | 'Night'>(asked ? 'Night' : 'Day'), [density, setDensity] = createSignal<'Comfortable' | 'Compact' | 'Pro'>('Compact'), [accent, setAccent] = createSignal('blue');
  // The chart draws again when `look` changes, which is after the page has its new colours.
  const [look, setLook] = createSignal('');
  const dress = () => { root.dataset['theme'] = theme() === 'Day' ? 'light' : 'dark'; root.dataset['density'] = density().toLowerCase(); root.dataset['accent'] = accent(); setLook(`${theme()} ${accent()}`); };
  dress();
  createEffect(dress);
  return (
    <>
      <div class="trial">
        <span>Look test. Drag the chart and its order lines. Nothing trades.<b> This screen is drawn for a laptop. The phone has its own, later.</b></span>
        <Choice label="Theme" of={['Day', 'Night']} at={theme()} pick={setTheme} /><Choice label="Density" of={['Comfortable', 'Compact', 'Pro']} at={density()} pick={setDensity} />
        <div class="accents" role="radiogroup" aria-label="Accent"><For each={ACCENTS}>{(a) => <button role="radio" data-accent={a} aria-checked={accent() === a} aria-label={a} onClick={() => setAccent(a)} />}</For></div>
      </div>
      <div class="desk">
        <Strip /><Rail />
        <main><Watchlist /><div class="centre"><ChartPane look={look()} /><Blotter /></div><div class="side"><Ticket /><Ladder /></div></main>
        <Squawk /><Ribbon />
      </div>
    </>
  );
}
// The chart draws its words on a canvas, which does not wait for a font to arrive.
void Promise.all(['500 12px "Inter"', '500 12px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'A₹1'))).then(() => render(() => <Page />, document.getElementById('desk')!));
