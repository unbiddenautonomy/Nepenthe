/**
 * The words a visitor teaches. They are a list and not training: the band looks here first, and the model reads the rest
 * of the sentence, so "a bit spicy" and "not so spicy" mean what they should. Nothing here touches the page or keeps anything.
 */
import { CHANGERS, type Changer } from '../core/lineup.ts';
import { PLAYERS, type Player } from '../core/style.ts';
import { asWritten, CONTROLS, FULL, isFeel, place, stands, usual, type Control, type Version } from '../core/version.ts';
import { describe, diff, give, roll, SOUND_NAMES, soundOf, type Home } from './change.ts';
import { placesOf, wordsOf, type Answer, type Move, type Size } from './moves.ts';
import type { Reader } from './read.ts';

export interface Taught {
  name: string;
  /** A word moves things from wherever they are. A setting puts everything in one place. */
  setting: boolean;
  /** How far each control goes, or for a setting where it stands. A setting leaves out what is as written. */
  to: Partial<Record<Control, number>>;
  sounds: Partial<Record<Changer, string>>; hands: boolean; rolls: Player[];
}
/** A taught word in a request: how much of it was asked for, and which way. */
export interface Found { taught: Taught; size: Size; away: boolean; at: number; until: number }

const ENDINGS = /(?:iness|ness|iest|est|ier|er|ily|ly|ish|ies|y|s|e)$/, SHORTEST = 3;
/** A word without its ending, so that "spicier" finds "spicy". Short words are left alone. */
export function stem(word: string): string { const bare = word.replace(ENDINGS, ''); return bare.length >= SHORTEST && bare !== word ? bare.replace(/([^aeiou])\1$/, '$1') : word; }
/** Words that are never what a request is about. */
const SMALL = new Set('a an the it its this that these those my your i id im me you we us is are be was so very really much more less most least bit little lot lots too quite super way even not no dont and or but then with without of in on to for from at by make makes made making sound sounds sounding feel feels feeling get gets got give gives go goes going let lets can could would should will please want need like love some something kind sort just now again still all whole thing track song music band play turn up down set have be do does what how'.split(' '));
/** The word in a request that is worth keeping, as the visitor wrote it: what is left without the small words, or the last of it. */
export function wordToTeach(text: string): string {
  const words = wordsOf(text), runs: string[][] = [[]];
  for (const w of words) if (SMALL.has(w) || !/^[a-z\d]/.test(w)) runs.push([]); else runs.at(-1)!.push(w);
  const run = runs.filter((r) => r.length).sort((a, b) => b.length - a.length)[0] ?? words.slice(-1);
  return run.slice(-3).join(' ');
}
/** "Call this sunday". */
export const nameIn = (text: string): string | null => /^(?:please |ok(?:ay)?,? )?(?:(?:call|name) (?:this|it|that)(?: (?:one|sound|setting|version))?|(?:save|remember|keep) (?:this|it|that)(?: (?:one|sound|setting|version))? as):? ["“']?([^"”']{2,24}?)["”']?[.!]?$/i.exec(text.trim())?.[1]?.trim().toLowerCase() ?? null;

const scales: Record<Size, number> = { little: 0.5, plain: 1, lots: 2 };
/** What a visitor did by hand, as a word to keep. */
export function learn(name: string, from: Version, to: Version, home: Home): Taught {
  const d = diff(from, to, home);
  // A volume taken to nothing was turned off, wherever it stood before.
  const by = (c: Control) => (c !== 'tempo' && !isFeel(c) && !stands(to, c, home.own) ? -FULL : stands(to, c, home.own) - stands(from, c, home.own));
  return { name, setting: false, to: Object.fromEntries(d.controls.map((c) => [c, by(c)])), sounds: Object.fromEntries(d.sounds.map((p) => [p, soundOf(to, home, p)])), hands: d.hands && to.lineup.hands, rolls: d.rolls };
}
/** Everything about a version but its track and its notes. */
export function keep(name: string, v: Version, home: Home): Taught {
  return { name, setting: true, to: Object.fromEntries(CONTROLS.filter((c) => stands(v, c, home.own) !== usual(c, home.own)).map((c) => [c, stands(v, c, home.own)])), sounds: { ...v.lineup.sounds }, hands: v.lineup.hands, rolls: [] };
}
export const isEmpty = (t: Taught): boolean => !t.setting && !Object.keys(t.to).length && !Object.keys(t.sounds).length && !t.hands && !t.rolls.length;

/** Does what a taught word says. */
export function apply({ taught, size, away }: Pick<Found, 'taught' | 'size' | 'away'>, v: Version, home: Home): Version {
  const much = scales[size] * (away ? -1 : 1);
  let to: Version;
  if (taught.setting) {
    // "A bit sunday" goes halfway there, and "less sunday" goes halfway back to the track as written.
    const goal = away ? {} : taught.to, share = size === 'little' || (away && size === 'plain') ? 0.5 : 1;
    to = place(v, Object.fromEntries(CONTROLS.map((c) => { const now = stands(v, c, home.own); return [c, now + ((goal[c] ?? usual(c, home.own)) - now) * share]; })), home.own);
    for (const p of CHANGERS) if (share === 1) to = give(to, home, p, (!away && taught.sounds[p]) || home.flavour[p]);
    return share === 1 ? { ...to, lineup: { ...to.lineup, hands: !away && taught.hands } } : to;
  }
  to = place(v, Object.fromEntries(Object.entries(taught.to).map(([c, n]) => [c, stands(v, c as Control, home.own) + n * much])), home.own);
  if (away) return to;
  for (const p of CHANGERS) if (taught.sounds[p]) to = give(to, home, p, taught.sounds[p]!);
  return roll(taught.hands ? { ...to, lineup: { ...to.lineup, hands: true } } : to, taught.rolls);
}
/** What a taught word does, for the list of them. */
export function meaning(t: Taught, home: Home): string {
  const from = asWritten(0), to = apply({ taught: t, size: 'plain', away: false }, from, home);
  return describe(from, to, home).join(', ').toLowerCase() || 'as the band wrote it';
}

/** Words that stand in for a taught one while the model reads the rest: one that moves a fader nothing else in the request is about. */
const STANDINS: readonly [target: Move['target'], plain: string, more: string][] = [['bright', 'dark', 'darker'], ['mood', 'sad', 'sadder'], ['space', 'echoey', 'more echoey'], ['tempo', 'slow', 'slower']];
/** Reads a request with the visitor's own words looked up first. */
export function readTaught(text: string, words: readonly Taught[], reader: Reader): { answer: Answer; found: Found[] } {
  const said = wordsOf(text), stems = said.map(stem), found: Found[] = [], places = placesOf(text);
  for (const taught of [...words].sort((a, b) => b.name.length - a.name.length)) {
    const own = wordsOf(taught.name).map(stem), at = own.length ? stems.findIndex((_, i) => own.every((w, j) => stems[i + j] === w)) : -1;
    if (at >= 0 && !found.some((f) => at < f.until && at + own.length > f.at)) found.push({ taught, size: 'plain', away: false, at, until: at + own.length });
  }
  if (!found.length || !places.length) return { answer: reader.read(text), found: [] };
  found.sort((a, b) => a.at - b.at);
  // Each taught word is swapped for one the model knows. What it makes of that one says how much, and which way.
  const swap = (into: (f: Found, i: number) => string) => found.reduceRight((t, f, i) => t.slice(0, places[f.at]![0]) + into(f, i) + t.slice(places[f.until - 1]![1]), text);
  const bare = reader.read(swap(() => '')), free = STANDINS.filter(([target]) => !bare.seen.some((m) => m.target === target && m.sure > 0.3)), given = found.map((f, i) => { const [target, plain, more] = free[i % Math.max(1, free.length)] ?? STANDINS[0]!; return { target, word: /i?er$/.test(said[f.at]!) && !/i?er$/.test(f.taught.name) ? more : plain }; });
  const answer = reader.read(swap((_, i) => given[i]!.word)), stood = new Set(given.map((g) => g.target)), turned = (m: Move) => (m.target === 'space') !== (m.way === 'down');
  found.forEach((f, i) => {
    const m = [...answer.moves, ...answer.guesses].find((x) => x.target === given[i]!.target);
    if (m) { f.size = m.size; f.away = !turned(m); }
  });
  // The rest of the request stays what it was. Its words may have shifted along.
  const shift = (at: number) => found.reduce((n, f, i) => n - (at > f.at ? wordsOf(given[i]!.word).length - (f.until - f.at) : 0), at);
  const rest = answer.moves.filter((m) => !stood.has(m.target)).map((m) => (m.at === undefined ? m : { ...m, at: shift(m.at) }));
  return { answer: { ...answer, moves: rest, seen: answer.seen.filter((m) => !stood.has(m.target)), guesses: [], outside: answer.outside && rest.length > 0 }, found };
}

/** Reads the list as it was kept, and leaves out whatever does not hold together. */
export function readList(text: string | null): Taught[] {
  try {
    const all = JSON.parse(text ?? '[]') as unknown;
    return !Array.isArray(all) ? [] : all.flatMap((t: Partial<Taught> | null) => {
      if (!t || typeof t.name !== 'string' || !t.name || t.name.length > 40) return [];
      const to = Object.fromEntries(Object.entries(t.to ?? {}).filter(([c, n]) => (CONTROLS as readonly string[]).includes(c) && Number.isFinite(n) && Math.abs(n as number) <= 2 * FULL ));
      const sounds = Object.fromEntries(CHANGERS.flatMap((p) => (typeof t.sounds?.[p] === 'string' && t.sounds[p]! in SOUND_NAMES ? [[p, t.sounds[p]!]] : [])));
      return [{ name: t.name, setting: !!t.setting, to, sounds, hands: !!t.hands, rolls: PLAYERS.filter((p) => t.rolls?.includes(p)) }];
    });
  } catch { return []; }
}
