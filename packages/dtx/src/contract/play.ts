import type { Paise, Time } from './feed.ts';

/** A scene as it is told of before it is played. Nothing here says what will happen in it. */
export interface SceneBrief {
  id: string; title: string; family: string; role: string;
  /** What it teaches, in a sentence. */
  teaches: string;
  /** About how long it takes, in real minutes. */
  minutes: number;
  /** How many different days it can be dealt from. */
  takes: number;
}

/** The scene that is on, with the day it was dealt. A name in its sentences is written as on the wire, in braces. */
export interface SceneNow extends SceneBrief {
  take: number;
  /** How things stand when it opens, what to do, and what is worth knowing. */
  story: string[]; goal: string; tips: string[];
  /** The names it is about. The first is the one in front. */
  names: string[];
  from: Time; to: Time;
  /** What the account begins with. */
  start: Paise;
  /** The score that earns bronze, silver and gold. */
  medals: readonly [Paise, Paise, Paise];
  /** A loss of this much ends it. */
  loss?: Paise;
}

/** `setting` plays the time before it, `ready` waits for the visitor, and `over` is for good. */
export type SessionState = 'setting' | 'ready' | 'on' | 'over';
export interface Standing {
  state: SessionState;
  /** What the account has made after every charge, with what is still open at its last price. */
  score: Paise;
  /** The lowest that has been. */
  deepest: Paise;
  /** 0 for none, up to 3 for gold: what it would earn if it ended now. */
  medal: 0 | 1 | 2 | 3;
  ended?: 'time' | 'loss' | 'left';
  /** What was really going on. Nobody is told before the end. */
  reveal?: readonly string[];
}

/** What a market offers to do besides trading it. */
export interface Play {
  scenes: readonly SceneBrief[];
  /** The scene this market was opened for. Free play has none. */
  scene?: SceneNow;
  standing(): Standing;
  /** Hears of every change of it. Gives a way to stop. */
  onStanding(on: (now: Standing) => void): () => void;
  begin(): void;
  /** Ends it before its time. */
  end(): void;
}
