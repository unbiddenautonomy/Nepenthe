/**
 * A whole game as a short piece of text for a link. Each move is stored as its place in the list of legal moves,
 * in as few bits as that list needs, so a link can only ever hold moves that were allowed.
 */
import { open, type GameId, type Side } from './games.ts';
import { PRACTICE } from './net.ts';
import { LEVELS } from './search.ts';

/** Raise this when a rule, a move order or a random stream changes, since old links would then replay differently. */
export const RULES = 2;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const GAMES: GameId[] = ['chess', 'checkers', 'backgammon'];
const LEVEL_COUNT: Record<GameId, number> = { chess: LEVELS.chess.length, checkers: LEVELS.checkers.length, backgammon: PRACTICE.length };

/** `you` is the side the visitor plays, or `both` when two people share the board. Rolls that came from real dice are kept by turn. */
export type Saved = { game: GameId; seed: number; level: number; you: Side | 'both'; moves: number[]; rolls?: [turn: number, a: number, b: number][] };
export class LinkError extends Error {}

const bitsFor = (n: number) => 32 - Math.clz32(n - 1);
class Writer {
  text = ''; private hold = 0; private held = 0;
  put(v: number, bits: number) {
    for (let i = bits - 1; i >= 0; i--) { this.hold = (this.hold << 1) | ((v >>> i) & 1); if (++this.held === 6) { this.text += ALPHABET[this.hold]; this.hold = 0; this.held = 0; } }
  }
  done() { while (this.held) this.put(0, 1); return this.text; }
}
class Reader {
  private text: string; private at = 0;
  constructor(text: string) { this.text = text; }
  get(bits: number) {
    let v = 0;
    for (let i = 0; i < bits; i++, this.at++) {
      const c = ALPHABET.indexOf(this.text[(this.at / 6) | 0] ?? ' ');
      if (c < 0) throw new LinkError('This link is cut short or has been changed.');
      v = (v << 1) | ((c >> (5 - (this.at % 6))) & 1);
    }
    return v >>> 0;
  }
}

export function toLink(g: Saved) {
  const w = new Writer(), table = open(g.game, g.seed);
  w.put(RULES, 6); w.put(GAMES.indexOf(g.game), 2); w.put(g.level, 3); w.put(g.you === 'both' ? 2 : g.you, 2); w.put(g.seed >>> 0, 32); w.put(g.moves.length, 12);
  w.put(g.rolls?.length ?? 0, 6);
  for (const [turn, a, b] of g.rolls ?? []) { w.put(turn, 12); w.put(a - 1, 3); w.put(b - 1, 3); table.setRoll?.(turn, a, b); }
  for (const m of g.moves) {
    const moves = table.legal(), i = moves.indexOf(m);
    if (i < 0) throw new LinkError('A move in this game is not allowed.');
    w.put(i, bitsFor(moves.length));
    table.play(m);
  }
  return w.done();
}
export function fromLink(text: string): Saved {
  const r = new Reader(text), rules = r.get(6);
  if (rules !== RULES) throw new LinkError('This link was made by a different version of the games, so it cannot be replayed exactly.');
  const game = GAMES[r.get(2)], level = r.get(3), you = ([0, 1, 'both'] as const)[r.get(2)], seed = r.get(32), length = r.get(12);
  if (!game || you === undefined || level >= LEVEL_COUNT[game]) throw new LinkError('This link is not one of ours.');
  const table = open(game, seed), rolls: [number, number, number][] = [], moves: number[] = [];
  for (let n = r.get(6); n > 0; n--) {
    const roll: [number, number, number] = [r.get(12), r.get(3) + 1, r.get(3) + 1];
    if (roll[1] > 6 || roll[2] > 6 || !table.setRoll) throw new LinkError('This link holds a roll no dice can make.');
    table.setRoll(...roll); rolls.push(roll);
  }
  for (let i = 0; i < length; i++) {
    const list = table.result() ? [] : table.legal(), m = list[r.get(bitsFor(Math.max(1, list.length)))];
    if (m === undefined) throw new LinkError('This link is cut short or has been changed.');
    table.play(m); moves.push(m);
  }
  return { game, level, you, seed, moves, ...(rolls.length ? { rolls } : {}) };
}
