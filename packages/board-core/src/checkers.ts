/**
 * Checkers (English draughts): the rules and our judgement of a position. The search is the one chess uses.
 * Squares inside are 16 to a row, as in chess. Dark moves first and starts on the far side.
 */
import { rng } from './rng.ts';
import { sideName, type Change, type Piece, type Position, type Result, type Side } from './game.ts';
import type { Searchable } from './search.ts';

const MAN = 1, CROWN = 2, DARK = 4;
const DIRS = [15, 17, -15, -17];
// A move: the starting square (5 bits, 0 to 31), the number of jumps (4), then a direction for each jump (2 each).
const HOME = (m: number) => m & 31, JUMPS = (m: number) => (m >> 5) & 15, DIR = (m: number, i: number) => DIRS[(m >> (9 + 2 * i)) & 3]!;
/** 0 to 31, counted along the dark squares from a1, to the wide square and back. */
const wide = (i: number) => { const rank = i >> 2; return rank * 16 + (i & 3) * 2 + (rank & 1); };
const small = (s: number) => ((s >> 4) << 2) | ((s & 7) >> 1);
const narrow = (s: number) => (s + (s & 7)) >> 1;
/** The number printed beside each square on a score sheet, 1 at the dark side's corner. */
const printed = (s: number) => (7 - (s >> 4)) * 4 + ((s & 7) >> 1) + 1;

const draw = rng(20261224, 'checkers-hash');
const words32 = (n: number) => Int32Array.from({ length: n }, () => draw.next() | 0);
const PIECE_A = words32(1024), PIECE_B = words32(1024), TURN_A = draw.next() | 0, TURN_B = draw.next() | 0;

/** Worth of each piece on each square, light side positive. */
const WORTH = new Int32Array(1024);
for (let s = 0; s < 128; s++) if (!(s & 0x88)) {
  const rank = s >> 4, file = s & 7, centre = 3 - Math.max(file < 4 ? 3 - file : file - 4, rank < 4 ? 3 - rank : rank - 4);
  const man = 100 + [0, 0, 2, 5, 9, 14, 24, 0][rank]! + centre * 2 - (file === 0 || file === 7 ? 3 : 0), crown = 142 + centre * 6;
  WORTH[(MAN << 7) | s] = man; WORTH[(CROWN << 7) | s] = crown;
  WORTH[((MAN | DARK) << 7) | (s ^ 0x77)] = -man; WORTH[((CROWN | DARK) << 7) | (s ^ 0x77)] = -crown;
}
const FIELDS = 6, REST = 80;

export class Checkers implements Position, Searchable {
  readonly id = 'checkers';
  // Skipping a turn would lie to the search: having to move is often what loses.
  readonly shortcuts = { skipTurn: false, trimLate: true, extendForced: false };
  board = new Int8Array(128);
  turn = 1;
  ply = 0;
  hashA = 0;
  hashB = 0;
  private quiet = 0;
  private worth = 0;
  private men = [0, 0];
  private list = new Uint8Array(24);
  private count = [0, 0];
  private slot = new Uint8Array(128);
  private past = new Int32Array(FIELDS * 512);
  private scratch = new Int32Array(256);

  /** Light, then dark, then the side to move: `a1,Kc3/b8 d`. Without it, the starting position. */
  constructor(text = 'a1,c1,e1,g1,b2,d2,f2,h2,a3,c3,e3,g3/b8,d8,f8,h8,a7,c7,e7,g7,b6,d6,f6,h6 d') {
    const [sides = '', turn, quiet = '0'] = text.split(' ');
    sides.split('/').forEach((squares, c) => {
      for (const q of squares.split(',').filter(Boolean)) {
        const name = q.slice(-2);
        this.put(name.charCodeAt(0) - 97 + (+name[1]! - 1) * 16, (q[0] === 'K' ? CROWN : MAN) | (c * DARK));
      }
    });
    this.turn = turn === 'l' ? 0 : 1;
    this.quiet = +quiet;
    if (this.turn) { this.hashA ^= TURN_A; this.hashB ^= TURN_B; }
  }
  get side(): Side { return this.turn as Side; }
  key() {
    const side = (c: number) => Array.from({ length: 64 }, (_, i) => i).filter((i) => { const p = this.at(i); return p && p.side === c; })
      .map((i) => (this.at(i)!.kind === 'crown' ? 'K' : '') + 'abcdefgh'[i & 7] + ((i >> 3) + 1)).join(',');
    return `${side(0)}/${side(1)} ${this.turn ? 'd' : 'l'} ${this.quiet}`;
  }

  private put(s: number, p: number) {
    const c = p >> 2, i = (p << 7) | s, at = c * 12 + this.count[c]!++;
    this.board[s] = p; this.list[at] = s; this.slot[s] = at;
    if ((p & 3) === MAN) this.men[c]!++;
    this.worth += WORTH[i]!; this.hashA ^= PIECE_A[i]!; this.hashB ^= PIECE_B[i]!;
  }
  private lift(s: number) {
    const p = this.board[s]!, c = p >> 2, i = (p << 7) | s, at = this.slot[s]!, last = this.list[c * 12 + --this.count[c]!]!;
    this.board[s] = 0; this.list[at] = last; this.slot[last] = at;
    if ((p & 3) === MAN) this.men[c]!--;
    this.worth -= WORTH[i]!; this.hashA ^= PIECE_A[i]!; this.hashB ^= PIECE_B[i]!;
    return p;
  }
  settle() {
    this.count = [0, 0];
    for (let s = 0; s < 128; s++) {
      const p = s & 0x88 ? 0 : this.board[s]!;
      if (p) { const c = p >> 2, at = c * 12 + this.count[c]!++; this.list[at] = s; this.slot[s] = at; }
    }
  }

  private canJump(s: number, p: number, us: number) {
    const b = this.board, end = p & CROWN ? 4 : us * 2 + 2;
    for (let d = p & CROWN ? 0 : us * 2; d < end; d++) {
      const over = s + DIRS[d]!, to = over + DIRS[d]!;
      if (!(to & 0x88) && !b[to] && b[over] && (b[over]! >> 2) !== us) return true;
    }
    return false;
  }
  /** A jump that is there must be taken. */
  forced() {
    const us = this.turn;
    for (let i = us * 12, end = i + this.count[us]!; i < end; i++) { const s = this.list[i]!; if (this.canJump(s, this.board[s]!, us)) return true; }
    return false;
  }
  /** Follows a chain of jumps to its end. A man that reaches the far row stops there. */
  private chain(out: Int32Array, n: number, s: number, p: number, m: number, jumps: number): number {
    const b = this.board, us = p >> 2, end = p & CROWN ? 4 : us * 2 + 2;
    let more = false;
    if (jumps < 11 && (p & CROWN || !jumps || s >> 4 !== (us ? 0 : 7))) for (let d = p & CROWN ? 0 : us * 2; d < end; d++) {
      const over = s + DIRS[d]!, to = over + DIRS[d]!, taken = b[over]!;
      if ((to & 0x88) || b[to] || !taken || (taken >> 2) === us) continue;
      more = true;
      b[over] = 0;
      n = this.chain(out, n, to, p, m | (d << (9 + 2 * jumps)), jumps + 1);
      b[over] = taken;
    }
    if (!more && jumps) out[n++] = m | (jumps << 5);
    return n;
  }
  generate(out: Int32Array, n: number, takesOnly: boolean) {
    const b = this.board, us = this.turn, start = n, first = us * 12, end = first + this.count[us]!;
    for (let i = first; i < end; i++) {
      const s = this.list[i]!, p = b[s]!;
      if (!this.canJump(s, p, us)) continue;
      b[s] = 0;
      n = this.chain(out, n, s, p, small(s), 0);
      b[s] = p;
    }
    if (n > start || takesOnly) return n;
    for (let i = first; i < end; i++) {
      const s = this.list[i]!, p = b[s]!, last = p & CROWN ? 4 : us * 2 + 2;
      for (let d = p & CROWN ? 0 : us * 2; d < last; d++) { const to = s + DIRS[d]!; if (!(to & 0x88) && !b[to]) out[n++] = small(s) | (d << 9); }
    }
    return n;
  }

  private remember(m: number) {
    if ((this.ply + 1) * FIELDS > this.past.length) { const more = new Int32Array(this.past.length * 2); more.set(this.past); this.past = more; }
    const p = this.past, i = this.ply++ * FIELDS;
    p[i] = m; p[i + 1] = 0; p[i + 2] = 0; p[i + 3] = this.quiet; p[i + 4] = this.hashA; p[i + 5] = this.hashB;
    this.turn ^= 1; this.hashA ^= TURN_A; this.hashB ^= TURN_B;
    return i;
  }
  make(m: number) {
    const i = this.remember(m), from = wide(HOME(m)), p = this.lift(from), jumps = JUMPS(m);
    let s = from, crowns = 0;
    for (let j = 0; j < jumps; j++) { const d = DIR(m, j); if (this.lift(s + d) & CROWN) crowns |= 1 << j; s += 2 * d; }
    if (!jumps) s += DIR(m, 0);
    const made = p & MAN && s >> 4 === (p >> 2 ? 0 : 7) ? 1 : 0;
    this.put(s, made ? (p & DARK) | CROWN : p);
    this.past[i + 1] = crowns; this.past[i + 2] = made;
    this.quiet = jumps || p & MAN ? 0 : this.quiet + 1;
    return true;
  }
  unmake() {
    const past = this.past, i = --this.ply * FIELDS, m = past[i]!, jumps = JUMPS(m);
    this.turn ^= 1;
    let s = wide(HOME(m));
    for (let j = 0; j < jumps; j++) s += 2 * DIR(m, j);
    if (!jumps) s += DIR(m, 0);
    let p = this.lift(s);
    if (past[i + 2]) p = (p & DARK) | MAN;
    s = wide(HOME(m));
    for (let j = 0; j < jumps; j++) { const d = DIR(m, j); this.put(s + d, ((this.turn ^ 1) * DARK) | (past[i + 1]! & (1 << j) ? CROWN : MAN)); s += 2 * d; }
    this.put(wide(HOME(m)), p);
    this.quiet = past[i + 3]!; this.hashA = past[i + 4]!; this.hashB = past[i + 5]!;
  }
  skip() { return false; }

  private seenBefore(times: number) {
    const p = this.past, stop = Math.max(0, this.ply - this.quiet);
    for (let k = this.ply - 2; k >= stop; k -= 2) if (p[k * FIELDS + 4] === this.hashA && p[k * FIELDS + 5] === this.hashB && --times === 0) return true;
    return false;
  }
  drawn() { return this.quiet >= REST || (this.quiet >= 4 && this.seenBefore(1)); }
  stuck() { return 'lost' as const; }
  order(m: number) { return JUMPS(m) ? 10_000 + JUMPS(m) * 100 : 0; }

  /** Our judgement, in hundredths of a man, for the side to move: men, kings, the back row, the centre, who has the move. */
  evaluate() {
    const b = this.board, light = this.count[0]!, dark = this.count[1]!, total = light + dark;
    let score = this.worth;
    // Men left at home stop the other side from crowning, while it still has men to crown.
    if (this.men[1]) score += (b[0x02] === MAN ? 9 : 0) + (b[0x06] === MAN ? 9 : 0) + (b[0x00] === MAN ? 3 : 0) + (b[0x04] === MAN ? 4 : 0);
    if (this.men[0]) score -= (b[0x75] === (MAN | DARK) ? 9 : 0) + (b[0x71] === (MAN | DARK) ? 9 : 0) + (b[0x77] === (MAN | DARK) ? 3 : 0) + (b[0x73] === (MAN | DARK) ? 4 : 0);
    // The side with more pieces gains by swapping them off.
    if (light !== dark) score += (((light - dark) * 240) / total) | 0;
    // "The move": with level pieces and few of them, whoever can force the other to give way.
    else if (total <= 12) {
      let odd = 0;
      for (let c = 0; c < 2; c++) for (let i = c * 12, end = i + this.count[c]!; i < end; i++) odd += (this.list[i]! >> 4) & 1;
      score += (odd & 1) === 1 ? (this.turn ? -8 : 8) : (this.turn ? 8 : -8);
    }
    return this.turn ? -score : score;
  }

  // What the page asks for.
  legal() { return Array.from(this.scratch.slice(0, this.generate(this.scratch, 0, false))).sort((a, b) => a - b); }
  play(m: number) { this.make(m); }
  undo() { this.unmake(); }
  result(): Result | null {
    if (!this.generate(this.scratch, 0, false)) return { winner: (this.turn ^ 1) as Side, reason: this.count[this.turn] ? `${sideName(this.side)} has no move left` : `${sideName(this.side)} has no pieces left` };
    if (this.quiet >= REST) return { winner: null, reason: 'forty moves each without a capture or a man moved' };
    if (this.seenBefore(2)) return { winner: null, reason: 'the same position came up three times' };
    return null;
  }
  at(square: number): Piece | null {
    const p = this.board[square + (square & ~7)]!;
    return p ? { side: (p >> 2) as Side, kind: p & CROWN ? 'crown' : 'man' } : null;
  }
  private walk(m: number) {
    const stops = [wide(HOME(m))], jumps = JUMPS(m);
    for (let j = 0; j < Math.max(1, jumps); j++) stops.push(stops[j]! + DIR(m, j) * (jumps ? 2 : 1));
    return stops;
  }
  path(m: number) { return this.walk(m).map(narrow); }
  promotion() { return null; }
  changes(m: number): Change[] {
    const stops = this.walk(m), out: Change[] = [], p = this.board[stops[0]!]!, end = stops.at(-1)!;
    for (let i = 1; i < stops.length; i++) {
      out.push({ do: 'move', from: narrow(stops[i - 1]!), to: narrow(stops[i]!) });
      if (JUMPS(m)) out.push({ do: 'take', at: narrow((stops[i - 1]! + stops[i]!) >> 1) });
    }
    if (p & MAN && end >> 4 === (p >> 2 ? 0 : 7)) out.push({ do: 'become', at: narrow(end), kind: 'crown' });
    return out;
  }
  alarm() { return null; }
  notation(m: number) {
    const stops = this.walk(m).map(printed);
    if (!JUMPS(m)) return stops.join('-');
    // The stops between are written only when two routes share both ends.
    const same = this.legal().filter((o) => { const w = this.walk(o).map(printed); return w[0] === stops[0] && w.at(-1) === stops.at(-1); });
    return (same.length > 1 ? stops : [stops[0], stops.at(-1)]).join('x');
  }
  idea(m: number) {
    const stops = this.walk(m), name = (s: number) => 'abcdefgh'[s & 7]! + ((s >> 4) + 1), jumps = JUMPS(m);
    return jumps ? `jump from ${name(stops[0]!)} to ${name(stops.at(-1)!)}${jumps > 1 ? `, taking ${jumps}` : ''}` : `move from ${name(stops[0]!)} to ${name(stops[1]!)}`;
  }
  why(from: number, to: number) {
    const p = this.at(from), there = this.at(to);
    if (this.forced()) return 'You must take when you can. The pieces that can are marked.';
    if (there) return 'That square is taken.';
    if (((to >> 3) + to) % 2) return 'Checkers stays on the dark squares.';
    if (p?.kind === 'man' && (this.turn ? to >> 3 >= from >> 3 : to >> 3 <= from >> 3)) return 'Only a king may move backwards.';
    return `A ${p?.kind === 'crown' ? 'king' : 'man'} moves one square along a diagonal.`;
  }
  words(m: number) {
    const stops = this.walk(m), name = (s: number) => 'abcdefgh'[s & 7]! + ((s >> 4) + 1), p = this.board[stops[0]!]!, jumps = JUMPS(m);
    const crowned = p & MAN && stops.at(-1)! >> 4 === (p >> 2 ? 0 : 7) ? ' and is crowned' : '';
    return `${sideName(this.side)} ${p & CROWN ? 'king' : 'man'} from ${name(stops[0]!)} ${jumps ? `jumps to ${stops.slice(1).map(name).join(', then ')}, taking ${jumps}` : `to ${name(stops[1]!)}`}${crowned}`;
  }
}
