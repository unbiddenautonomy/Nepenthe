/**
 * The paper roll. On a laptop it runs sideways, as music is written: notes to come are on the right and high notes at
 * the top. On a phone it runs down, with notes to come at the top. Each hole lights as it crosses the reading bar. A
 * bar of paper is drawn once and then only moved.
 *
 * Below, `along` is the way the paper moves and `across` is the other way.
 */
import type { Bar, Note, Sound } from '../core/composer.ts';
import { LANES, STEPS } from '../core/link.ts';
import type { Player, Voice } from '../core/style.ts';
import type { Track } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { colours, narrow, size, still, type Colour } from './look.ts';

/** How much room each player has across the paper, on a laptop and on a phone, and the order they sit in on a phone. */
const TRACKS: Record<Player, [wide: number, narrow: number]> = { kick: [34, 34], clap: [34, 36], hats: [34, 38], hands: [34, 44], bass: [68, 42], chords: [70, 52], tune: [106, 96] };
/** Where in its track each drum sits, from the low side to the high side. */
const SPOTS: Partial<Record<Sound, number>> = { kick: 0.5, clap: 0.32, rim: 0.76, shaker: 0.16, closed: 0.42, open: 0.72, crash: 0.5, rise: 0.5, low: 0.16, high: 0.4, slap: 0.64, touch: 0.86 };
const LOWEST_CHORD = 53, HIGHEST_CHORD = 76, BASS_SPAN = 26, LONG = 3, RISE_BARS = 4, REACH = 18, FAINT = 0.28, STILL_BARS = 8, FONT = 'Inter, system-ui, sans-serif';
interface Lane { player: Player; start: number; size: number }
interface Hole { note: Note; across: number; from: number; long: number; size: number }

export interface Picked { bar: Bar; note: Note }
export class Roll {
  /** The hole whose reason is showing. */
  picked: Picked | null = null;
  private readonly canvas: HTMLCanvasElement; private readonly pen: CanvasRenderingContext2D; private readonly barOf: (bar: number) => Bar;
  private track!: Track; private lanes: Lane[] = []; private margin = 0; private readonly paper = new Map<number, HTMLCanvasElement>(); private spare: HTMLCanvasElement[] = [];
  private ink: Record<Colour, string> | null = null; private width = 0; private height = 0; private dense = 1; private step = 1; private line = 0; private at = 0; private sideways = true;

  constructor(canvas: HTMLCanvasElement, barOf: (bar: number) => Bar) { this.canvas = canvas; this.pen = canvas.getContext('2d')!; this.barOf = barOf; }
  show(track: Track): void { this.track = track; this.picked = null; this.lookAgain(); }
  /** Whether the hand drums have a lane. */
  set hands(on: boolean) { this.handed = on; this.lookAgain(); }
  private handed = false;
  /** These voices are turned off, and their notes are drawn faint. */
  quieten(voices: readonly Voice[]): void { if (String(voices) !== String([...this.off])) { this.off = new Set(voices); this.forget(-Infinity); } }
  private off: ReadonlySet<Voice> = new Set();
  private isOff(note: Note): boolean { return this.off.has(note.why === 'yours' ? 'yours' : note.player); }
  /** The bars from here on have changed. */
  forget(from: number): void { for (const [bar, sheet] of this.paper) if (bar >= from) { this.spare.push(sheet); this.paper.delete(bar); } }
  lookAgain(): void { this.ink = null; this.width = 0; this.forget(-Infinity); }
  /** The players' tracks as a grid template, for the names beside or above them. */
  get template(): string { return `${this.margin}px ${this.lanes.map((l) => `${l.size}px`).join(' ')}`; }
  get players(): Player[] { return this.lanes.map((l) => l.player); }

  private measure(): boolean {
    const { clientWidth: w, clientHeight: h } = this.canvas, d = Math.min(3, devicePixelRatio || 1);
    if (!w || !h) return false;
    if (w === this.width && h === this.height && d === this.dense && this.ink) return true;
    this.ink = colours(); this.width = w; this.height = h; this.dense = d; this.sideways = !narrow.matches;
    this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(h * d);
    const { sideways } = this, which = sideways ? 0 : 1, order = Object.keys(TRACKS) as Player[], players = (sideways ? order.reverse() : order).filter((p) => p !== 'hands' || this.handed), all = players.reduce((n, p) => n + TRACKS[p][which], 0);
    this.margin = size(sideways ? 'margin-wide' : 'margin-narrow');
    const room = (sideways ? h : w) - this.margin;
    let start = this.margin;
    this.lanes = players.map((player) => { const lane = { player, start, size: (room * TRACKS[player][which]) / all }; start += lane.size; return lane; });
    // For someone who asked for less motion the paper is a still page, which is turned when it has been read.
    const length = sideways ? w : h, bars = size(sideways ? 'bars-wide' : 'bars-narrow');
    if (sideways) { this.line = still.matches ? 0 : Math.round(length / 3); this.step = (length - this.line) / ((still.matches ? STILL_BARS : bars) * STEPS); }
    else { this.line = still.matches ? length : Math.round((length * 2) / 3); this.step = this.line / (bars * STEPS); }
    this.page = Math.round((sideways ? length - this.line : this.line) / this.step);
    this.forget(-Infinity); this.spare = [];
    return true;
  }
  /** How many sixteenths there are from the reading bar to where the paper comes in. */
  private page = 1;
  /** The first sixteenth on the page, for a still page, or the one at the reading bar. */
  private get base(): number { return still.matches ? Math.floor(this.at / this.page) * this.page : this.at; }
  /** Where on the canvas a sixteenth is, along the paper. */
  private along(sixteenth: number): number { return this.line + (sixteenth - this.base) * this.step * (this.sideways ? 1 : -1); }
  /** An odd sixteenth is played late by the track's swing, and is punched where it is played. */
  private when(step: number): number { return Math.floor(step / 2) * 2 + (step % 2 ? this.track.swing / 50 : 0); }

  private holes(bar: Bar): Hole[] {
    const { flavour } = this.track, { sideways } = this, notes = Array.from({ length: LANES }, (_, i) => laneKey(this.track, i));
    return bar.notes.flatMap((note) => {
      const track = this.lanes.find((l) => l.player === note.player);
      if (!track) return [];
      const lane = notes.includes(note.key) ? notes.indexOf(note.key) : notes.indexOf(note.key - 1) + 0.5;
      const high = note.player === 'bass' ? (note.key - flavour.floor + 1) / BASS_SPAN : note.player === 'chords' ? (note.key - LOWEST_CHORD) / (HIGHEST_CHORD - LOWEST_CHORD) : note.player === 'tune' ? lane / (LANES - 1) : SPOTS[note.sound] ?? 0.5;
      const pitched = ['bass', 'chords', 'tune'].includes(note.player), pad = pitched ? 7 : 0, part = pad + high * (track.size - 2 * pad);
      // Chord notes lie close together, and thinner holes keep them apart.
      const room = Math.min(note.player === 'chords' ? 5 : sideways ? 9 : 7, this.step * 2 - 1), from = this.when(note.step), end = this.when(note.step + note.length);
      return [{ note, across: track.start + (sideways ? track.size - part : part), from, long: end - from, size: Math.max(2.5, room * (note.why === 'yours' ? 1.25 : 0.55 + (0.5 * note.loud) / 127)) }];
    });
  }
  /** Draws one hole that starts at a point along the paper. */
  private punch(g: CanvasRenderingContext2D, { note, across, long, size: s }: Hole, along: number): void {
    const { sideways } = this, length = note.length >= LONG ? Math.max(s, long * this.step - 2) : s, before = s / 2;
    // A box given by its start and length along the paper, and its middle and thickness across it.
    const box = (start: number, size: number, thick: number): [number, number, number, number] => (sideways ? [along + start, across - thick / 2, size, thick] : [across - thick / 2, along - start - size, thick, size]);
    g.beginPath();
    if (note.why === 'yours') {
      // The visitor's holes are diamonds, so that colour is not the only thing that sets them apart.
      const r = s * 0.72, [x, y] = sideways ? [along, across] : [across, along];
      g.moveTo(x, y + r); g.lineTo(x + r, y); g.lineTo(x, y - r); g.lineTo(x - r, y); g.closePath();
      if (length > s) g.rect(...box(before, length - s, 3));
    } else if (note.sound === 'rise' || note.sound === 'crash') g.rect(...box(-before, length, 2));
    else g.roundRect(...box(-before, length, s), s / 2);
    g.fill();
  }
  private sheet(bar: number): HTMLCanvasElement {
    const known = this.paper.get(bar);
    if (known) return known;
    const { dense: d, step, sideways, margin } = this, ink = this.ink!, long = STEPS * step, wide = sideways ? this.height : this.width, sheet = this.spare.pop() ?? document.createElement('canvas'), g = sheet.getContext('2d')!, here = this.barOf(bar), piece = Math.ceil(long * d) + 1;
    sheet.width = sideways ? piece : this.canvas.width; sheet.height = sideways ? this.canvas.height : piece;
    g.setTransform(d, 0, 0, d, 0, 0);
    const strip = (start: number, size: number) => { if (sideways) g.fillRect(0, start, long + 1, size); else g.fillRect(start, 0, size, long + 1); };
    g.fillStyle = ink.card; strip(margin, wide - margin);
    this.lanes.forEach((l, i) => { if (i % 2) { g.fillStyle = ink.between; g.globalAlpha = 0.55; strip(l.start, l.size); g.globalAlpha = 1; } });
    const opens = bar === 0 || this.barOf(bar - 1).section !== here.section || bar % 8 === 0, edge = opens ? 1.5 : 1;
    g.fillStyle = opens ? ink.soft : ink.line;
    if (sideways) g.fillRect(0, opens ? 0 : margin, edge, wide); else g.fillRect(margin, long - edge, wide - margin, edge);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const [left, chordAt, barAt, most] = sideways ? [6, margin - 8, margin - 27, long - 10] : [0, long - 5, long - 20, margin - 4];
    g.font = `600 ${sideways ? 14 : 12}px ${FONT}`; g.fillStyle = here.fitted ? ink.yours : ink.ink; g.fillText(here.chord.name, left, chordAt, most);
    g.font = `${opens ? 600 : 400} ${sideways ? 13 : 12}px ${FONT}`; g.fillStyle = opens ? ink.accent : ink.soft; g.fillText(opens ? here.section : sideways ? `Bar ${bar + 1}` : '', left, barAt, most);
    const colour = (hole: Hole) => { g.fillStyle = hole.note.why === 'yours' ? ink.yours : ink.hole; g.globalAlpha = this.isOff(hole.note) ? FAINT : 1; }, spot = (sixteenth: number) => (sideways ? sixteenth * step : long - sixteenth * step);
    // A long note may have begun a few bars back, and holes on the next bar line would be cut in half if this bar did not draw its side of them.
    for (let b = Math.max(0, bar - RISE_BARS + 1); b <= bar; b++) for (const hole of this.holes(this.barOf(b))) if (b === bar || hole.from + hole.long > (bar - b) * STEPS) { colour(hole); this.punch(g, hole, spot(hole.from + (b - bar) * STEPS)); }
    for (const hole of this.holes(this.barOf(bar + 1))) if (hole.from === 0) { colour(hole); this.punch(g, hole, spot(STEPS)); }
    g.globalAlpha = 1;
    this.paper.set(bar, sheet);
    return sheet;
  }

  /** Draws the roll with this sixteenth, counted from the start of the track, at the reading bar. `lit` says whether anything sounds. */
  draw(at: number, lit: boolean): void {
    this.at = at;
    if (!this.measure()) return;
    const { pen, dense: d, width: w, height: h, step, line, sideways, margin } = this, ink = this.ink!, base = this.base, behind = (sideways ? line : h - line) / step;
    const first = Math.max(0, Math.floor((base - behind) / STEPS)), last = Math.floor((base + this.page - 0.01) / STEPS);
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (let bar = first; bar <= last; bar++) { const place = Math.round(this.along((sideways ? bar : bar + 1) * STEPS) * d); pen.drawImage(this.sheet(bar), sideways ? place : 0, sideways ? 0 : place); }
    for (const bar of [...this.paper.keys()]) if (bar < first - 1 || bar > last + 1) { this.spare.push(this.paper.get(bar)!); this.paper.delete(bar); }
    pen.setTransform(d, 0, 0, d, 0, 0);
    const now = Math.floor(at / STEPS);
    pen.fillStyle = ink.accent;
    if (still.matches) { const from = this.along((sideways ? now : now + 1) * STEPS); if (sideways) pen.fillRect(from, margin - 3, STEPS * step, 3); else pen.fillRect(margin - 4, from, 3, STEPS * step); }
    else if (sideways) pen.fillRect(line - 1, margin, 2, h - margin); else pen.fillRect(margin, line - 1, w - margin, 2);
    if (lit) for (let bar = Math.max(0, now - RISE_BARS + 1); bar <= now; bar++) for (const hole of this.holes(this.barOf(bar))) {
      const from = bar * STEPS + hole.from;
      if (at < from || at >= from + Math.max(hole.long, 1.6) || this.isOff(hole.note)) continue;
      pen.fillStyle = hole.note.why === 'yours' ? ink.yours : ink.accent;
      this.punch(pen, { ...hole, size: hole.size * 1.45 }, this.along(from));
    }
    if (this.picked) {
      const { bar, note } = this.picked, hole = this.holes(bar).find((x) => x.note.sound === note.sound && x.note.step === note.step && x.note.key === note.key), from = hole && this.along(bar.bar * STEPS + hole.from);
      if (hole && from !== undefined) { pen.strokeStyle = ink.ink; pen.lineWidth = 2; pen.beginPath(); pen.arc(sideways ? from : hole.across, sideways ? hole.across : from, hole.size / 2 + 5, 0, 7); pen.stroke(); }
    }
  }

  /** What is under a point of the canvas: a hole, or the lane and the sixteenth where one could be punched. */
  find(x: number, y: number): { hole: Picked | null; lane: number | null; step: number } {
    const { sideways, step } = this, [along, across] = sideways ? [x, y] : [y, x], sixteenth = this.base + ((along - this.line) / step) * (sideways ? 1 : -1), bar = Math.floor(sixteenth / STEPS);
    let hole: Picked | null = null, near = REACH;
    for (let b = Math.max(0, bar - 1); b <= bar + 1; b++) { const here = this.barOf(b); for (const h of this.holes(here)) {
      const past = (sixteenth - b * STEPS - h.from) * step, over = past - (h.note.length >= LONG ? h.long * step : 0), far = Math.hypot(h.across - across, past < 0 ? past : Math.max(0, over));
      if (far < near) { near = far; hole = { bar: here, note: h.note }; }
    } }
    const tune = this.lanes.find((l) => l.player === 'tune')!, part = (across - tune.start - 7) / (tune.size - 14), lane = Math.round((sideways ? 1 - part : part) * (LANES - 1));
    return { hole, lane: across >= tune.start && across < tune.start + tune.size && lane >= 0 && lane < LANES ? lane : null, step: Math.floor(sixteenth) };
  }
}
