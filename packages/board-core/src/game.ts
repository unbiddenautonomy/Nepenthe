/** What the page may know about any of the three games. Nothing here says how a piece looks. */
export type GameId = 'chess' | 'checkers' | 'backgammon';
export type Side = 0 | 1;
export type Kind = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn' | 'man' | 'crown' | 'checker';
export type Piece = { side: Side; kind: Kind };

/** What a move does to the board, in order, for the page to show. Squares are 0 to 63, a1 first. */
export type Change =
  | { do: 'move'; from: number; to: number }
  | { do: 'take'; at: number }
  | { do: 'become'; at: number; kind: Kind };

export type Result = { winner: Side | null; reason: string };

/** Chess and checkers. A move is one whole number, and the same position always lists the same moves in the same order. */
export interface Position {
  readonly id: GameId;
  /** 0 is the light side, 1 the dark side. */
  readonly side: Side;
  readonly ply: number;
  legal(): number[];
  play(move: number): void;
  undo(): void;
  result(): Result | null;
  at(square: number): Piece | null;
  /** The squares a move touches, in order: where it starts, any landing on the way, where it ends. */
  path(move: number): number[];
  changes(move: number): Change[];
  /** The move as written on a score sheet, before it is played. */
  notation(move: number): string;
  /** The move in words, before it is played, for the spoken list. */
  words(move: number): string;
  /** The move as something to do, such as "take the bishop on e5". */
  idea(move: number): string;
  /** Why a piece may not go there, in one short line. */
  why(from: number, to: number): string;
  /** The piece a pawn turns into with this move, or null. */
  promotion(move: number): Kind | null;
  /** A square that is under threat and must be shown, such as a king in check. */
  alarm(): number | null;
  /** Everything that decides what happens next, as text. */
  key(): string;
}

export const squareName = (s: number) => 'abcdefgh'[s & 7]! + ((s >> 3) + 1);
export const sideName = (s: Side) => (s ? 'dark' : 'light');
