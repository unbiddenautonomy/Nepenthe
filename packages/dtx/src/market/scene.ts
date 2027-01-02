import { COMPANIES, HOURS, tickAt, type DaySettings, type Staged as Line, type StorySource, type System, type Tick } from '@nepenthe/market-core';
import type { SceneBrief } from '../contract/play.ts';
import type { Staged } from './feed.ts';

/**
 * A scene is a file, and this is what one holds. `A` stands for the first of a day's names, `B` for the second and so on, so that
 * one scene can be dealt from several days. Times are the exchange's, and money is in rupees.
 */
export interface Scene extends Omit<SceneBrief, 'takes'> {
  story: string[]; goal: string; tips: string[];
  from: string; to: string;
  /** A loss of this much ends it. */
  loss?: number;
  /** Market seconds for each real one, from a time on. */
  pace: { at: string; speed: number }[];
  takes: Take[];
}
export interface Take {
  seed: string; date: string; wire: 'calm' | 'normal' | 'busy'; off?: System[];
  names: string[];
  lines: Said[];
  /** What bronze, silver and gold ask for. */
  medals: [number, number, number];
  /** What was really going on, told once it is over. */
  reveal: string[];
}
export interface Said {
  at: string; on: string; kind: Line['kind']; source: StorySource; way: 'up' | 'down'; size: number; true: boolean; story: number;
  /** Left out of a line that goes round by word of mouth, which the wire never prints. */
  text?: string;
  /** Someone trades ahead of it. */
  early?: { from: string; leaves: string; times: number };
  /** It is on the calendar, so the timeline shows it from the start. */
  due?: true;
}

const FASTEST = 5, LETTERS = 'ABCDEFGH', known = new Set<string>(COMPANIES.map((c) => c.id));

/** Reads a scene, and says what is wrong with one that cannot be played. */
export function readScene(file: unknown): Scene {
  const s = file as Scene, wrong = (what: string): never => { throw new Error(`The scene ${String(s.id)} cannot be played: ${what}`); };
  const text = (value: unknown, what: string) => { if (typeof value !== 'string' || !value.trim()) wrong(`${what} is missing`); };
  for (const k of ['id', 'title', 'family', 'role', 'teaches', 'goal', 'from', 'to'] as const) text(s[k], k);
  for (const k of ['story', 'tips'] as const) { if (!Array.isArray(s[k]) || !s[k].length) wrong(`${k} is missing`); s[k].forEach((t) => { text(t, k); }); }
  const [from, to] = [tickAt(s.from), tickAt(s.to)], inside = (at: string) => { const t = tickAt(at); return Number.isInteger(t) && t >= from && t < to; };
  if (!(from > HOURS.preOpen.matches && to > from && to <= HOURS.closes)) wrong('it does not fit in the day');
  if (!s.pace.length || s.pace[0]!.at !== s.from || s.pace.some((p, i) => !inside(p.at) || !(p.speed >= 1 && p.speed <= FASTEST) || (i > 0 && tickAt(p.at) <= tickAt(s.pace[i - 1]!.at)))) wrong('its pace does not run from its first second, in order, between 1 and 5');
  if (s.loss !== undefined && !(s.loss > 0)) wrong('its limit on a loss is not above nothing');
  if (!s.takes.length) wrong('it has no day to be dealt from');
  s.takes.forEach((t, i) => {
    const where = `day ${i + 1}`;
    if (!t.names.length || t.names.some((n) => !known.has(n)) || new Set(t.names).size !== t.names.length) wrong(`${where} has a name that is not a company of this market, or has it twice`);
    if (t.medals.length !== 3 || !(t.medals[0] > 0 && t.medals[1] > t.medals[0] && t.medals[2] > t.medals[1])) wrong(`the medals of ${where} do not rise`);
    if (!t.reveal?.length) wrong(`${where} has nothing to reveal at its end`);
    const stories = new Map<number, string>();
    t.lines.forEach((l, n) => {
      const on = LETTERS.indexOf(l.on), sure = `${l.on} ${l.way} ${l.size} ${l.true} ${l.source}`;
      if (on < 0 || on >= t.names.length || !inside(l.at) || (n > 0 && tickAt(l.at) <= tickAt(t.lines[n - 1]!.at)) || !(l.size > 0 && l.size <= 2)) wrong(`line ${n + 1} of ${where} is out of its place`);
      if (stories.has(l.story) && stories.get(l.story) !== sure) wrong(`the lines of story ${l.story} of ${where} do not agree`);
      if ((l.kind === 'deny' && l.true) || (l.kind === 'confirm' && !l.true)) wrong(`line ${n + 1} of ${where} settles its story against the truth`);
      stories.set(l.story, sure);
    });
    for (const word of [s.goal, ...s.story, ...s.tips, ...t.reveal, ...t.lines.map((l) => l.text ?? '')]) for (const [, letter] of word.matchAll(/\{(\w+)\}/g)) if (LETTERS.indexOf(letter!) < 0 || LETTERS.indexOf(letter!) >= t.names.length) wrong(`${where} has no name for ${letter}`);
  });
  return s;
}

/** Writes a day's names into a sentence, as they are written on the wire. */
export const cast = (text: string, { names }: Take): string => text.replaceAll(/\{([A-H])\}/g, (_, l: string) => `{${names[LETTERS.indexOf(l)]!}}`);
export const nameOf = (letter: string, { names }: Take): string => names[LETTERS.indexOf(letter)]!;

/** The market a scene is played on. What the calendar or a rare event would bring is left out, because a scene says itself what it holds. */
export const dayFor = (take: Take): Omit<DaySettings, 'ruleset'> => ({
  seed: take.seed, date: take.date, wire: take.wire, off: [...take.off ?? [], 'fixtures', 'wildcards'],
  script: take.lines.map((l) => ({
    tick: tickAt(l.at), ticker: nameOf(l.on, take), kind: l.kind, source: l.source, way: l.way === 'up' ? 1 : -1, size: l.size, true: l.true, story: l.story, ...(l.text ? {} : { quiet: true }),
    ...(l.early ? { early: { from: tickAt(l.early.from), leaves: tickAt(l.early.leaves), times: l.early.times } } : {}),
  })),
});

/** What a scene adds to the feed: the words of its own lines, which the market numbers from `first`, and what it puts on the calendar. */
export const stagedBy = (take: Take): Staged => ({
  said: (id, first) => { const line = take.lines[id - first]; return line?.text && cast(line.text, take); },
  due: (at) => take.lines.filter((l) => l.due).map((l) => ({ time: at(tickAt(l.at)), what: 'results', instrument: nameOf(l.on, take) })),
});

export const briefOf = ({ id, title, family, role, teaches, minutes, takes }: Scene): SceneBrief => ({ id, title, family, role, teaches, minutes, takes: takes.length });
export const paceAt = ({ pace }: Scene, tick: Tick): number => pace.findLast((p) => tickAt(p.at) <= tick)?.speed ?? pace[0]!.speed;
