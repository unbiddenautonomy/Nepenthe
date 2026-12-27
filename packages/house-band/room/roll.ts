/**
 * The paper roll. Notes to come are at the top, and each hole lights as it crosses the reading bar. A bar of paper
 * is drawn once and then only moved.
 */
import type { Bar, Note, Sound } from '../core/composer.ts';
import { LANES, STEPS } from '../core/link.ts';
import type { Player } from '../core/style.ts';
import type { Track } from '../core/track.ts';
import { laneKey } from '../core/tune.ts';
import { colours, narrow, size, still, type Colour } from './look.ts';

/** How wide each player's column is against the others, on a laptop and on a phone. */
const COLUMNS: Record<Player, [wide: number, narrow: number]> = { kick: [44, 34], clap: [56, 36], hats: [72, 38], hands: [72, 44], bass: [84, 42], chords: [104, 52], tune: [180, 96] };
/** Where in its column each drum sits, from left to right. */
const SPOTS: Partial<Record<Sound, number>> = { kick: 0.5, clap: 0.32, rim: 0.76, shaker: 0.16, closed: 0.42, open: 0.72, crash: 0.5, rise: 0.5, low: 0.16, high: 0.4, slap: 0.64, touch: 0.86 };
const LOWEST_CHORD = 53, HIGHEST_CHORD = 76, BASS_SPAN = 26, LONG = 3, RISE_BARS = 4, REACH = 18;
interface Column { player: Player; left: number; width: number }
interface Hole { note: Note; x: number; from: number; long: number; size: number }

export interface Picked { bar: Bar; note: Note }
export class Roll {
  /** The hole whose reason is showing. */
  picked: Picked | null = null;
  private readonly canvas: HTMLCanvasElement; private readonly pen: CanvasRenderingContext2D; private readonly barOf: (bar: number) => Bar;
  private track!: Track; private columns: Column[] = []; private margin = 0; private readonly paper = new Map<number, HTMLCanvasElement>(); private spare: HTMLCanvasElement[] = [];
  private ink: Record<Colour, string> | null = null; private width = 0; private height = 0; private dense = 1; private step = 1; private line = 0; private at = 0;

  constructor(canvas: HTMLCanvasElement, barOf: (bar: number) => Bar) { this.canvas = canvas; this.pen = canvas.getContext('2d')!; this.barOf = barOf; }
  show(track: Track): void { this.track = track; this.picked = null; this.lookAgain(); }
  /** The bars from here on have changed. */
  forget(from: number): void { for (const [bar, sheet] of this.paper) if (bar >= from) { this.spare.push(sheet); this.paper.delete(bar); } }
  lookAgain(): void { this.ink = null; this.width = 0; this.forget(-Infinity); }
  /** The columns as a grid template, for the names above them. */
  get template(): string { return `${this.margin}px ${this.columns.map((c) => `${c.width}px`).join(' ')}`; }
  get players(): Player[] { return this.columns.map((c) => c.player); }

  private measure(): boolean {
    const { clientWidth: w, clientHeight: h } = this.canvas, d = Math.min(3, devicePixelRatio || 1);
    if (!w || !h) return false;
    if (w === this.width && h === this.height && d === this.dense && this.ink) return true;
    this.ink = colours(); this.width = w; this.height = h; this.dense = d;
    this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(h * d);
    const small = narrow.matches, players = (Object.keys(COLUMNS) as Player[]).filter((p) => p !== 'hands' || this.track.flavour.hands), all = players.reduce((n, p) => n + COLUMNS[p][small ? 1 : 0], 0);
    this.margin = size(small ? 'margin-narrow' : 'margin-wide');
    let left = this.margin;
    this.columns = players.map((player) => { const width = ((w - this.margin) * COLUMNS[player][small ? 1 : 0]) / all, column = { player, left, width }; left += width; return column; });
    const bars = size(small ? 'bars-narrow' : 'bars-wide');
    // For someone who asked for less motion the paper is a still page, which is turned when it has been read.
    this.line = still.matches ? h : Math.round((h * 2) / 3); this.step = this.line / (bars * STEPS);
    this.forget(-Infinity); this.spare = [];
    return true;
  }
  /** The first sixteenth on the page, for a still page, or the one at the reading bar. */
  private get base(): number { const page = Math.round(this.line / this.step); return still.matches ? Math.floor(this.at / page) * page : this.at; }
  /** An odd sixteenth is played late by the track's swing, and is punched where it is played. */
  private when(step: number): number { return Math.floor(step / 2) * 2 + (step % 2 ? this.track.swing / 50 : 0); }

  private holes(bar: Bar): Hole[] {
    const { flavour } = this.track, lanes = Array.from({ length: LANES }, (_, i) => laneKey(this.track, i));
    return bar.notes.flatMap((note) => {
      const column = this.columns.find((c) => c.player === note.player);
      if (!column) return [];
      const { left, width } = column, pad = 7, spot = (part: number) => left + pad + part * (width - 2 * pad);
      const lane = lanes.includes(note.key) ? lanes.indexOf(note.key) : lanes.indexOf(note.key - 1) + 0.5;
      const x = note.player === 'bass' ? spot((note.key - flavour.floor + 1) / BASS_SPAN) : note.player === 'chords' ? spot((note.key - LOWEST_CHORD) / (HIGHEST_CHORD - LOWEST_CHORD)) : note.player === 'tune' ? spot(lane / (LANES - 1)) : left + width * (SPOTS[note.sound] ?? 0.5);
      // Chord notes lie close together, and thinner holes keep them apart.
      const room = Math.min(note.player === 'chords' ? (narrow.matches ? 4.5 : 7) : narrow.matches ? 7 : 10, this.step * 2 - 1), from = this.when(note.step), end = this.when(note.step + note.length);
      return [{ note, x, from, long: end - from, size: Math.max(2.5, room * (note.why === 'yours' ? 1.25 : 0.55 + (0.5 * note.loud) / 127)) }];
    });
  }
  private punch(g: CanvasRenderingContext2D, { note, x, long, size: s }: Hole, y: number): void {
    const tall = note.length >= LONG ? Math.max(s, long * this.step - 2) : s;
    g.beginPath();
    if (note.why === 'yours') {
      // The visitor's holes are diamonds, so that colour is not the only thing that sets them apart.
      const r = s * 0.72;
      g.moveTo(x, y + r); g.lineTo(x + r, y); g.lineTo(x, y - r); g.lineTo(x - r, y); g.closePath();
      if (tall > s) g.rect(x - 1.5, y - tall + s / 2, 3, tall - s);
    } else if (note.sound === 'rise' || note.sound === 'crash') g.rect(x - 1, y - tall + s / 2, 2, tall);
    else g.roundRect(x - s / 2, y - tall + s / 2, s, tall, s / 2);
    g.fill();
  }
  private sheet(bar: number): HTMLCanvasElement {
    const known = this.paper.get(bar);
    if (known) return known;
    const { width: w, dense: d, step } = this, ink = this.ink!, tall = STEPS * step, sheet = this.spare.pop() ?? document.createElement('canvas'), g = sheet.getContext('2d')!, here = this.barOf(bar);
    sheet.width = this.canvas.width; sheet.height = Math.ceil(tall * d) + 1;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = ink.card; g.fillRect(this.margin, 0, w - this.margin, tall + 1);
    this.columns.forEach((c, i) => { if (i % 2) { g.fillStyle = ink.between; g.globalAlpha = 0.55; g.fillRect(c.left, 0, c.width, tall + 1); g.globalAlpha = 1; } });
    const opens = bar === 0 || this.barOf(bar - 1).section !== here.section || bar % 8 === 0;
    g.fillStyle = opens ? ink.soft : ink.line; g.fillRect(this.margin, tall - (opens ? 1.5 : 1), w - this.margin, opens ? 1.5 : 1);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const small = narrow.matches, font = 'Inter, system-ui, sans-serif';
    g.font = `600 ${small ? 12 : 14}px ${font}`; g.fillStyle = here.fitted ? ink.yours : ink.ink; g.fillText(here.chord.name, 0, tall - 5, this.margin - 4);
    g.font = `${opens ? 600 : 400} ${small ? 12 : 13}px ${font}`; g.fillStyle = opens ? ink.accent : ink.soft; g.fillText(opens ? here.section : small ? '' : `Bar ${bar + 1}`, 0, tall - (small ? 20 : 24), this.margin - 4);
    // A long note may have begun a few bars back.
    for (let b = Math.max(0, bar - RISE_BARS + 1); b <= bar; b++) for (const hole of this.holes(this.barOf(b))) {
      if (b < bar && hole.from + hole.long <= (bar - b) * STEPS) continue;
      g.fillStyle = hole.note.why === 'yours' ? ink.yours : ink.hole;
      this.punch(g, hole, tall - (hole.from + (b - bar) * STEPS) * step);
    }
    // Paper from the next bar hangs a little into this one, or holes on a bar line would be cut in half.
    for (const hole of this.holes(this.barOf(bar + 1))) if (hole.from === 0) { g.fillStyle = hole.note.why === 'yours' ? ink.yours : ink.hole; this.punch(g, hole, 0); }
    this.paper.set(bar, sheet);
    return sheet;
  }

  /** Draws the roll with this sixteenth, counted from the start of the track, at the reading bar. `lit` says whether anything sounds. */
  draw(at: number, lit: boolean): void {
    this.at = at;
    if (!this.measure()) return;
    const { pen, dense: d, width: w, height: h, step, line } = this, ink = this.ink!, base = this.base, tall = STEPS * step, y = (sixteenth: number) => line - (sixteenth - base) * step;
    const first = Math.max(0, Math.floor((base - (h - line) / step) / STEPS)), last = Math.floor((base + line / step) / STEPS);
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (let bar = first; bar <= last; bar++) pen.drawImage(this.sheet(bar), 0, Math.round((y(bar * STEPS) - tall) * d));
    for (const bar of [...this.paper.keys()]) if (bar < first - 1 || bar > last + 1) { this.spare.push(this.paper.get(bar)!); this.paper.delete(bar); }
    pen.setTransform(d, 0, 0, d, 0, 0);
    const now = Math.floor(at / STEPS);
    if (!still.matches) { pen.fillStyle = ink.accent; pen.fillRect(this.margin, line - 1, w - this.margin, 2); }
    else { pen.fillStyle = ink.accent; pen.fillRect(this.margin - 4, y((now + 1) * STEPS), 3, tall); }
    if (lit) for (let bar = Math.max(0, now - RISE_BARS + 1); bar <= now; bar++) for (const hole of this.holes(this.barOf(bar))) {
      const from = bar * STEPS + hole.from;
      if (at < from || at >= from + Math.max(hole.long, 1.6)) continue;
      pen.fillStyle = hole.note.why === 'yours' ? ink.yours : ink.accent;
      this.punch(pen, { ...hole, size: hole.size * 1.45 }, y(from));
    }
    if (this.picked) {
      const { bar, note } = this.picked, hole = this.holes(bar).find((x) => x.note.sound === note.sound && x.note.step === note.step && x.note.key === note.key);
      if (hole) { pen.strokeStyle = ink.ink; pen.lineWidth = 2; pen.beginPath(); pen.arc(hole.x, y(bar.bar * STEPS + hole.from), hole.size / 2 + 5, 0, 7); pen.stroke(); }
    }
  }

  /** What is under a point of the canvas: a hole, or the lane and the sixteenth where one could be punched. */
  find(x: number, y: number): { hole: Picked | null; lane: number | null; step: number } {
    const sixteenth = this.base + (this.line - y) / this.step, bar = Math.floor(sixteenth / STEPS);
    let hole: Picked | null = null, near = REACH;
    for (let b = Math.max(0, bar - 1); b <= bar + 1; b++) { const here = this.barOf(b); for (const h of this.holes(here)) {
      const top = this.line - (b * STEPS + h.from - this.base) * this.step, end = h.note.length >= LONG ? top - h.long * this.step : top, far = Math.hypot(h.x - x, y > top ? y - top : y < end ? end - y : 0);
      if (far < near) { near = far; hole = { bar: here, note: h.note }; }
    } }
    const tune = this.columns.find((c) => c.player === 'tune')!, lane = Math.round(((x - tune.left - 7) / (tune.width - 14)) * (LANES - 1));
    return { hole, lane: x >= tune.left && lane >= 0 && lane < LANES ? lane : null, step: Math.floor(sixteenth) };
  }
}
