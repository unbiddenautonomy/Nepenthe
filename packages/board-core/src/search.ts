/**
 * One search for every game that can list its moves and judge a position.
 * It stops at a number of positions, never at a time, so a phone and a laptop choose the same move.
 */
import { rng } from './rng.ts';

export interface Searchable {
  /** Shortcuts that are safe in this game. Skipping a turn is wrong in checkers, where having to move often loses. */
  readonly shortcuts: { skipTurn: boolean; trimLate: boolean; extendForced: boolean };
  readonly ply: number;
  hashA: number;
  hashB: number;
  settle(): void;
  generate(out: Int32Array, at: number, takesOnly: boolean): number;
  order(move: number): number;
  make(move: number): boolean;
  unmake(): void;
  skip(): boolean;
  evaluate(): number;
  /** The side to move has no free choice (a check, or a jump that must be taken), so it cannot be judged as it stands. */
  forced(): boolean;
  drawn(): boolean;
  /** What it means to have no move at all. */
  stuck(): 'lost' | 'drawn';
}

export type Level = { name: string; positions: number; within: number };
const BEGINNER = { name: 'Beginner', positions: 500, within: 100 }, EASY = { name: 'Easy', positions: 2_000, within: 60 }, CASUAL = { name: 'Casual', positions: 5_000, within: 33 };
const CLUB = { name: 'Club', positions: 50_000, within: 0 }, STRONG = { name: 'Strong', positions: 400_000, within: 0 };
/** Easiest first. A saved game keeps its level as a place in this list. */
export const LEVELS: Record<'chess' | 'checkers', Level[]> = { chess: [BEGINNER, EASY, CASUAL, CLUB, STRONG], checkers: [BEGINNER, CASUAL, CLUB, STRONG] };

export const MATE = 30_000;
const NEAR_MATE = MATE - 500, INFINITE = 31_000, DEEPEST = 60, STRIDE = 256;
const EXACT = 1, MOST = 2, LEAST = 3;

/** One branch the search looked at. Scores are for the side the search plays, in hundredths of a pawn. */
export type Branch = {
  move: number;
  score: number;
  /** `most`: no better than this. `least`: at least this. */
  bound: 'exact' | 'most' | 'least';
  positions: number;
  /** Why it was not followed all the way. */
  why?: 'spoiled' | 'skipped' | 'shorter';
  replies: Branch[];
  /** Replies never looked at, because the last one listed was already enough. */
  unseen: number;
};
export type Step = { depth: number; positions: number; score: number; line: number[] };
export type Thought = { move: number; score: number; positions: number; depth: number; line: number[]; steps: Step[]; tree: Branch[] };

const SIZE = 1 << 18;
const seenKey = new Int32Array(SIZE), seenMove = new Int32Array(SIZE), seenInfo = new Int32Array(SIZE);

export function search(pos: Searchable, level: Level, seed: number, onStep?: (s: Step) => void): Thought {
  seenKey.fill(0); seenMove.fill(0); seenInfo.fill(0);
  pos.settle();
  const { skipTurn, trimLate, extendForced } = pos.shortcuts;
  const moves = new Int32Array((DEEPEST + 4) * STRIDE), worth = new Int32Array((DEEPEST + 4) * STRIDE);
  const line = new Int32Array((DEEPEST + 2) * (DEEPEST + 2)), lineEnd = new Int32Array(DEEPEST + 4);
  const answers = new Int32Array((DEEPEST + 4) * 2), habit = new Int32Array(1 << 14);
  const key = (m: number) => m & 16383;
  let count = 0, stop = false, spot: Branch | null = null;

  /** Counts one more position, or stops the search when none are left. */
  const full = () => { if (count >= level.positions) stop = true; else count++; return stop; };
  const keepLine = (ply: number, m: number) => {
    const w = DEEPEST + 2, from = (ply + 1) * w, to = ply * w;
    line[to + ply] = m;
    for (let i = ply + 1; i < lineEnd[ply + 1]!; i++) line[to + i] = line[from + i]!;
    lineEnd[ply] = Math.max(ply + 1, lineEnd[ply + 1]!);
  };
  /** Brings the most promising move left to the front. */
  const best = (i: number, end: number) => {
    let at = i;
    for (let k = i + 1; k < end; k++) if (worth[k]! > worth[at]!) at = k;
    const m = moves[at]!;
    moves[at] = moves[i]!; worth[at] = worth[i]!; moves[i] = m;
    return m;
  };
  const list = (ply: number, takesOnly: boolean, first: number) => {
    const at = ply * STRIDE, end = pos.generate(moves, at, takesOnly);
    for (let i = at; i < end; i++) {
      const m = moves[i]!, o = pos.order(m);
      worth[i] = m === first ? 1 << 30 : o || (m === answers[ply * 2] ? 9_000 : m === answers[ply * 2 + 1] ? 8_999 : Math.min(8_000, habit[key(m)]!));
    }
    return end;
  };

  /** Follows captures, and anything forced, until the board is quiet enough to judge. */
  const quiet = (alpha: number, beta: number, ply: number): number => {
    lineEnd[ply] = ply;
    const forced = pos.forced();
    let top = -INFINITE;
    if (!forced || ply >= DEEPEST) {
      top = pos.evaluate();
      if (top >= beta || ply >= DEEPEST) return top;
      if (top > alpha) alpha = top;
    }
    let any = false;
    for (let i = ply * STRIDE, end = list(ply, !forced, 0); i < end; i++) {
      const m = best(i, end);
      if (!pos.make(m)) continue;
      any = true;
      const s = full() || pos.drawn() ? 0 : -quiet(-beta, -alpha, ply + 1);
      pos.unmake();
      if (stop) return 0;
      if (s > top) { top = s; if (s > alpha) { alpha = s; keepLine(ply, m); if (s >= beta) break; } }
    }
    return forced && !any ? (pos.stuck() === 'lost' ? ply - MATE : 0) : top;
  };

  const look = (depth: number, alpha: number, beta: number, ply: number, maySkip: boolean): number => {
    lineEnd[ply] = ply;
    if (pos.drawn()) return 0;
    const forced = pos.forced();
    if (forced && extendForced) depth++;
    if (depth <= 0 || ply >= DEEPEST) return quiet(alpha, beta, ply);
    const slot = pos.hashA & (SIZE - 1), known = seenKey[slot] === pos.hashB && seenInfo[slot] !== 0;
    if (known && ply > 1 && ((seenInfo[slot]! >> 2) & 63) >= depth) {
      const bound = seenInfo[slot]! & 3;
      let s = seenInfo[slot]! >> 16;
      if (s > NEAR_MATE) s -= ply; else if (s < -NEAR_MATE) s += ply;
      if (bound === EXACT || (bound === LEAST && s >= beta) || (bound === MOST && s <= alpha)) return s;
    }
    const note = ply === 1 ? spot : null;
    if (note) { note.replies = []; note.unseen = 0; delete note.why; }
    if (skipTurn && maySkip && !forced && depth >= 3 && beta - alpha === 1 && beta < NEAR_MATE && pos.evaluate() >= beta && pos.skip()) {
      const s = full() ? 0 : -look(depth - 3 - (depth > 6 ? 1 : 0), -beta, -beta + 1, ply + 1, false);
      pos.unmake();
      if (stop) return 0;
      if (s >= beta) { if (note) note.why = 'skipped'; return s > NEAR_MATE ? beta : s; }
    }
    const start = alpha, at = ply * STRIDE, end = list(ply, false, known ? seenMove[slot]! : 0);
    let top = -INFINITE, chosen = 0, tried = 0;
    for (let i = at; i < end; i++) {
      const m = best(i, end), plain = worth[i]! <= 8_000 && !pos.order(m);
      if (!pos.make(m)) continue;
      tried++;
      if (full()) { pos.unmake(); return 0; }
      const before = count;
      const less = trimLate && depth >= 3 && tried > 4 && plain && !forced && !pos.forced() ? (tried > 12 && depth > 4 ? 2 : 1) : 0;
      let s = tried === 1 ? -look(depth - 1, -beta, -alpha, ply + 1, true) : -look(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
      let whole = !less;
      if (tried > 1 && !stop && s > alpha && less) { s = -look(depth - 1, -alpha - 1, -alpha, ply + 1, true); whole = true; }
      if (tried > 1 && !stop && s > alpha && s < beta) s = -look(depth - 1, -beta, -alpha, ply + 1, true);
      pos.unmake();
      if (stop) return 0;
      if (note) note.replies.push({ move: m, score: -s, bound: s >= beta ? 'most' : s <= alpha ? 'least' : 'exact', positions: count - before + 1, replies: [], unseen: 0, ...(whole ? {} : { why: 'shorter' as const }) });
      if (s > top) {
        top = s; chosen = m;
        if (s > alpha) {
          alpha = s; keepLine(ply, m);
          if (s >= beta) {
            if (!pos.order(m)) {
              if (answers[ply * 2] !== m) { answers[ply * 2 + 1] = answers[ply * 2]!; answers[ply * 2] = m; }
              habit[key(m)] = habit[key(m)]! + depth * depth;
            }
            if (note) for (let k = i + 1; k < end; k++) if (pos.make(moves[k]!)) { pos.unmake(); note.unseen++; }
            break;
          }
        }
      }
    }
    if (!tried) return pos.stuck() === 'lost' ? ply - MATE : 0;
    const save = top > NEAR_MATE ? top + ply : top < -NEAR_MATE ? top - ply : top;
    seenKey[slot] = pos.hashB; seenMove[slot] = chosen;
    seenInfo[slot] = (save << 16) | (Math.min(63, depth) << 2) | (top >= beta ? LEAST : top > start ? EXACT : MOST);
    return top;
  };

  // The first moves. Easier levels need a true score for every move near the best, so their window is wider.
  const end = list(0, false, 0);
  let roots: Branch[] = [];
  for (let i = 0; i < end; i++) { const m = best(i, end); if (pos.make(m)) { pos.unmake(); roots.push({ move: m, score: 0, bound: 'exact', positions: 0, replies: [], unseen: 0 }); } }
  if (!roots.length) throw new Error('there is no move to search');
  const steps: Step[] = [];
  let tree = roots, chosen = roots[0]!, chosenLine = [chosen.move];
  for (let depth = 1; depth <= 40 && !stop; depth++) {
    const round: Branch[] = [];
    let top = -INFINITE;
    for (const old of roots) {
      const b: Branch = { move: old.move, score: 0, bound: 'exact', positions: 0, replies: [], unseen: 0 }, before = count;
      pos.make(b.move);
      if (full()) { pos.unmake(); break; }
      spot = b;
      const floor = top === -INFINITE ? -INFINITE : top - level.within - (level.within ? 1 : 0);
      let s: number;
      if (!round.length || level.within) s = -look(depth - 1, -INFINITE, -floor, 1, true);
      else { s = -look(depth - 1, -floor - 1, -floor, 1, true); if (!stop && s > floor) s = -look(depth - 1, -INFINITE, -floor, 1, true); }
      pos.unmake();
      if (stop) break;
      b.score = s; b.positions = count - before; b.bound = s <= floor && round.length ? 'most' : 'exact';
      round.push(b);
      if (s > top) {
        top = s; chosen = b;
        keepLine(0, b.move);
        chosenLine = Array.from(line.slice(0, lineEnd[0]!));
      }
    }
    spot = null;
    // A round cut short still counts when it has judged the old favourite first: a new favourite had to beat it.
    if (round.length) {
      const done = round.length === roots.length;
      if (done || round.length > 1) { const s: Step = { depth, positions: count, score: chosen.score, line: chosenLine }; steps.push(s); onStep?.(s); }
      if (done) { tree = round.sort((a, b) => b.score - a.score || (a === chosen ? -1 : b === chosen ? 1 : 0)); roots = tree; }
      else if (!steps.length) { chosen = round[0]!; steps.push({ depth, positions: count, score: chosen.score, line: [chosen.move] }); }
      else tree = [chosen, ...tree.filter((b) => b.move !== chosen.move)];
    }
    if (roots.length === 1 && depth >= 6) break;
    if (Math.abs(top) > NEAR_MATE && !stop && MATE - Math.abs(top) <= depth) break;
  }
  if (!steps.length) steps.push({ depth: 0, positions: count, score: chosen.score, line: chosenLine });
  if (level.within) {
    const near = tree.filter((b) => b.bound === 'exact' && b.score >= tree[0]!.score - level.within);
    if (near.length > 1) {
      const pick = near[rng(seed, 'pick', pos.ply, pos.hashA, pos.hashB).below(near.length)]!;
      if (pick !== tree[0]) { chosen = pick; chosenLine = [pick.move, ...(pick.replies.reduce<Branch | null>((a, r) => (!a || r.score < a.score ? r : a), null) ? [pick.replies.reduce((a, r) => (r.score < a.score ? r : a)).move] : [])]; }
    }
  }
  return { move: chosen.move, score: chosen.score, positions: count, depth: steps.at(-1)!.depth, line: chosenLine, steps, tree: tree.slice(0, 5) };
}

/** "Mate in 3", or a number of pawns with its sign. */
export function scoreText(score: number) {
  if (Math.abs(score) > NEAR_MATE) return `${score < 0 ? '-' : ''}#${Math.ceil((MATE - Math.abs(score)) / 2)}`;
  const size = (Math.abs(score) / 100).toFixed(1);
  return `${size === '0.0' ? '' : score > 0 ? '+' : '\u2212'}${size}`;
}
/** Chance-like share for the bar, 0 to 100, for the side the score speaks for. Whole-number steps only. */
export function balance(score: number) {
  const s = Math.max(-1000, Math.min(1000, score));
  return Math.round(50 + (50 * s) / (Math.abs(s) + 300) * 1.3);
}
