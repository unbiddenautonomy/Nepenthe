/** Opens today's simulated market in a thread of its own, plays the morning so far, and puts the desk in front of it. */
import '../look/fonts.css';
import '../look/tokens.css';
import '../look/desk.css';
import '../look/ui.css';
import '../look/shell.css';
import '../look/time.css';
import '../look/panes.css';
import '../look/chart.css';
import '../look/market.css';
import '../look/board.css';
import '../look/screen.css';
import '../look/play.css';
import '../look/after.css';
import '../look/pocket.css';
import '../look/first.css';
import { render } from 'solid-js/web';
import { keptBy } from './desk/passbook.ts';
import { fromLink } from './desk/saved.ts';
import { playMorning } from './morning.ts';
import { openSimulated } from './open.ts';
import { App } from './app.tsx';
import type { Shelf } from './desk/scene-desk.ts';

/** A page inside another may be refused its storage, and then the desk forgets between visits and says nothing of it. */
function shelfAt(place: string): Shelf {
  let latest: string | null = null;
  return { read: () => { if (latest === null) { try { latest = localStorage.getItem(place); } catch { /* It begins as it was made. */ } } return latest; }, write: (text) => { latest = text; try { localStorage.setItem(place, text); } catch { /* Kept for this visit only. */ } } };
}
const shelf = shelfAt('dtx'), account = shelfAt('dtx-account');
const holder = document.getElementById('desk')!, link = /^#desk=([\w-]+)$/.exec(location.hash)?.[1], space = link && fromLink(link);
if (link) history.replaceState(null, '', location.pathname + location.search);
// The chart draws its words on a canvas, which does not wait for a font to arrive.
const fonts = Promise.all(['500 12px "Inter"', '500 12px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'A₹1')));
void Promise.all([openSimulated({ wire: 'normal', passbook: keptBy(account) }), fonts]).then(([market]) => {
  holder.replaceChildren();
  const from = playMorning(market);
  render(() => <App market={market} shelf={shelf} account={account} from={from} {...(space ? { link: space } : {})} />, holder);
}).catch((why: unknown) => { holder.replaceChildren(Object.assign(document.createElement('p'), { className: 'broken', textContent: `The market did not start. ${why instanceof Error ? why.message : 'Reload the page to try again.'}` })); });
