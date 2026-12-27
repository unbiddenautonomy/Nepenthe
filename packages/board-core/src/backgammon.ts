/**
 * Backgammon: the rules, the dice and the plays each roll allows.
 *
 * A board is 50 counts: 25 for the light side, then 25 for the dark side. Each side counts its own way home, so
 * place 0 is its last point, 23 its farthest and 24 the bar. Place i of one side is place 23 - i of the other.
 */
import { rng, type Rng } from './rng.ts';
import { sideName, type Result, type Side } from './game.ts';

export const BAR = 24, OFF = -1;
export type Board = Int8Array;
export type Roll = [number, number];
/** One checker moved by one die. */
export type Hop = { from: number; die: number };
export type Play = { hops: Hop[]; board: Board };

export function startBoard(): Board {
  const b = new Int8Array(50);
  for (const me of [0, 25]) { b[me + 23] = 2; b[me + 12] = 5; b[me + 7] = 3; b[me + 5] = 5; }
  return b;
}
export function left(b: Board, side: number) { let n = 0; for (let i = side * 25, end = i + 25; i < end; i++) n += b[i]!; return n; }

/** Moves one checker if the rules allow it: 0 refused, 1 moved, 2 moved and hit a lone checker. `me` is 0 or 25. */
export function hop(b: Board, me: number, from: number, die: number): 0 | 1 | 2 {
  if (!b[me + from] || (from !== BAR && b[me + BAR])) return 0;
  const to = from - die, them = 25 - me;
  if (to >= 0) {
    const facing = them + 23 - to;
    if (b[facing]! > 1) return 0;
    b[me + from]!--; b[me + to]!++;
    if (b[facing] === 1) { b[facing] = 0; b[them + BAR]!++; return 2; }
    return 1;
  }
  // Bearing off: everyone must be home, and a die that is too big may only take the farthest checker.
  for (let i = 6; i < 25; i++) if (b[me + i]) return 0;
  if (to < -1) for (let i = from + 1; i < 6; i++) if (b[me + i]) return 0;
  b[me + from]!--;
  return 1;
}
export function unhop(b: Board, me: number, from: number, die: number, kind: 1 | 2) {
  const to = from - die, them = 25 - me;
  b[me + from]!++;
  if (to >= 0) { b[me + to]!--; if (kind === 2) { b[them + BAR]!--; b[them + 23 - to] = 1; } }
}

const MOST = 4000;
const draw = rng(20261224, 'backgammon-hash'), MARK = Int32Array.from({ length: 50 }, () => draw.next() | 0);

/** Lists the different boards a roll can lead to, always in the same order. One list is reused, to spare the training program. */
export class Plays {
  n = 0;
  boards = new Int8Array(50 * MOST);
  /** Up to four hops, a byte each: the place it left (5 bits) and the die (3). */
  hops = new Int32Array(MOST);
  used = new Uint8Array(MOST);
  private first = new Uint8Array(MOST);
  private hash = new Int32Array(MOST);
  private dice = [0, 0, 0, 0];

  list(b: Board, side: number, x: number, y: number) {
    const hi = Math.max(x, y), lo = Math.min(x, y), me = side * 25;
    this.n = 0;
    if (hi === lo) { this.dice = [hi, hi, hi, hi]; this.follow(b, me, 4, 0, BAR, true, 0); }
    else { this.dice = [hi, lo, 0, 0]; this.follow(b, me, 2, 0, BAR, false, 0); this.dice = [lo, hi, 0, 0]; this.follow(b, me, 2, 0, BAR, false, 0); }
    // As many dice as possible must be played, and the larger when only one can be.
    let most = 0, large = 0, kept = 0;
    for (let i = 0; i < this.n; i++) if (this.used[i]! > most) most = this.used[i]!;
    if (most === 1 && hi !== lo) for (let i = 0; i < this.n; i++) if (this.used[i] === 1) large = Math.max(large, this.first[i]!);
    for (let i = 0; i < this.n; i++) {
      if (this.used[i] !== most || (large && this.first[i] !== large)) continue;
      let same = false;
      for (let k = 0; k < kept && !same; k++) if (this.hash[k] === this.hash[i]) { same = true; for (let j = 0; j < 50; j++) if (this.boards[k * 50 + j] !== this.boards[i * 50 + j]) { same = false; break; } }
      if (same) continue;
      if (kept !== i) { this.boards.copyWithin(kept * 50, i * 50, i * 50 + 50); this.hops[kept] = this.hops[i]!; this.used[kept] = this.used[i]!; this.hash[kept] = this.hash[i]!; }
      kept++;
    }
    this.n = kept;
    return kept;
  }
  private follow(b: Board, me: number, dice: number, used: number, top: number, double: boolean, packed: number) {
    let any = false;
    if (used < dice) {
      const die = this.dice[used]!;
      for (let from = double ? top : BAR; from >= 0; from--) {
        const kind = hop(b, me, from, die);
        if (!kind) continue;
        any = true;
        this.follow(b, me, dice, used + 1, from, double, packed | (((from << 3) | die) << (8 * used)));
        unhop(b, me, from, die, kind);
      }
    }
    if (any || this.n >= MOST) return;
    let h = 0;
    for (let i = 0; i < 50; i++) if (b[i]) h = (h + Math.imul(MARK[i]!, b[i]!)) | 0;
    this.boards.set(b, this.n * 50); this.hash[this.n] = h; this.hops[this.n] = packed; this.used[this.n] = used; this.first[this.n] = this.dice[0]!;
    this.n++;
  }
  get(i: number): Play {
    return { board: this.boards.slice(i * 50, i * 50 + 50), hops: Array.from({ length: this.used[i]! }, (_, k) => { const v = (this.hops[i]! >>> (8 * k)) & 255; return { from: v >> 3, die: v & 7 }; }) };
  }
}

/** How many of these dice can still be played, at best. */
function reach(b: Board, me: number, dice: number[]): number {
  let most = 0;
  for (const die of new Set(dice)) {
    const rest = dice.slice(); rest.splice(rest.indexOf(die), 1);
    for (let from = BAR; from >= 0; from--) {
      const kind = hop(b, me, from, die);
      if (!kind) continue;
      most = Math.max(most, 1 + reach(b, me, rest));
      unhop(b, me, from, die, kind);
      if (most === dice.length) return most;
    }
  }
  return most;
}

const plays = new Plays();
type Turn = { board: Board; list: Play[] | null };

export class Backgammon {
  readonly id = 'backgammon';
  board = startBoard();
  ply = 0;
  private dice: Rng;
  private rolls: Roll[] = [];
  private real = new Map<number, Roll>();
  private past: Turn[] = [];
  private list: Play[] | null = null;

  constructor(seed: number) { this.dice = rng(seed, 'dice'); }

  /** The roll for a turn. All of them follow from the game's number, which is set before the first one. */
  rollAt(turn: number): Roll {
    const real = this.real.get(turn);
    if (real) return real;
    while (this.rolls.length <= turn) {
      const roll: Roll = [this.dice.below(6) + 1, this.dice.below(6) + 1];
      // The first roll is one die each, light's then dark's. The higher starts, so a tie is rolled again.
      if (this.rolls.length || roll[0] !== roll[1]) this.rolls.push(roll);
    }
    return this.rolls[turn]!;
  }
  /** Uses a roll from real dice for one turn. */
  setRoll(turn: number, a: number, b: number) {
    if (turn === 0 && a === b) return;
    this.real.set(turn, [a, b]);
    if (turn === this.ply) this.list = null;
  }
  get roll() { return this.rollAt(this.ply); }
  get side(): Side { const [a, b] = this.rollAt(0); return ((a > b ? 0 : 1) ^ (this.ply & 1)) as Side; }

  /** The different boards this roll can lead to. A roll with no legal play has one entry with no hops. */
  plays(): Play[] {
    if (!this.list) { plays.list(this.board, this.side, ...this.roll); this.list = Array.from({ length: plays.n }, (_, i) => plays.get(i)); }
    return this.list;
  }
  legal() { return this.plays().map((_, i) => i); }
  play(i: number) {
    const next = this.plays()[i];
    if (!next) throw new Error('that play is not allowed');
    this.past.push({ board: this.board, list: this.list });
    this.board = next.board; this.list = null; this.ply++;
  }
  undo() { const t = this.past.pop()!; this.board = t.board; this.list = t.list; this.ply--; }

  /** The dice as separate moves: two, or four for a double. */
  moves(): number[] { const [a, b] = this.roll; return a === b ? [a, a, a, a] : [a, b]; }
  /** After some hops this turn: the board, the dice left, and the hops open now. */
  partway(done: Hop[]) {
    const b = this.board.slice(), me = this.side * 25, dice = this.moves();
    for (const h of done) { if (!hop(b, me, h.from, h.die)) throw new Error('that hop is not allowed'); dice.splice(dice.indexOf(h.die), 1); }
    const most = reach(b, me, dice), open: Hop[] = [];
    if (most) for (const die of new Set(dice)) {
      const rest = dice.slice(); rest.splice(rest.indexOf(die), 1);
      for (let from = BAR; from >= 0; from--) {
        const kind = hop(b, me, from, die);
        if (!kind) continue;
        if (1 + reach(b, me, rest) === most) open.push({ from, die });
        unhop(b, me, from, die, kind);
      }
    }
    // Only one of two different dice can be played: it must be the larger when there is a choice.
    const large = !done.length && most === 1 && dice.length === 2 && dice[0] !== dice[1] ? Math.max(...open.map((h) => h.die)) : 0;
    return { board: b, dice, open: large ? open.filter((h) => h.die === large) : open };
  }
  /** The number of the finished play these hops make. */
  find(done: Hop[]) {
    const { board } = this.partway(done);
    return this.plays().findIndex((p) => p.board.every((v, i) => v === board[i]));
  }

  result(): Result | null {
    for (const side of [0, 1] as const) if (!left(this.board, side)) {
      const other = (1 - side) as Side, me = other * 25;
      if (left(this.board, other) < 15) return { winner: side, reason: 'every checker is off' };
      let far = false;
      for (let i = 18; i < 25; i++) if (this.board[me + i]) far = true;
      return { winner: side, reason: far ? `a backgammon: ${sideName(other)} took none off and still has one in the far quarter` : `a gammon: ${sideName(other)} took none off` };
    }
    return null;
  }
  key() { return `${this.board.join('')} ${this.side} ${this.roll.join('')}`; }
  /** As players write it, counting from the mover's side: 24/18, bar/20, 6/off, with a star for a hit. */
  notation(i: number) {
    const b = this.board.slice(), me = this.side * 25, parts: string[] = [];
    for (const { from, die } of this.plays()[i]!.hops) {
      const kind = hop(b, me, from, die), to = from - die;
      parts.push(`${from === BAR ? 'bar' : from + 1}/${to < 0 ? 'off' : to + 1}${kind === 2 ? '*' : ''}`);
    }
    return [...new Set(parts)].map((p) => { const n = parts.filter((q) => q === p).length; return n > 1 ? `${p}(${n})` : p; }).join(' ') || 'no play';
  }
  words(i: number) {
    const b = this.board.slice(), me = this.side * 25, { hops } = this.plays()[i]!, name = sideName(this.side);
    if (!hops.length) return `${name} rolled ${this.roll.join(' and ')} and cannot move`;
    return `${name} rolled ${this.roll.join(' and ')}, and moved ` + hops.map(({ from, die }) => {
      const kind = hop(b, me, from, die), to = from - die;
      return `${from === BAR ? 'the bar' : from + 1} to ${to < 0 ? 'off the board' : to + 1}${kind === 2 ? ', hitting' : ''}`;
    }).join(', ');
  }
}
