/**
 * Chess: all the rules, and our own judgement of a position. No screen and no search in here.
 * Squares inside are 16 to a row, so a step off the board is caught by one test: `s & 0x88`.
 */
import { hashText, rng } from './rng.ts';
import { sideName, squareName, type Change, type Kind, type Piece, type Position, type Result, type Side } from './game.ts';
import type { Searchable } from './search.ts';

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, DARK = 8;
const KINDS: Kind[] = ['pawn', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const LETTERS = ' PNBRQK';
const DOUBLE = 1, PASSANT = 2, CASTLE = 3;
// A move: from (7 bits), to (7), taken piece (4), promoted piece type (3), flag (2).
const FROM = (m: number) => m & 127, TO = (m: number) => (m >> 7) & 127, TAKEN = (m: number) => (m >> 14) & 15, MADE = (m: number) => (m >> 18) & 7, FLAG = (m: number) => (m >> 21) & 3;
const wide = (s: number) => s + (s & ~7), narrow = (s: number) => (s + (s & 7)) >> 1;

const ROOK = [1, -1, 16, -16], BISHOP = [15, 17, -15, -17], ROYAL = [...ROOK, ...BISHOP], KNIGHT = [14, 18, 31, 33, -14, -18, -31, -33];
const SLIDE = [[], [], [], BISHOP, ROOK, ROYAL, []];

// Castling rights: 1 light king side, 2 light queen side, 4 dark king side, 8 dark queen side.
const KEEP = new Uint8Array(128).fill(15);
KEEP[0x04] = 12; KEEP[0x07] = 14; KEEP[0x00] = 13; KEEP[0x74] = 3; KEEP[0x77] = 11; KEEP[0x70] = 7;

const draw = rng(20261224, 'chess-hash');
const words32 = (n: number) => Int32Array.from({ length: n }, () => draw.next() | 0);
const PIECE_A = words32(2048), PIECE_B = words32(2048), RIGHTS_A = words32(16), RIGHTS_B = words32(16), EP_A = words32(8), EP_B = words32(8);
const TURN_A = draw.next() | 0, TURN_B = draw.next() | 0;

/** Worth of each piece, in hundredths of a pawn: in the middle of the game, then at its end. */
export const WORTH = [[0, 100, 325, 335, 500, 975, 0], [0, 120, 310, 325, 540, 960, 0]] as const;
const PHASE = [0, 0, 1, 1, 2, 4, 0];

/** Piece placement, from the light side's point of view, written as rules instead of 768 typed numbers. */
function placement(type: number, square: number): [number, number] {
  const file = square & 7, rank = square >> 4;
  const middle = 3 - Math.max(file < 4 ? 3 - file : file - 4, rank < 4 ? 3 - rank : rank - 4); // 0 at the rim, 3 in the centre
  const inFile = 3 - (file < 4 ? 3 - file : file - 4);
  switch (type) {
    case P: {
      const centre = (file === 3 || file === 4) ? [0, -18, 4, 24, 30, 34, 40, 0][rank]! : (file === 2 || file === 5) ? [0, 0, 2, 10, 14, 22, 30, 0][rank]! : [0, 4, 2, 0, 6, 14, 24, 0][rank]!;
      return [centre, [0, 0, 4, 12, 26, 48, 80, 0][rank]!];
    }
    case N: return [middle * 16 - 34 + (rank === 0 ? -8 : 0) + (rank >= 4 && rank <= 5 ? 8 : 0), middle * 12 - 24];
    case B: return [middle * 7 - 10 + (rank === 0 ? -10 : 0) + ((file === 1 || file === 6) && rank === 1 ? 12 : 0), middle * 6 - 8];
    case R: return [(rank === 6 ? 18 : 0) + inFile * 3 - 4 + (rank === 7 ? 8 : 0), rank >= 6 ? 14 : 0];
    case Q: return [middle * 3 - 4 + (rank === 0 ? -2 : 0), middle * 9 - 12];
    default: return [rank === 0 ? [22, 34, 12, -8, 0, -4, 38, 24][file]! : rank === 1 ? -18 - inFile * 6 : -40 - rank * 8, middle * 16 - 26];
  }
}
const MG = new Int32Array(2048), EG = new Int32Array(2048);
for (let type = P; type <= K; type++) for (let s = 0; s < 128; s++) if (!(s & 0x88)) {
  const [mg, eg] = placement(type, s);
  MG[(type << 7) | s] = WORTH[0][type]! + mg; EG[(type << 7) | s] = WORTH[1][type]! + eg;
  MG[((type | DARK) << 7) | (s ^ 0x70)] = -WORTH[0][type]! - mg; EG[((type | DARK) << 7) | (s ^ 0x70)] = -WORTH[1][type]! - eg;
}
const PASSED = [0, 6, 12, 26, 52, 92, 140, 0];

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FIELDS = 6; // kept for each ply: move, rights, en passant square, quiet count, both hashes

export class Chess implements Position, Searchable {
  readonly id = 'chess';
  readonly shortcuts = { skipTurn: true, trimLate: true, extendForced: true };
  board = new Int8Array(128);
  turn = 0;
  ply = 0;
  hashA = 0;
  hashB = 0;
  private rights = 0;
  private ep = -1;
  private quiet = 0;
  private king = [0, 0];
  private list = new Uint8Array(32);
  private count = [0, 0];
  private slot = new Uint8Array(128);
  private mg = 0;
  private eg = 0;
  private phase = 0;
  private past = new Int32Array(FIELDS * 512);
  private scratch = new Int32Array(256);
  private files = new Int32Array(20);

  constructor(fen = START) {
    const [rows = '', turn, rights = '-', ep = '-', quiet = '0'] = fen.split(' ');
    rows.split('/').forEach((row, i) => {
      let s = (7 - i) * 16;
      for (const c of row) {
        if (c >= '1' && c <= '8') { s += +c; continue; }
        const type = LETTERS.indexOf(c.toUpperCase());
        this.put(s++, c === c.toUpperCase() ? type : type | DARK);
      }
    });
    this.turn = turn === 'b' ? 1 : 0;
    if (this.turn) { this.hashA ^= TURN_A; this.hashB ^= TURN_B; }
    for (const c of rights) this.rights |= { K: 1, Q: 2, k: 4, q: 8 }[c] ?? 0;
    this.hashA ^= RIGHTS_A[this.rights]!; this.hashB ^= RIGHTS_B[this.rights]!;
    this.quiet = +quiet;
    if (ep !== '-') this.offerPassant((ep.charCodeAt(0) - 97) + (+ep[1]! - 1) * 16);
  }

  get side(): Side { return this.turn as Side; }

  fen() {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = '', gap = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 16 + f]!;
        if (!p) { gap++; continue; }
        if (gap) { row += gap; gap = 0; }
        row += p & DARK ? LETTERS[p & 7]!.toLowerCase() : LETTERS[p];
      }
      rows.push(row + (gap || ''));
    }
    const rights = ['K', 'Q', 'k', 'q'].filter((_, i) => this.rights & (1 << i)).join('') || '-';
    return `${rows.join('/')} ${this.turn ? 'b' : 'w'} ${rights} ${this.ep < 0 ? '-' : squareName(narrow(this.ep))} ${this.quiet} ${(this.ply >> 1) + 1}`;
  }
  key() { return this.fen().split(' ').slice(0, 5).join(' '); }

  private put(s: number, p: number) {
    const c = p >> 3, i = (p << 7) | s, at = c * 16 + this.count[c]!++;
    this.board[s] = p; this.list[at] = s; this.slot[s] = at;
    if ((p & 7) === K) this.king[c] = s;
    this.mg += MG[i]!; this.eg += EG[i]!; this.phase += PHASE[p & 7]!;
    this.hashA ^= PIECE_A[i]!; this.hashB ^= PIECE_B[i]!;
  }
  private lift(s: number) {
    const p = this.board[s]!, c = p >> 3, i = (p << 7) | s, at = this.slot[s]!, last = this.list[c * 16 + --this.count[c]!]!;
    this.board[s] = 0; this.list[at] = last; this.slot[last] = at;
    this.mg -= MG[i]!; this.eg -= EG[i]!; this.phase -= PHASE[p & 7]!;
    this.hashA ^= PIECE_A[i]!; this.hashB ^= PIECE_B[i]!;
  }
  private slide(from: number, to: number) {
    const p = this.board[from]!, i = (p << 7) | from, j = (p << 7) | to, at = this.slot[from]!;
    this.board[from] = 0; this.board[to] = p; this.list[at] = to; this.slot[to] = at;
    if ((p & 7) === K) this.king[p >> 3] = to;
    this.mg += MG[j]! - MG[i]!; this.eg += EG[j]! - EG[i]!;
    this.hashA ^= PIECE_A[i]! ^ PIECE_A[j]!; this.hashB ^= PIECE_B[i]! ^ PIECE_B[j]!;
  }

  /** Is this square attacked by that side (0 light, 1 dark)? */
  private attacked(s: number, by: number) {
    const b = this.board, d = by << 3, back = by ? 16 : -16;
    if (!((s + back - 1) & 0x88) && b[s + back - 1] === (P | d)) return true;
    if (!((s + back + 1) & 0x88) && b[s + back + 1] === (P | d)) return true;
    for (let i = 0; i < 8; i++) { const t = s + KNIGHT[i]!; if (!(t & 0x88) && b[t] === (N | d)) return true; }
    for (let i = 0; i < 8; i++) {
      const step = ROYAL[i]!, straight = i < 4 ? R : B;
      let t = s + step;
      if (!(t & 0x88) && b[t] === (K | d)) return true;
      while (!(t & 0x88)) {
        const p = b[t]!;
        if (p) { if (p === (straight | d) || p === (Q | d)) return true; break; }
        t += step;
      }
    }
    return false;
  }
  inCheck() { return this.attacked(this.king[this.turn]!, this.turn ^ 1); }
  forced() { return this.inCheck(); }

  /** Every move the pieces could make, some of which may leave the king in check. `make` refuses those. */
  generate(out: Int32Array, n: number, takesOnly: boolean): number {
    const b = this.board, us = this.turn, d = us << 3, up = us ? -16 : 16, home = us ? 6 : 1, last = us ? 0 : 7;
    const end = us * 16 + this.count[us]!;
    for (let i = us * 16; i < end; i++) {
      const from = this.list[i]!, type = b[from]! & 7;
      if (type === P) {
        const one = from + up;
        if (!b[one]) {
          if (one >> 4 === last) { n = promote(out, n, from | (one << 7)); }
          else if (!takesOnly) {
            out[n++] = from | (one << 7);
            if (from >> 4 === home && !b[one + up]) out[n++] = from | ((one + up) << 7) | (DOUBLE << 21);
          }
        }
        for (let side = -1; side <= 1; side += 2) {
          const to = one + side;
          if (to & 0x88) continue;
          const p = b[to]!;
          if (p && (p >> 3) !== us) { const m = from | (to << 7) | (p << 14); if (to >> 4 === last) n = promote(out, n, m); else out[n++] = m; }
          else if (to === this.ep) out[n++] = from | (to << 7) | ((P | (d ^ 8)) << 14) | (PASSANT << 21);
        }
      } else if (type === N || type === K) {
        const steps = type === N ? KNIGHT : ROYAL;
        for (let k = 0; k < 8; k++) {
          const to = from + steps[k]!;
          if (to & 0x88) continue;
          const p = b[to]!;
          if (p ? (p >> 3) !== us : !takesOnly) out[n++] = from | (to << 7) | (p << 14);
        }
        if (type === K && !takesOnly && (this.rights >> (us * 2)) & 3) n = this.castles(out, n, from);
      } else {
        const steps = SLIDE[type]!;
        for (let k = 0; k < steps.length; k++) {
          const step = steps[k]!;
          for (let to = from + step; !(to & 0x88); to += step) {
            const p = b[to]!;
            if (p) { if ((p >> 3) !== us) out[n++] = from | (to << 7) | (p << 14); break; }
            if (!takesOnly) out[n++] = from | (to << 7);
          }
        }
      }
    }
    return n;
  }
  private castles(out: Int32Array, n: number, from: number) {
    const b = this.board, them = this.turn ^ 1, may = this.rights >> (this.turn * 2);
    if (this.attacked(from, them)) return n;
    if (may & 1 && !b[from + 1] && !b[from + 2] && !this.attacked(from + 1, them)) out[n++] = from | ((from + 2) << 7) | (CASTLE << 21);
    if (may & 2 && !b[from - 1] && !b[from - 2] && !b[from - 3] && !this.attacked(from - 1, them)) out[n++] = from | ((from - 2) << 7) | (CASTLE << 21);
    return n;
  }

  private remember(move: number) {
    if ((this.ply + 1) * FIELDS > this.past.length) { const more = new Int32Array(this.past.length * 2); more.set(this.past); this.past = more; }
    const p = this.past, i = this.ply++ * FIELDS;
    p[i] = move; p[i + 1] = this.rights; p[i + 2] = this.ep; p[i + 3] = this.quiet; p[i + 4] = this.hashA; p[i + 5] = this.hashB;
    this.turn ^= 1;
    this.hashA ^= TURN_A; this.hashB ^= TURN_B;
    if (this.ep >= 0) { this.hashA ^= EP_A[this.ep & 7]!; this.hashB ^= EP_B[this.ep & 7]!; this.ep = -1; }
  }
  /** Plays a generated move. Returns false, with nothing changed, when it leaves the king in check. */
  make(m: number): boolean {
    const from = FROM(m), to = TO(m), taken = TAKEN(m), made = MADE(m), flag = FLAG(m), us = this.turn;
    this.remember(m);
    this.quiet = taken || (this.board[from]! & 7) === P ? 0 : this.quiet + 1;
    if (taken) this.lift(flag === PASSANT ? to + (us ? 16 : -16) : to);
    if (made) { this.lift(from); this.put(to, made | (us << 3)); } else this.slide(from, to);
    if (flag === CASTLE) { if (to > from) this.slide(to + 1, to - 1); else this.slide(to - 2, to + 1); }
    const rights = this.rights & KEEP[from]! & KEEP[to]!;
    if (rights !== this.rights) {
      this.hashA ^= RIGHTS_A[this.rights]! ^ RIGHTS_A[rights]!; this.hashB ^= RIGHTS_B[this.rights]! ^ RIGHTS_B[rights]!;
      this.rights = rights;
    }
    if (this.attacked(this.king[us]!, us ^ 1)) { this.unmake(); return false; }
    if (flag === DOUBLE) this.offerPassant((from + to) >> 1);
    return true;
  }
  /** En passant counts only when it can really be played, or two equal positions would look different. */
  private offerPassant(s: number) {
    const b = this.board, us = this.turn, pawn = P | (us << 3), hit = s + (us ? 16 : -16), other = b[hit]!;
    for (let side = -1; side <= 1; side += 2) {
      const from = hit + side;
      if ((from & 0x88) || b[from] !== pawn) continue;
      b[from] = 0; b[hit] = 0; b[s] = pawn;
      const bad = this.attacked(this.king[us]!, us ^ 1);
      b[from] = pawn; b[hit] = other; b[s] = 0;
      if (bad) continue;
      this.ep = s; this.hashA ^= EP_A[s & 7]!; this.hashB ^= EP_B[s & 7]!;
      return;
    }
  }
  unmake() {
    const p = this.past, i = --this.ply * FIELDS, m = p[i]!;
    this.turn ^= 1;
    if (m) {
      const from = FROM(m), to = TO(m), taken = TAKEN(m), flag = FLAG(m), us = this.turn;
      if (flag === CASTLE) { if (to > from) this.slide(to - 1, to + 1); else this.slide(to + 1, to - 2); }
      if (MADE(m)) { this.lift(to); this.put(from, P | (us << 3)); } else this.slide(to, from);
      if (taken) this.put(flag === PASSANT ? to + (us ? 16 : -16) : to, taken);
    }
    this.rights = p[i + 1]!; this.ep = p[i + 2]!; this.quiet = p[i + 3]!; this.hashA = p[i + 4]!; this.hashB = p[i + 5]!;
  }
  /** Skipping a turn: allowed only with a piece besides pawns, since pawn endings can hinge on having to move. */
  skip() {
    const us = this.turn;
    let pieces = 0;
    for (let i = us * 16, end = i + this.count[us]!; i < end; i++) if ((this.board[this.list[i]!]! & 7) !== P) pieces++;
    if (pieces < 2) return false;
    this.remember(0);
    this.quiet++;
    return true;
  }
  /** The search starts from here, so equal positions must be listed alike however the game reached them. */
  settle() {
    this.count = [0, 0];
    for (let s = 0; s < 128; s++) {
      const p = s & 0x88 ? 0 : this.board[s]!;
      if (p) { const c = p >> 3, at = c * 16 + this.count[c]!++; this.list[at] = s; this.slot[s] = at; }
    }
  }

  private seenBefore(times: number) {
    const p = this.past, stop = Math.max(0, this.ply - this.quiet);
    for (let k = this.ply - 2; k >= stop; k -= 2) if (p[k * FIELDS + 4] === this.hashA && p[k * FIELDS + 5] === this.hashB && --times === 0) return true;
    return false;
  }
  /** Too few pieces for either side to mate: bare kings, one minor piece, or bishops all on one colour. */
  private bare() {
    if (this.count[0]! + this.count[1]! > 4 || this.phase > 2) return false;
    let knights = 0, light = 0, dark = 0;
    for (let c = 0; c < 2; c++) for (let i = c * 16, end = i + this.count[c]!; i < end; i++) {
      const s = this.list[i]!, type = this.board[s]! & 7;
      if (type === P || type === R || type === Q) return false;
      if (type === N) knights++;
      if (type === B) if (((s >> 4) + s) & 1) light++; else dark++;
    }
    return knights + light + dark <= 1 || (!knights && (!light || !dark));
  }
  /** A draw as the search sees it: one repeat is enough to know where it leads. */
  drawn() { return this.quiet >= 100 || (this.quiet >= 4 && this.seenBefore(1)) || this.bare(); }
  stuck() { return this.inCheck() ? 'lost' as const : 'drawn' as const; }

  /** How promising a move looks before it is tried. Quiet moves are 0. */
  order(m: number) {
    const taken = TAKEN(m) & 7, made = MADE(m);
    if (!taken && !made) return 0;
    return 10_000 + WORTH[0][taken]! * 8 - WORTH[0][this.board[FROM(m)]! & 7]! + (made ? WORTH[0][made]! * 8 : 0);
  }

  /** Our judgement, in hundredths of a pawn, for the side to move: material, placement, pawns, kings. */
  evaluate() {
    const b = this.board, files = this.files.fill(0);
    let mg = this.mg, eg = this.eg;
    // How many pawns stand on each file. The ends stay empty, so neighbours need no test.
    for (let c = 0; c < 2; c++) for (let i = c * 16, end = i + this.count[c]!; i < end; i++) { const s = this.list[i]!; if ((b[s]! & 7) === P) files[c * 10 + (s & 7) + 1]!++; }
    for (let c = 0; c < 2; c++) {
      const sign = c ? -1 : 1, up = c ? -16 : 16, own = c * 10 + 1, other = (c ^ 1) * 10 + 1, enemy = P | ((c ^ 1) << 3), mine = P | (c << 3);
      let m = 0, e = 0, bishops = 0;
      for (let i = c * 16, end = i + this.count[c]!; i < end; i++) {
        const s = this.list[i]!, type = b[s]! & 7, f = s & 7;
        if (type === P) {
          if (files[own + f]! > 1) { m -= 8; e -= 14; }
          if (!files[own + f - 1] && !files[own + f + 1]) { m -= 14; e -= 12; }
          let passed = true;
          for (let t = s + up; !(t & 0x88); t += up) if (b[t] === enemy || (!((t - 1) & 0x88) && b[t - 1] === enemy) || (!((t + 1) & 0x88) && b[t + 1] === enemy)) { passed = false; break; }
          if (passed) { const r = PASSED[c ? 7 - (s >> 4) : s >> 4]!; m += r >> 1; e += r; if (b[s + up]) e -= r >> 2; }
        } else if (type === B) { if (++bishops === 2) { m += 28; e += 46; } }
        else if (type === R) { if (!files[own + f]) { m += files[other + f] ? 12 : 26; e += 8; } }
        else if (type === K) {
          // A king wants its own pawns in front of it while the big pieces are on.
          for (let k = -1; k <= 1; k++) {
            const t = s + up + k;
            if (f + k < 0 || f + k > 7) continue;
            if (!(t & 0x88) && b[t] === mine) m += 12; else if (!((t + up) & 0x88) && b[t + up] === mine) m += 6;
            if (!files[own + f + k]) m -= files[other + f + k] ? 14 : 24;
          }
        }
      }
      mg += sign * m; eg += sign * e;
    }
    const phase = Math.min(24, this.phase), score = ((mg * phase + eg * (24 - phase)) / 24) | 0;
    return (this.turn ? -score : score) + 8;
  }

  // What the page asks for.
  legal() {
    const n = this.generate(this.scratch, 0, false), moves: number[] = [];
    for (const m of this.scratch.slice(0, n)) if (this.make(m)) { this.unmake(); moves.push(m); }
    return moves.sort((a, b) => a - b);
  }
  play(m: number) { if (!this.make(m)) throw new Error('that move leaves the king in check'); }
  undo() { this.unmake(); }
  result(): Result | null {
    if (!this.legal().length) return this.inCheck() ? { winner: (this.turn ^ 1) as Side, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
    if (this.bare()) return { winner: null, reason: 'too few pieces are left to mate' };
    if (this.quiet >= 100) return { winner: null, reason: 'fifty moves each without a capture or a pawn move' };
    if (this.seenBefore(2)) return { winner: null, reason: 'the same position came up three times' };
    return null;
  }
  at(square: number): Piece | null {
    const p = this.board[wide(square)]!;
    return p ? { side: (p >> 3) as Side, kind: KINDS[p & 7]! } : null;
  }
  path(m: number) { return [narrow(FROM(m)), narrow(TO(m))]; }
  /** The piece a pawn turns into, or null. */
  promotion(m: number): Kind | null { return MADE(m) ? KINDS[MADE(m)]! : null; }
  changes(m: number): Change[] {
    const from = FROM(m), to = TO(m), flag = FLAG(m), out: Change[] = [];
    if (TAKEN(m)) out.push({ do: 'take', at: narrow(flag === PASSANT ? to + (this.turn ? 16 : -16) : to) });
    out.push({ do: 'move', from: narrow(from), to: narrow(to) });
    if (flag === CASTLE) out.push(to > from ? { do: 'move', from: narrow(to + 1), to: narrow(to - 1) } : { do: 'move', from: narrow(to - 2), to: narrow(to + 1) });
    if (MADE(m)) out.push({ do: 'become', at: narrow(to), kind: KINDS[MADE(m)]! });
    return out;
  }
  alarm() { return this.inCheck() ? narrow(this.king[this.turn]!) : null; }
  private ending(m: number) {
    this.make(m);
    const check = this.inCheck(), done = check && !this.legal().length;
    this.unmake();
    return { check, done };
  }
  notation(m: number) {
    const from = FROM(m), to = TO(m), type = this.board[from]! & 7, { check, done } = this.ending(m), end = done ? '#' : check ? '+' : '';
    if (FLAG(m) === CASTLE) return (to > from ? 'O-O' : 'O-O-O') + end;
    const goal = squareName(narrow(to)), home = squareName(narrow(from));
    if (type === P) return (TAKEN(m) ? `${home[0]}x` : '') + goal + (MADE(m) ? `=${LETTERS[MADE(m)]}` : '') + end;
    const twins = this.legal().filter((o) => o !== m && TO(o) === to && this.board[FROM(o)] === this.board[from]).map(FROM);
    const tell = !twins.length ? '' : twins.every((s) => (s & 7) !== (from & 7)) ? home[0] : twins.every((s) => s >> 4 !== from >> 4) ? home[1] : home;
    return LETTERS[type]! + tell + (TAKEN(m) ? 'x' : '') + goal + end;
  }
  /** The move as something to do: "take the bishop on e5". */
  idea(m: number) {
    const from = FROM(m), to = TO(m), taken = TAKEN(m) & 7, goal = squareName(narrow(to));
    if (FLAG(m) === CASTLE) return `castle ${to > from ? 'king side' : 'queen side'}`;
    const made = MADE(m) ? ` and make a ${KINDS[MADE(m)]}` : '';
    return (taken ? `take the ${KINDS[taken]} on ${goal} with the ${KINDS[this.board[from]! & 7]}` : `move the ${KINDS[this.board[from]! & 7]} to ${goal}`) + made;
  }
  /** Why a piece may not go there, in one short line. */
  why(from: number, to: number) {
    const p = this.board[wide(from)]!, there = this.board[wide(to)]!, name = KINDS[p & 7]!, n = this.generate(this.scratch, 0, false);
    if (!p) return 'There is no piece there.';
    for (const m of this.scratch.slice(0, n)) if (FROM(m) === wide(from) && TO(m) === wide(to)) return this.inCheck() ? 'Your king is in check, and this does not stop it.' : 'That would leave your king in check.';
    if (there && there >> 3 === this.turn) return 'Your own piece is standing there.';
    if ((p & 7) === K && Math.abs(from - to) === 2 && from >> 3 === to >> 3) return 'You cannot castle now.';
    return `A ${name} cannot make that move.`;
  }
  words(m: number) {
    const from = FROM(m), to = TO(m), { check, done } = this.ending(m), taken = TAKEN(m) & 7;
    let text = `${sideName(this.side)} ${KINDS[this.board[from]! & 7]}`;
    if (FLAG(m) === CASTLE) text = `${sideName(this.side)} castles ${to > from ? 'king side' : 'queen side'}`;
    else text += taken ? ` takes ${KINDS[taken]} on ${squareName(narrow(to))}` : ` from ${squareName(narrow(from))} to ${squareName(narrow(to))}`;
    if (MADE(m)) text += ` and becomes a ${KINDS[MADE(m)]}`;
    return text + (done ? ', checkmate' : check ? ', check' : '');
  }
}

function promote(out: Int32Array, n: number, m: number) {
  out[n++] = m | (Q << 18); out[n++] = m | (R << 18); out[n++] = m | (B << 18); out[n++] = m | (N << 18);
  return n;
}
/** Marks the judgement in use, so saved results can tell when it changed. */
export const CHESS_JUDGEMENT = hashText(MG.join() + EG.join() + PASSED.join());
