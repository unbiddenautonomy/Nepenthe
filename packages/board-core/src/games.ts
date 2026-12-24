import { Backgammon } from './backgammon.ts';
import { Checkers } from './checkers.ts';
import { Chess } from './chess.ts';
import type { GameId, Result, Side } from './game.ts';
export type { GameId, Side } from './game.ts';

/** What all three games share: enough to replay any of them. */
export interface Table {
  readonly id: GameId;
  readonly side: Side;
  readonly ply: number;
  legal(): number[];
  play(move: number): void;
  undo(): void;
  result(): Result | null;
  notation(move: number): string;
  words(move: number): string;
  key(): string;
  setRoll?(turn: number, a: number, b: number): void;
}
/** A new game at its first move. Only backgammon needs the seed to begin. */
export const open = (id: GameId, seed: number): Table => (id === 'chess' ? new Chess() : id === 'checkers' ? new Checkers() : new Backgammon(seed));
