/** The room: one track, the roll it is written on, and the card the visitor punches. */
import { compose, explain, type Bar } from '../core/composer.ts';
import type { Feel } from '../core/feel.ts';
import { keyName, noteName, SEVEN } from '../core/harmony.ts';
import { DEALT, nextNumber, readLink, readNumber, STEPS, trackName, writeLink, type Card } from '../core/link.ts';
import { VOICES, type SectionName } from '../core/style.ts';
import { placeOf, SECTION, SIDE, trackOf, type Track } from '../core/track.ts';
import { Player, type PlayerState } from '../engine/player.ts';
import { house } from '../styles/house.ts';
import { Reader } from '../ask/read.ts';
import { Asking } from './ask.ts';
import { CardSheet } from './card.ts';
import { narrow, still, watchLook } from './look.ts';
import { Mixer, NAMES } from './mixer.ts';
import { Roll } from './roll.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (text: string, press: () => void): HTMLButtonElement => { const b = document.createElement('button'); b.textContent = text; b.onclick = press; return b; };
/** The page opens on a finished groove, and not on a lone kick. */
const OPENS_AT = 8, KEPT = 12;

let track: Track, side = -1, section = '', eased = 0;
/** The place in the track, in sixteenths, while no sound is moving it. */
let held = OPENS_AT * STEPS;
/** The place last worked out, from which the paper goes on when its pace changes. */
let shown = held;
/** While the page is silent the paper moves by the wall clock. */
let since = performance.now();
/** The last bar the sound thread reported, when it began on the sound's own clock, and its tempo. */
let heard: { bar: number; began: number; tempo: number } | null = null;
/** Each card the visitor has had on this track, with the feel they asked for, and the bar they are heard from. */
let wishes: { from: number; card: Card | null; feel: Feel }[] = [];
const bars = new Map<number, Bar>(), past: number[] = [];

/** How long a sixteenth note lasts. */
const seconds = (tempo: number) => 15 / tempo;
const barOf = (bar: number): Bar => {
  let known = bars.get(bar);
  if (!known) { if (bars.size > 256) bars.clear(); const wish = wishes.findLast((w) => w.from <= bar); bars.set(bar, known = compose(track, bar, wish?.card ?? null, wish?.feel)); }
  return known;
};
const roll = new Roll($<HTMLCanvasElement>('roll'), barOf);
const player = new Player({ thread: 'band-thread.js', kit: 'band-kit.js' }, {
  state: (state) => { if (state !== 'playing') heard = null; tell(state); },
  step: (s) => { if (s.number === track.number) heard = { bar: s.bar, began: s.at - (Math.floor(s.step / 2) * 2 + (s.step % 2 ? track.swing / 50 : 0)) * seconds(s.tempo), tempo: s.tempo }; },
  load: (l) => { played += 0.5; eased = l.eased; work(l.load, l.late); },
});
const mixer = new Mixer({
  // On a silent page the paper goes on from where it is, at the new pace.
  tempo: (tempo) => { held = shown; since = performance.now(); player.tempo(tempo); },
  feel: (feel) => { player.feel(feel); rewrite(); },
  mix: (mix) => { player.mix(mix); roll.quieten(VOICES.filter((v) => mixer.off(v))); },
});
// For the checks in scripts/browsers.ts, to see what a visitor hears.
Object.assign(window, { band: player });

/** The sixteenth being heard now. */
const now = (): number => (shown = place());
function place(): number {
  if (player.state === 'playing' && heard) return (held = Math.max(held, heard.bar * STEPS + (player.heard() - heard.began) / seconds(heard.tempo)));
  return player.state === 'silent' && !still.matches ? held + (performance.now() - since) / 1000 / seconds(mixer.tempo) : held;
}
function tell(state: PlayerState): void {
  $('play').textContent = state === 'playing' || state === 'starting' ? 'Pause' : 'Play';
  $('say').textContent = state === 'unable' ? 'This browser cannot make the sound, so the roll runs silently. A current version of Chrome, Safari or Firefox can.' : state === 'held' ? 'Something else has taken the sound. Press Play to go on.' : '';
}
let played = 0;
function work(load: number, late: number): void {
  const minutes = Math.floor(played / 60), time = minutes < 1 ? 'under a minute' : minutes === 1 ? 'a minute' : `${minutes} minutes`;
  $('work').textContent = `Played for ${time}. ${late ? `The sound has skipped ${late === 1 ? 'once' : `${late} times`}.` : 'The sound has not skipped.'} The band uses ${load < 0.01 ? 'under 1' : Math.round(load * 100)}% of one processor core.${eased ? ' This device was struggling, so the band plays with fewer voices.' : ''}`;
}

/** Puts a track on the page at a bar, and starts it when asked. */
function turnTo(number: number, start: boolean, bar: number): void {
  const card = sheet.card, tempo = track?.number === number ? mixer.tempo : null;
  track = trackOf(number, house); if (tempo === null) mixer.track(track.tempo); held = bar * STEPS; since = performance.now(); heard = null; side = -1; section = '';
  bars.clear(); wishes = [{ from: 0, card, feel: mixer.feel }]; roll.show(track);
  $('name').textContent = trackName('h', number);
  $('what').textContent = `${track.flavour.name}, ${keyName(track.key)}`;
  $('why').textContent = 'Tap a note on the paper to see why the band chose it. Tap a player’s name to turn it off.';
  sheet.name(Array.from({ length: SEVEN }, (_, i) => noteName(track.key, i)));
  link();
  if (!start) return;
  if (!past.includes(number)) { past.unshift(number); past.splice(KEPT); $('past').replaceChildren(...past.map((n) => button(trackName('h', n), () => turnTo(n, true, 0)))); }
  $('live').textContent = `${trackName('h', number)}, ${$('what').textContent}, ${mixer.tempo} beats a minute`;
  void player.play({ number, bar, step: 0, card, tempo, feel: mixer.feel });
}
/** Writes the paper again from the next bar line, which is where the band hears a change. The paper before it stays as it was. */
function rewrite(): void {
  const from = Math.floor(Math.max(now() / STEPS, heard?.bar ?? 0)) + 1, card = sheet.card, { feel } = mixer, before = wishes.at(-1);
  // Brightness and space change the sound and not the notes.
  if (before && before.card === card && before.feel.drums === feel.drums && before.feel.mood === feel.mood) return;
  wishes = [...wishes.filter((w) => w.from < from), { from, card, feel }];
  for (const bar of [...bars.keys()]) if (bar >= from) bars.delete(bar);
  roll.forget(from - 1);
}
/** The address always holds the track and the card, so that a copied link brings back both. */
const link = () => history.replaceState(null, '', `#${writeLink({ style: 'h', number: track.number, side: 1, card: sheet.card })}`);

const sheet = new CardSheet({
  changed: (card) => { player.punch(card); rewrite(); link(); },
  tapped: (lane, length) => { void player.tap(track.number, lane, length); },
  say: (text) => { $('say').textContent = text; },
});

$('play').onclick = () => {
  if (player.state === 'playing' || player.state === 'starting') { held = now(); player.pause(); }
  else if (player.state === 'paused') void player.go();
  else {
    // From silence the sound joins the paper at the next sixteenth.
    const at = Math.ceil(now()), number = track.number;
    held = at; since = performance.now();
    if (!past.includes(number)) { past.unshift(number); $('past').append(button(trackName('h', number), () => turnTo(number, true, 0))); }
    void player.play({ number, bar: Math.floor(at / STEPS), step: at % STEPS, card: sheet.card, tempo: mixer.tempo, feel: mixer.feel });
  }
};
$('next').onclick = () => turnTo(nextNumber(track.number), true, 0);
/** The next place in the track with this part, which every side has. */
function goTo(part: SectionName): void {
  const here = Math.floor(now() / STEPS / SECTION);
  for (let i = here + 1; i <= here + (2 * SIDE) / SECTION; i++) if (placeOf(track, i * SECTION).name === part) { turnTo(track.number, true, i * SECTION); return; }
}
new Asking(mixer, { go: (part) => goTo(part === 'break' ? 'Break' : 'Drop'), next: () => $('next').click(), plays: (v) => (v === 'yours' ? !!sheet.card : roll.players.includes(v)) }, async () => {
  const answer = await fetch('band-model.json');
  if (!answer.ok) throw new Error(`The model did not arrive (${answer.status}).`);
  return new Reader(Uint8Array.from(atob(await answer.json() as string), (c) => c.charCodeAt(0)).buffer);
});
$<HTMLFormElement>('ask').onsubmit = (e) => {
  e.preventDefault();
  const number = readNumber($<HTMLInputElement>('number').value);
  $('say').textContent = number === null ? 'Track numbers have four letters or digits, such as H-9F96. The letter U is never used.' : '';
  if (number !== null) turnTo(number, true, 0);
};
$('roll').onclick = (e) => {
  const { hole, lane, step } = roll.find(e.offsetX, e.offsetY);
  roll.picked = hole;
  if (hole) { const text = explain(track, hole.bar, hole.note), split = text.indexOf('. ') + 1, who = document.createElement('b'); who.textContent = text.slice(0, split); $('why').replaceChildren(who, text.slice(split)); }
  // With a mouse, paper still to come can be punched as well.
  else if (lane !== null && step > now() && (e as PointerEvent).pointerType === 'mouse') sheet.toggle(step % ((sheet.card?.bars ?? 2) * STEPS), lane);
};
/** Each player's name and volume, beside its part of the paper. A phone has no room there, so they stand in a panel of their own. */
function heads(): void {
  const names = $('names'), spare = document.createElement('span');
  names.style.gridTemplateRows = narrow.matches ? '' : roll.template; names.style.gridTemplateColumns = narrow.matches ? roll.template : '';
  names.replaceChildren(spare, ...roll.players.map((p) => { const part = document.createElement('div'); if (narrow.matches) part.textContent = NAMES[p]; else part.append(...mixer.controls(p)); return part; }));
  $('mix').replaceChildren(...(narrow.matches ? roll.players.flatMap((p) => mixer.controls(p)) : []));
}

let template = '';
function draw(): void {
  const at = now(), bar = Math.floor(at / STEPS), place = placeOf(track, bar), sounding = player.state === 'playing' || player.state === 'silent';
  roll.draw(at, sounding);
  if (roll.template !== template) { template = roll.template; heads(); }
  sheet.follow(sounding ? at : null);
  if (place.side !== side) { side = place.side; $('parts').replaceChildren(...Array.from({ length: SIDE / SECTION }, (_, i) => button(placeOf(track, side * SIDE + i * SECTION).name, () => turnTo(track.number, true, side * SIDE + i * SECTION)))); section = ''; }
  const spot = Math.floor((bar % SIDE) / SECTION), id = `${place.name} ${spot}`;
  if (id === section) return;
  if (section && player.state === 'playing') $('live').textContent = place.name;
  section = id;
  [...$('parts').children].forEach((b, i) => b.setAttribute('aria-current', String(i === spot)));
}
watchLook(() => { roll.lookAgain(); template = ''; });
/** On a phone this much of the roll's lower end stays in sight while the card is punched. */
const IN_SIGHT = 300, reading = document.querySelector<HTMLElement>('.reading')!;
new ResizeObserver(() => reading.style.setProperty('--stuck', `${Math.min(0, IN_SIGHT - reading.offsetHeight)}px`)).observe(reading);
let seen = true;
new IntersectionObserver(([e]) => { seen = e!.isIntersecting; }).observe($('roll'));

// A link brings back its own track. Without one, every visit starts somewhere new.
const linked = readLink(location.hash);
sheet.load(linked?.card ?? null);
turnTo(linked?.number ?? crypto.getRandomValues(new Uint32Array(1))[0]! % DEALT, false, OPENS_AT);
if (Player.able()) player.prepare(); else tell('unable');
const tick = () => { if (seen) draw(); else now(); requestAnimationFrame(tick); };
draw(); tick();
