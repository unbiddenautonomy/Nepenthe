/** The room: a line to ask in, one track, the roll it is written on, and the card the visitor punches. */
import { diff, plays, type Home } from '../ask/change.ts';
import { Reader } from '../ask/read.ts';
import { compose, explain, type Bar } from '../core/composer.ts';
import { sameNotes } from '../core/feel.ts';
import { keyName, noteName, SEVEN } from '../core/harmony.ts';
import { AS_CAST, dress } from '../core/lineup.ts';
import { DEALT, nextNumber, readLink, readNumber, STEPS, trackName, writeLink } from '../core/link.ts';
import { VOICES, type Mix, type SectionName } from '../core/style.ts';
import { placeOf, SECTION, SIDE, trackOf, type Track } from '../core/track.ts';
import { asWritten, isFeel, MIXED, stands, type Version } from '../core/version.ts';
import { Player, type PlayerState } from '../engine/player.ts';
import { house } from '../styles/house.ts';
import { Bench } from './bench.ts';
import { CardSheet } from './card.ts';
import { Controls } from './controls.ts';
import { Desk } from './desk.ts';
import { narrow, still, watchLook } from './look.ts';
import { $, button, make, tab } from './page.ts';
import { Roll } from './roll.ts';

/** The page opens on a finished groove, and not on a lone kick. */
const OPENS_AT = 8, KEPT = 12;

const homes = new Map<number, Home>();
const homeOf = (number: number): Home => { let home = homes.get(number); if (!home) { const { tempo, flavour } = trackOf(number, house); homes.set(number, home = { own: tempo, flavour }); } return home; };
/** The loudness of each voice. The top of a volume is twice as loud as the band mixed it. */
const mixOf = (v: Version): Mix => Object.fromEntries(VOICES.map((w) => [w, (stands(v, w, 0) / MIXED) ** 2]));

let track: Track, side = -1, section = '', eased = 0, handed = false;
/** The place in the track, in sixteenths, while no sound is moving it. */
let held = OPENS_AT * STEPS;
/** The place last worked out, from which the paper goes on when its pace changes. */
let shown = held;
/** While the page is silent the paper moves by the wall clock. */
let since = performance.now();
/** The last bar the sound thread reported, when it began on the sound's own clock, and its tempo. */
let heard: { bar: number; began: number; tempo: number } | null = null;
/** Each version of this track that has been heard, and the bar it is heard from. */
let heardFrom: { from: number; version: Version; track: Track }[] = [];
const bars = new Map<number, Bar>(), past: number[] = [];

// A link brings back its own version, and so does loading the page again. Without either, every visit starts somewhere new.
const linked = readLink(location.hash) ?? readLink(tab.get() ?? '');
const opening = (): Version => { if (!linked) return asWritten(crypto.getRandomValues(new Uint32Array(1))[0]! % DEALT); const { style: _, side: __, ...version } = linked; return version; };
const desk: Desk = new Desk(opening(), homeOf, (to, was, soon) => hear(to, was, soon));
const tempo = (): number => stands(desk.heard, 'tempo', desk.home.own);

/** How long a sixteenth note lasts. */
const seconds = (tempo: number) => 15 / tempo;
const partAt = (bar: number) => heardFrom.findLast((h) => h.from <= bar) ?? heardFrom[0]!;
const barOf = (bar: number): Bar => {
  let known = bars.get(bar);
  if (!known) { if (bars.size > 256) bars.clear(); const { version, track } = partAt(bar); bars.set(bar, known = compose(track, bar, version.card, version.feel)); }
  return known;
};
const roll = new Roll($<HTMLCanvasElement>('roll'), barOf);
const player = new Player({ thread: 'band-thread.js', kit: 'band-kit.js' }, {
  state: (state) => { if (state !== 'playing') heard = null; tell(state); },
  step: (s) => { if (s.number === track.number) heard = { bar: s.bar, began: s.at - (Math.floor(s.step / 2) * 2 + (s.step % 2 ? track.swing / 50 : 0)) * seconds(s.tempo), tempo: s.tempo }; },
  load: (l) => { played += 0.5; eased = l.eased; work(l.load, l.late); },
});
// For the checks in scripts/browsers.ts, to see what a visitor hears.
Object.assign(window, { band: player });

/** The sixteenth being heard now. */
const now = (): number => (shown = place());
function place(): number {
  if (player.state === 'playing' && heard) return (held = Math.max(held, heard.bar * STEPS + (player.heard() - heard.began) / seconds(heard.tempo)));
  return player.state === 'silent' && !still.matches ? held + (performance.now() - since) / 1000 / seconds(tempo()) : held;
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

/** Passes on whatever is different between two versions. The band hears notes from the next bar line, or at once when they are wanted `soon`. */
function hear(to: Version, was: Version, soon: boolean): void {
  if (to.number !== was.number) { turnTo(0, player.state !== 'silent'); return; }
  const d = diff(was, to, desk.home), parts = d.rolls.length + d.sounds.length > 0 || d.hands;
  // On a silent page the paper goes on from where it is, at the new pace.
  if (d.controls.includes('tempo')) { if (player.state === 'silent') { held = shown; since = performance.now(); } player.tempo(to.tempo ?? desk.home.own); }
  if (d.controls.some(isFeel)) player.feel(to.feel);
  if (parts) player.lineup(to.lineup);
  if (d.card) player.punch(to.card);
  if (d.controls.some((c) => c !== 'tempo' && !isFeel(c))) { player.mix(mixOf(to)); roll.quieten(VOICES.filter((v) => !stands(to, v, 0))); }
  // Brightness, space and pump change the sound and not the notes.
  if (!d.card && !parts && sameNotes(to.feel, was.feel)) return;
  if (soon) player.now();
  rewrite(to, soon);
}
/** Writes the paper again from the next bar line, or from the one before it. The paper before that stays as it was. */
function rewrite(version: Version, soon: boolean): void {
  const from = Math.floor(Math.max(now() / STEPS, heard?.bar ?? 0)) + (soon ? 0 : 1);
  heardFrom = [...heardFrom.filter((h) => h.from < from), { from, version, track: dress(track, version.lineup) }];
  for (const bar of [...bars.keys()]) if (bar >= from) bars.delete(bar);
  roll.forget(from - 1);
}
/** Puts the visitor's track on the page at a bar, and starts it when asked. */
function turnTo(bar: number, start: boolean): void {
  const version = desk.heard, { number, card, lineup, feel } = version, other = track?.number !== number;
  track = trackOf(number, house); held = bar * STEPS; since = performance.now(); heard = null; side = -1; section = '';
  bars.clear(); heardFrom = [{ from: 0, version, track: dress(track, lineup) }]; if (other) roll.show(track); else roll.forget(-Infinity);
  player.mix(mixOf(version)); roll.quieten(VOICES.filter((v) => !stands(version, v, 0)));
  $('name').textContent = trackName('h', number);
  $('what').textContent = `${track.flavour.name}, ${keyName(track.key)}`;
  $('why').textContent = 'Tap a note on the paper to see why the band chose it.';
  sheet.name(Array.from({ length: SEVEN }, (_, i) => noteName(track.key, i)));
  if (!start) return;
  listen(number);
  $('live').textContent = `${trackName('h', number)}, ${$('what').textContent}, ${tempo()} beats a minute`;
  void player.play({ number, bar, step: 0, card, tempo: version.tempo, feel, lineup });
}
/** The tracks played on this visit, the last one first. */
function listen(number: number): void {
  if (past.includes(number)) return;
  past.unshift(number); past.splice(KEPT);
  $('past').replaceChildren(...past.map((n) => button(trackName('h', n), () => goToTrack(n))));
}
/** Another track keeps the feel, the volumes and the visitor's notes. Its tempo and its players are its own. */
function goToTrack(number: number): void {
  desk.past.pins.clear();
  if (number === desk.version.number) { turnTo(0, true); return; }
  desk.change({ ...desk.version, number, tempo: null, lineup: AS_CAST }, '', trackName('h', number));
  if (player.state === 'silent') turnTo(0, true);
}

const controls = new Controls(desk, (paused) => begin(paused));
const sheet = new CardSheet({
  changed: (card) => desk.change({ ...desk.version, card }, 'card', 'Your notes'),
  tapped: (lane, length) => { void player.tap(track.number, lane, length, desk.version.lineup); },
  say: (text) => { $('say').textContent = text; },
});
/** From silence the sound joins the paper at the next sixteenth. `paused` starts it from a pause as well. */
function begin(paused = false): void {
  if (player.state === 'paused' && paused) { void player.go(); return; }
  if (player.state === 'playing' || player.state === 'paused' || player.state === 'unable') return;
  const at = Math.ceil(now()), { number, card, tempo, feel, lineup } = desk.heard;
  held = at; since = performance.now(); listen(number);
  void player.play({ number, bar: Math.floor(at / STEPS), step: at % STEPS, card, tempo, feel, lineup });
}
$('play').onclick = () => {
  if (player.state === 'playing' || player.state === 'starting') { held = now(); player.pause(); }
  else begin(true);
};
$('next').onclick = () => goToTrack(nextNumber(track.number));
/** The next place in the track with this part, which every side has. */
function goTo(part: SectionName): void {
  const here = Math.floor(now() / STEPS / SECTION);
  for (let i = here + 1; i <= here + (2 * SIDE) / SECTION; i++) if (placeOf(track, i * SECTION).name === part) { turnTo(i * SECTION, true); return; }
}
new Bench(desk, controls, { go: (part) => goTo(part === 'break' ? 'Break' : 'Drop'), next: () => $('next').click(), begin }, async () => {
  const answer = await fetch('band-model.json');
  if (!answer.ok) throw new Error(`The model did not arrive (${answer.status}).`);
  return new Reader(Uint8Array.from(atob(await answer.json() as string), (c) => c.charCodeAt(0)).buffer);
});

const code = (): string => writeLink({ style: 'h', side: 1, ...desk.version });
// The address always holds the visitor's version, so that a copied link or a reload brings it back.
desk.watch(() => {
  history.replaceState(null, '', `#${code()}`); tab.set(code());
  if (sheet.card !== desk.version.card) sheet.lay(desk.version.card);
  const hands = plays(desk.version, desk.home, 'hands');
  if (hands !== handed) { handed = hands; roll.hands = hands; }
});
$('share').onclick = async () => {
  // In a frame the address is not one that can be opened, and the code alone can be typed in the box beside it.
  const text = window.top === window ? location.href : code(), b = $('share');
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { $<HTMLInputElement>('number').value = text; $<HTMLInputElement>('number').select(); b.textContent = 'Copy it from the box'; }
  setTimeout(() => { b.textContent = 'Copy my version'; }, 2500);
};
$<HTMLFormElement>('find').onsubmit = (e) => {
  e.preventDefault();
  const text = $<HTMLInputElement>('number').value.trim(), whole = readLink(text.replace(/^.*#/, '')), number = readNumber(text);
  $('say').textContent = whole || number !== null ? '' : 'Track numbers have four letters or digits, such as H-9F96. The letter U is never used.';
  if (!whole && number === null) { $('say').scrollIntoView({ block: 'nearest' }); return; }
  if (!whole) goToTrack(number!);
  else { const { style: _, side: __, ...version } = whole; desk.past.pins.clear(); desk.change(version, '', `${trackName('h', version.number)}, from a link`); turnTo(0, true); }
  $('name').scrollIntoView({ block: 'nearest' });
};
$('roll').onclick = (e) => {
  const { hole, lane, step } = roll.find(e.offsetX, e.offsetY);
  roll.picked = hole;
  if (hole) { const text = explain(partAt(hole.bar.bar).track, hole.bar, hole.note), split = text.indexOf('. ') + 1; $('why').replaceChildren(make('b', '', text.slice(0, split)), text.slice(split)); }
  // With a mouse, paper still to come can be punched as well.
  else if (lane !== null && step > now() && (e as PointerEvent).pointerType === 'mouse') sheet.toggle(step % ((sheet.card?.bars ?? 2) * STEPS), lane);
};
/** Each player's controls, beside its part of the paper. A phone has no room there, so they stand in a panel of their own. */
function heads(): void {
  const names = $('names');
  names.style.gridTemplateRows = narrow.matches ? '' : roll.template; names.style.gridTemplateColumns = narrow.matches ? roll.template : '';
  names.replaceChildren(make('span'), ...roll.players.map((p) => (narrow.matches ? make('div', '', p === 'hands' ? 'Hands' : p.charAt(0).toUpperCase() + p.slice(1)) : make('div', '', ...controls.of(p)))));
  $('mix').replaceChildren(...(narrow.matches ? roll.players.map((p) => make('div', '', ...controls.of(p))) : []));
}

let template = '';
function draw(): void {
  const at = now(), bar = Math.floor(at / STEPS), place = placeOf(track, bar), sounding = player.state === 'playing' || player.state === 'silent';
  roll.draw(at, sounding);
  if (roll.template !== template) { template = roll.template; heads(); }
  sheet.follow(sounding ? at : null);
  if (place.side !== side) { side = place.side; $('parts').replaceChildren(...Array.from({ length: SIDE / SECTION }, (_, i) => button(placeOf(track, side * SIDE + i * SECTION).name, () => turnTo(side * SIDE + i * SECTION, true)))); section = ''; }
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

sheet.lay(desk.version.card);
turnTo(OPENS_AT, false);
desk.show();
if (Player.able()) player.prepare(); else tell('unable');
const tick = () => { if (seen) draw(); else now(); requestAnimationFrame(tick); };
draw(); tick();
