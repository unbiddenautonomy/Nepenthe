/** Opens today's simulated market in a thread of its own, plays the morning so far, and puts the desk in front of it. */
import '../look/fonts.css';
import '../look/tokens.css';
import '../look/desk.css';
import '../look/ui.css';
import '../look/shell.css';
import '../look/time.css';
import '../look/panes.css';
import '../look/chart.css';
import '../look/play.css';
import '../look/pocket.css';
import { render } from 'solid-js/web';
import { fromLink } from './desk/saved.ts';
import { openSimulated } from './open.ts';
import { App } from './app.tsx';
import type { Shelf } from './desk/scene-desk.ts';

const PLACE = 'dtx';
/** A page inside another may be refused its storage, and then the desk forgets between visits and says nothing of it. */
let latest: string | null = null;
const shelf: Shelf = { read: () => { if (latest === null) { try { latest = localStorage.getItem(PLACE); } catch { /* It begins as it was made. */ } } return latest; }, write: (text) => { latest = text; try { localStorage.setItem(PLACE, text); } catch { /* Kept for this visit only. */ } } };
/** The desk opens with the first three quarters of an hour of trading behind it, so that there is something to read. */
const MORNING = 3600;
/** Seconds of it played at a time, and the milliseconds each stretch may take before the next is made longer. */
const STRIDE = 60, LONGEST = 600, BEAT = 50;

const holder = document.getElementById('desk')!, link = /^#desk=([\w-]+)$/.exec(location.hash)?.[1], space = link && fromLink(link);
if (link) history.replaceState(null, '', location.pathname + location.search);
// The chart draws its words on a canvas, which does not wait for a font to arrive.
const fonts = Promise.all(['500 12px "Inter"', '500 12px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'A₹1')));
void Promise.all([openSimulated({ seed: 'open', wire: 'normal' }), fonts]).then(([market]) => {
  holder.replaceChildren();
  render(() => <App market={market} shelf={shelf} from={market.feed.clock().time + MORNING} {...(space ? { link: space } : {})} />, holder);
  // Each stretch is asked for once the last is on the screen, so that a click in the meantime is not kept waiting behind all of them.
  const { controls, feed } = market;
  if (!controls) return;
  let due = feed.clock().time, asked = performance.now();
  const end = due + MORNING, stop = feed.onClock((c) => {
    if (c.time >= end) stop();
    else if (c.time >= due) { const now = performance.now(), stride = Math.min(LONGEST, STRIDE * Math.ceil((now - asked) / BEAT)); asked = now; due = Math.min(end, c.time + stride); controls.step(due - c.time); }
  });
  controls.step(1);
}).catch((why: unknown) => { holder.replaceChildren(Object.assign(document.createElement('p'), { className: 'broken', textContent: `The market did not start. ${why instanceof Error ? why.message : 'Reload the page to try again.'}` })); });
