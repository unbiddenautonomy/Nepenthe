/**
 * The card the visitor punches. It is a grid of real buttons: arrow keys move, Space punches, and every cell says
 * where it is. It lies the way the paper runs: sideways on a laptop, with high notes at the top, and down on a phone.
 */
import { CARD_BARS, LANES, MOST_HOLES, STEPS, type Card, type Hole } from '../core/link.ts';
import { FIVE } from '../core/tune.ts';
import { narrow } from './look.ts';

const TAP = 2, EIGHTH = 2, SHOWN = 4, PARTS = ['', ' and a quarter', ' and a half', ' and three quarters'];
export interface CardListener {
  changed(card: Card | null): void;
  /** A hole was punched, and should be heard at once. */
  tapped(lane: number, length: number): void;
  say(text: string): void;
}
type Bars = Card['bars'];
interface State { bars: Bars; holes: readonly Hole[] }
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (text: string, press: () => void): HTMLButtonElement => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = press; return b; };

export class CardSheet {
  private state: State = { bars: 2, holes: [] }; private before: State[] = []; private all = false; private fine = false; private page = 0; private names: readonly string[] = []; private at = -1;
  private readonly listener: CardListener; 
  /** The buttons by their place in time and then by their lane, whichever way the card lies. */
  private cells: HTMLButtonElement[][] = []; private steps: number[] = []; private focus = [0, 0];
  constructor(listener: CardListener) {
    this.listener = listener;
    $('all').onclick = () => { this.all = !this.all; this.build(); };
    $('fine').onclick = () => { this.fine = !this.fine; this.build(); };
    $('undo').onclick = () => { const last = this.before.pop(); if (last) { this.state = last; this.build(); this.tell(); } };
    $('clear').onclick = () => this.change({ ...this.state, holes: [] });
    $('bars').append(...CARD_BARS.map((n) => { const b = button(String(n), () => this.resize(n)); b.ariaLabel = `${n} ${n === 1 ? 'bar' : 'bars'}`; b.dataset['bars'] = String(n); return b; }));
    narrow.addEventListener('change', () => this.build());
    $('sheet').onkeydown = (e) => this.move(e);
  }
  get card(): Card | null { return this.state.holes.length ? { bars: this.state.bars, holes: this.state.holes } : null; }
  /** The names of the track's seven notes, from its key's own note up. */
  name(notes: readonly string[]): void { this.names = notes; this.build(); }
  /** Lays down a card that came with a link. */
  load(card: Card | null): void { if (card) { this.state = card; this.before = []; } this.build(); }
  /** Punches a hole, or fills one in. */
  toggle(step: number, lane: number): void {
    const { holes } = this.state, there = holes.find((h) => h.step === step && h.lane === lane);
    if (!there && holes.length >= MOST_HOLES) { this.listener.say(`A card holds ${MOST_HOLES} holes. Take one out to make room.`); return; }
    if (!there) this.listener.tapped(lane, TAP);
    this.change({ ...this.state, holes: there ? holes.filter((h) => h !== there) : [...holes, { step, lane, length: TAP }] });
  }
  /** Shows which sixteenth of the card the band is on, or none. */
  follow(sixteenth: number | null): void {
    const at = sixteenth === null ? -1 : Math.floor(sixteenth) % (this.state.bars * STEPS);
    if (at === this.at) return;
    this.at = at;
    const each = this.each;
    this.steps.forEach((step, i) => { const now = at >= step && at < step + each; for (const cell of this.cells[i]!) cell.classList.toggle('now', now); });
  }

  private get each(): number { return narrow.matches && !this.fine && this.state.holes.every((h) => h.step % EIGHTH === 0) ? EIGHTH : 1; }
  private get lanes(): readonly number[] { return this.all || this.state.holes.some((h) => !(FIVE as readonly number[]).includes(h.lane)) ? Array.from({ length: LANES }, (_, i) => i) : FIVE; }
  private get perPage(): number { return narrow.matches ? 1 : SHOWN; }
  private resize(bars: Bars): void {
    if (bars === this.state.bars) return;
    this.page = 0;
    this.change({ bars, holes: this.state.holes.filter((h) => h.step < bars * STEPS) });
  }
  private change(next: State): void { this.before.push(this.state); if (this.before.length > 100) this.before.shift(); this.state = next; this.build(); this.tell(); }
  private tell(): void { this.listener.changed(this.card); }

  private move(e: KeyboardEvent): void {
    const moves: Record<string, [time: number, lane: number]> = narrow.matches ? { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } : { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }, by = moves[e.key];
    if (!by) return;
    const [time, lane] = this.focus as [number, number], next = this.cells[time + by[0]]?.[lane + by[1]];
    e.preventDefault();
    if (next) { this.cells[time]![lane]!.tabIndex = -1; this.focus = [time + by[0], lane + by[1]]; next.tabIndex = 0; next.focus(); }
  }
  private build(): void {
    const { state: { bars, holes }, lanes, each, perPage } = this, sheet = $('sheet'), had = sheet.contains(document.activeElement), pages = Math.ceil(bars / perPage), page = Math.min(this.page, pages - 1);
    this.page = page; this.at = -1; this.cells = []; this.steps = [];
    for (const b of $('bars').querySelectorAll('button')) b.ariaPressed = String(b.dataset['bars'] === String(bars));
    $('all').ariaPressed = String(lanes.length === LANES); $('fine').ariaPressed = String(each === 1); $('fine').hidden = !narrow.matches;
    $<HTMLButtonElement>('undo').disabled = !this.before.length; $<HTMLButtonElement>('clear').disabled = !holes.length;
    $('tabs').hidden = pages < 2;
    $('tabs').replaceChildren(...Array.from({ length: pages }, (_, i) => { const b = button(perPage === 1 ? `Bar ${i + 1}` : `Bars ${i * perPage + 1} to ${(i + 1) * perPage}`, () => { this.page = i; this.focus = [0, 0]; this.build(); }); b.ariaCurrent = String(i === page); return b; }));
    const has = new Set(holes.map((h) => h.step * LANES + h.lane)), down = narrow.matches, name = (lane: number) => this.names[lane % this.names.length] ?? '';
    const names = document.createElement('div');
    names.className = 'lanes'; names.ariaHidden = 'true';
    names.append(...(down ? lanes : [...lanes].reverse()).map((l) => { const s = document.createElement('span'); s.textContent = name(l); return s; }));
    sheet.style.setProperty('--lanes', String(lanes.length)); sheet.style.setProperty('--steps', String(STEPS / each));
    sheet.replaceChildren(names, ...Array.from({ length: Math.min(perPage, bars - page * perPage) }, (_, i) => {
      const bar = page * perPage + i, block = document.createElement('div'), from = this.cells.length;
      block.className = 'bar'; block.role = 'group'; block.ariaLabel = `Bar ${bar + 1}`;
      for (let s = 0; s < STEPS; s += each) {
        const step = bar * STEPS + s, time = this.cells.length;
        this.steps.push(step);
        this.cells.push(lanes.map((lane, l) => {
          const cell = button('', () => { this.focus = [time, l]; this.toggle(step, lane); });
          cell.className = `${s % 4 === 0 ? 'beat ' : ''}${Math.floor(s / 4) % 2 ? 'off' : ''}`;
          cell.tabIndex = -1; cell.ariaPressed = String(has.has(step * LANES + lane));
          cell.ariaLabel = `Bar ${bar + 1}, beat ${Math.floor(s / 4) + 1}${PARTS[s % 4]}, ${name(lane)}${lane >= this.names.length ? ' high' : ''}`;
          return cell;
        }));
      }
      const mine = this.cells.slice(from);
      block.append(...(down ? mine.flat() : lanes.map((_, l) => mine.map((cells) => cells[lanes.length - 1 - l]!)).flat()));
      return block;
    }));
    this.focus = [Math.min(this.focus[0]!, this.cells.length - 1), Math.min(this.focus[1]!, lanes.length - 1)];
    const cell = this.cells[this.focus[0]!]![this.focus[1]!]!;
    cell.tabIndex = 0;
    if (had) cell.focus({ preventScroll: true });
  }
}
