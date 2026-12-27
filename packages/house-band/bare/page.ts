/** A plain page that plays the band live. It is for hearing tracks and for measuring devices, until the room is built. */
import { compose } from '../core/composer.ts';
import { keyName } from '../core/harmony.ts';
import { DEALT, nextNumber, readLink, readNumber, STEPS, trackName, writeLink } from '../core/link.ts';
import { PLAYERS } from '../core/style.ts';
import { placeOf, SECTION, SIDE, trackOf, type Track } from '../core/track.ts';
import { Player, type PlayerState } from '../engine/player.ts';
import { house } from '../styles/house.ts';
import { clockOf } from '../synth/clock.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (text: string, press: () => void) => { const b = document.createElement('button'); b.textContent = text; b.onclick = press; return b; };

type Mark = [player: number, start: number, length: number, key: number];
let track: Track, side = 0, marks: Mark[] = [], last = { bar: 0, step: 0, at: 0 }, shown = -1;
const past: number[] = [];

const player = new Player({ thread: 'band-thread.js', kit: 'band-kit.js' }, {
  state: show,
  step: (s) => { if (s.number === track.number) last = s; },
  load: ({ load, late, eased }) => {
    const share = load < 0.01 ? 'under 1' : String(Math.round(load * 100));
    $('work').textContent = `The band is using ${share}% of one processor core. ${late ? `The sound has skipped ${late === 1 ? 'once' : `${late} times`}.` : 'The sound has not skipped.'}${eased ? ' This device was struggling, so the band is playing with fewer voices.' : ''}`;
  },
});
// Used by the checks in tests/browser, to see what a visitor hears.
Object.assign(window, { band: player });

function show(state: PlayerState): void {
  $('play').textContent = state === 'playing' || state === 'starting' ? 'Pause' : 'Play';
  $('say').textContent = state === 'unable' ? 'This browser cannot make the sound. A current version of Chrome, Safari or Firefox can.' : state === 'held' ? 'Something else has taken the sound. Press Play to go on.' : '';
}
/** Puts a track on the page, and starts it when asked. */
function turnTo(number: number, start: boolean, bar = 0): void {
  track = trackOf(number, house); last = { bar, step: 0, at: Infinity };
  $('name').textContent = trackName('h', number);
  $('what').textContent = `${track.flavour.name}, ${keyName(track.key)}, ${track.tempo} BPM`;
  lay(Math.floor(bar / SIDE));
  history.replaceState(null, '', `#${writeLink({ style: 'h', number, side: 1, card: null })}`);
  if (!start) return;
  if (!past.includes(number)) { past.unshift(number); past.splice(12); $('past').replaceChildren(...past.map((n) => button(trackName('h', n), () => turnTo(n, true)))); }
  void player.play(number, bar);
}
/** Works out one side of 64 bars, about two minutes, for the picture. */
function lay(which: number): void {
  side = which; base = null; shown = -1;
  marks = Array.from({ length: SIDE }, (_, b) => compose(track, side * SIDE + b).notes.filter((n) => n.sound !== 'shaker').map((n): Mark => [PLAYERS.indexOf(n.player), b * STEPS + n.step, n.length, n.key])).flat();
  $('parts').replaceChildren(...Array.from({ length: SIDE / SECTION }, (_, i) => button(placeOf(track, side * SIDE + i * SECTION).name, () => turnTo(track.number, true, side * SIDE + i * SECTION))));
}

$('play').onclick = () => {
  if (player.state === 'playing' || player.state === 'starting') player.pause();
  else if (player.state === 'paused') void player.go();
  else turnTo(track.number, true, last.bar);
};
$('next').onclick = () => turnTo(nextNumber(track.number), true);
$<HTMLFormElement>('ask').onsubmit = (e) => {
  e.preventDefault();
  const number = readNumber($<HTMLInputElement>('number').value);
  if (number === null) $('say').textContent = 'Track numbers have four letters or digits, such as H-9F96. The letter U is never used.';
  else { $('say').textContent = ''; turnTo(number, true); }
};

const map = $<HTMLCanvasElement>('map'), pen = map.getContext('2d')!, probe = document.body.appendChild(document.createElement('span'));
probe.hidden = true;
const ROWS = ([['tune', 58], ['chords', 46], ['bass', 32], ['hands', 14], ['hats', 14], ['clap', 14], ['kick', 14]] as const).map(([name, tall]) => ({ name, tall, pitched: tall > 20, boxes: [] as [number, number, number, number][] }));
let base: HTMLCanvasElement | null = null, ink: Record<string, string> = {};
const colours = () => { for (const n of ['soft', 'note', 'acc', 'card', 'line']) { probe.style.color = `var(--${n})`; ink[n] = getComputedStyle(probe).color; } base = null; };
const edge = () => (map.clientWidth < 558 ? 0 : 62);
function paint(w: number, h: number, d: number): HTMLCanvasElement {
  const sheet = Object.assign(document.createElement('canvas'), { width: map.width, height: map.height }), g = sheet.getContext('2d')!, left = edge(), wide = w - left, long = SIDE * STEPS;
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = ink['card']!; g.beginPath(); g.roundRect(left, 0, wide, h, 8); g.fill();
  g.fillStyle = ink['line']!; for (let i = 1; i < 8; i++) g.fillRect(left + (wide * i) / 8, 0, 1, h);
  g.font = '14px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
  let y = 7;
  for (const row of ROWS) {
    const mine = marks.filter((n) => n[0] === PLAYERS.indexOf(row.name)), keys = mine.map((n) => n[3]), low = Math.min(...keys), high = Math.max(...keys), tall = row.pitched ? 3 : 7;
    if (left && mine.length) { g.fillStyle = ink['soft']!; g.fillText(row.name[0]!.toUpperCase() + row.name.slice(1), 0, y + row.tall / 2); }
    row.boxes = mine.map(([, start, length, key]) => [start, length, y + (row.tall - tall) * (1 - (row.pitched && high > low ? (key - low) / (high - low) : 0.5)), tall]);
    g.fillStyle = ink['note']!;
    for (const [start, length, top, t] of row.boxes) g.fillRect(left + (wide * start) / long, top, row.pitched ? Math.max(0.7, (wide * length) / long - 0.4) : Math.max(0.5, (wide / long) * 0.55), t);
    y += row.tall + 4;
  }
  return sheet;
}
function draw(): void {
  const w = map.clientWidth, h = map.clientHeight, d = devicePixelRatio || 1;
  if (!w) return;
  if (map.width !== Math.round(w * d) || map.height !== Math.round(h * d)) { map.width = Math.round(w * d); map.height = Math.round(h * d); base = null; }
  if (!ink['card']) colours();
  // Counted from the last sixteenth the sound thread reported. That one may still be on its way to the speakers.
  const step = clockOf(track.tempo, 50, 1000).step(1) / 1000, since = player.state === 'playing' && last.at !== Infinity ? (player.heard() - last.at) / step : 0;
  const now = Math.max(0, last.bar * STEPS + last.step + Math.max(-8, Math.min(1, since))), bar = Math.floor(now / STEPS), at = now - side * SIDE * STEPS;
  if (Math.floor(bar / SIDE) !== side) { lay(Math.floor(bar / SIDE)); return; }
  base ??= paint(w, h, d);
  pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, map.width, map.height); pen.drawImage(base, 0, 0); pen.setTransform(d, 0, 0, d, 0, 0);
  const left = edge(), wide = w - left, long = SIDE * STEPS;
  pen.fillStyle = ink['acc']!;
  if (player.state !== 'silent') for (const { boxes, pitched } of ROWS) for (const [start, length, top, t] of boxes) if (start <= at && start + Math.max(length, 2) > at) pen.fillRect(left + (wide * start) / long - (pitched ? 0 : 1), top, Math.max(3, (wide * length) / long), t);
  pen.fillRect(Math.min(w - 2, left + (wide * at) / long), 0, 2, h);
  if (bar === shown) return;
  shown = bar;
  const text = `Bar ${bar + 1}. ${placeOf(track, bar).name}, ${compose(track, bar).chord.name}`;
  $('where').textContent = text;
  map.setAttribute('aria-valuenow', String((bar % SIDE) + 1)); map.setAttribute('aria-valuetext', text);
  [...$('parts').children].forEach((b, i) => b.setAttribute('aria-current', String(i === Math.floor((bar % SIDE) / SECTION))));
}
const jump = (bar: number) => turnTo(track.number, true, side * SIDE + Math.max(0, Math.min(SIDE - 1, bar)));
map.onclick = (e) => jump(Math.floor(((e.offsetX - edge()) / (map.clientWidth - edge())) * SIDE));
map.onkeydown = (e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); jump((last.bar % SIDE) + by); } };
const again = () => { colours(); draw(); };
new ResizeObserver(draw).observe(map);
new MutationObserver(again).observe(document.documentElement, { attributes: true });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', again);
void document.fonts.ready.then(again);

// A link brings back its own track. Without one, every visit starts somewhere new.
turnTo(readLink(location.hash)?.number ?? crypto.getRandomValues(new Uint32Array(1))[0]! % DEALT, false);
if (Player.able()) player.prepare(); else show('unable');
const tick = () => { draw(); requestAnimationFrame(tick); };
tick();
