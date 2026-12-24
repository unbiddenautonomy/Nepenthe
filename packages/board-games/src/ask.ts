/** What the page may ask the Worker, and what it answers. The Worker never gets the game's number in backgammon, nor a coming roll. */
import type { Roll, Side } from '@nepenthe/board-core';
import type { Ranked, Step, Thought } from '@nepenthe/board-core';

export type Turn = { board: Int8Array; side: Side; roll: Roll; after: Int8Array };
/** What one turn of backgammon did to the light side's chance, and how lucky its roll was for the side that threw it. */
export type Fortune = { light: number; luck: number };
export type Ask =
  | { do: 'think'; game: 'chess' | 'checkers'; moves: number[]; level: number; seed: number }
  | { do: 'play'; board: Int8Array; side: Side; roll: Roll; stop: number }
  | { do: 'all'; board: Int8Array; side: Side; roll: Roll }
  | { do: 'fortune'; turns: Turn[] };
export type Answer = { think: Thought; play: Ranked[]; all: Ranked[][]; fortune: Fortune[] };
export type Told = { id: number; step: Step } | { id: number; done: Answer[keyof Answer] } | { id: number; failed: string };
/** The three amounts of practice on the dial, in games. */
export const PRACTICE = [100, 10_000, 300_000];
