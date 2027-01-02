/**
 * Moves made on a version of a track. Nothing here touches the page: a version goes in with what was asked, and the next
 * version comes out, so the same code does a request, shows where it would land, and lets a guess be heard.
 */
import { CHANGERS, rolledOnce, SOUNDS, type Changer } from '../core/lineup.ts';
import { PLAYERS, VOICES, type Flavour, type Player, type Voice } from '../core/style.ts';
import { asWritten, CONTROLS, isFeel, MIXED, place, rangeOf, stands, type Control, type Version } from '../core/version.ts';
import { isDial, isRoll, isSound, isVoice, SOUND_WAYS, type Action, type AskedVoice, type Move, type Size } from './moves.ts';

export const NAMES: Record<Voice, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune', yours: 'Yours' };
export const SOUND_NAMES: Record<Flavour[Changer], string> = {
  round: 'Round bass', gliding: 'Sliding bass', rolling: 'Rolling bass', 'electric piano': 'Electric piano', 'wide saws': 'Wide synths', reeds: 'Reed organ', voice: 'Voice', 'soft square': 'Synth lead', 'plucked string': 'Plucked string',
};
/** What a visitor reads when a fader moves down or up. */
const FELT: Record<Exclude<Control, Voice>, [down: string, up: string]> = {
  tempo: ['Slower', 'Faster'], bright: ['Darker', 'Brighter'], space: ['Drier', 'Deeper'], drums: ['Calmer drums', 'Busier drums'], mood: ['Sadder', 'Warmer'], pump: ['Less pump', 'More pump'],
  bassBusy: ['Simpler bass', 'Busier bass'], chordsBusy: ['Simpler chords', 'Busier chords'], tuneBusy: ['Simpler tune', 'Busier tune'],
};
const isOne = (c: Control): c is Voice => (VOICES as readonly string[]).includes(c);
const DRUMS: readonly Player[] = ['kick', 'clap', 'hats', 'hands'];
/** How far one request moves a control: a little, plainly, or a lot. */
const STEPS: Record<'tempo' | 'feel' | 'up' | 'down', Record<Size, number>> = { tempo: { little: 4, plain: 10, lots: 22 }, feel: { little: 25, plain: 50, lots: 100 }, up: { little: 8, plain: 16, lots: 30 }, down: { little: 12, plain: 25, lots: 42 } };
/** How much of the last change is added for "more", and taken back for "too much". */
const AGAIN: Record<Size, number> = { little: 0.5, plain: 1, lots: 2 }, BACK: Record<Size, number> = { little: 0.25, plain: 0.5, lots: 0.8 };
const QUIETEST = 12;

/** What has to be known of the track itself. */
export interface Home { own: number; flavour: Flavour }
/** Whether a voice has anything to play. */
export const plays = (v: Version, { flavour }: Home, voice: Voice): boolean => (voice === 'hands' ? flavour.hands || v.lineup.hands : voice === 'yours' ? !!v.card : true);
export const soundOf = (v: Version, { flavour }: Home, p: Changer): string => v.lineup.sounds[p] ?? flavour[p];
/** Gives a player an instrument. Its own one is the same as none asked for. */
export function give(v: Version, { flavour }: Home, p: Changer, sound: string): Version {
  const { [p]: _, ...sounds } = v.lineup.sounds;
  return { ...v, lineup: { ...v.lineup, sounds: sound === flavour[p] ? sounds : { ...sounds, [p]: sound } } };
}
const nextSound = (v: Version, home: Home, p: Changer): string => { const list: readonly string[] = SOUNDS[p]; return list[(list.indexOf(soundOf(v, home, p)) + 1) % list.length]!; };
export const roll = (v: Version, players: readonly Player[]): Version => ({ ...v, lineup: { ...v.lineup, rolls: players.reduce(rolledOnce, v.lineup.rolls) } });

/** Everything that differs between two versions of a track. */
export interface Diff { controls: Control[]; rolls: Player[]; sounds: Changer[]; hands: boolean; card: boolean; track: boolean }
export function diff(a: Version, b: Version, { own }: Home): Diff {
  return {
    controls: CONTROLS.filter((c) => stands(a, c, own) !== stands(b, c, own)), rolls: PLAYERS.filter((p) => (a.lineup.rolls[p] ?? 0) !== (b.lineup.rolls[p] ?? 0)),
    sounds: CHANGERS.filter((p) => a.lineup.sounds[p] !== b.lineup.sounds[p]), hands: a.lineup.hands !== b.lineup.hands, card: a.card !== b.card, track: a.number !== b.number,
  };
}
export const isSame = (d: Diff): boolean => !d.controls.length && !d.rolls.length && !d.sounds.length && !d.hands && !d.card && !d.track;
/** The version with only these things put back to how they were in another. */
export function restore(v: Version, from: Version, d: Diff, home: Home): Version {
  let now = place(v, Object.fromEntries(d.controls.map((c) => [c, stands(from, c, home.own)])), home.own);
  for (const p of d.sounds) now = give(now, home, p, soundOf(from, home, p));
  const rolls = { ...now.lineup.rolls };
  for (const p of d.rolls) if (from.lineup.rolls[p]) rolls[p] = from.lineup.rolls[p]!; else delete rolls[p];
  return { ...now, card: d.card ? from.card : now.card, lineup: { ...now.lineup, rolls, hands: d.hands ? from.lineup.hands : now.lineup.hands } };
}

/** The direction the last change went in, for whatever is said about it next. */
export interface Sense { origin: Version; by: Partial<Record<Control, number>>; what: Diff }
export function senseOf(from: Version, to: Version, home: Home): Sense {
  const what = diff(from, to, home);
  return { origin: from, by: Object.fromEntries(what.controls.map((c) => [c, stands(to, c, home.own) - stands(from, c, home.own)])), what };
}
/** "More", "too much" and "the other way". A fader goes on, comes halfway back, or goes as far on the other side of where it began. */
export function follow(v: Version, last: Sense, way: 'more' | 'less' | 'flip', size: Size, home: Home): { version: Version; sense: Sense } {
  const { origin, by, what } = last, pushed = Object.entries(by) as [Control, number][], much = way === 'more' ? AGAIN[size] : -BACK[size];
  // A part or an instrument has no halfway. It goes back to the one before.
  const unmade = (to: Version) => restore(to, origin, { ...what, controls: [], card: false, track: false }, home);
  if (way === 'flip') return { version: unmade(place(v, Object.fromEntries(pushed.map(([c]) => [c, 2 * stands(origin, c, home.own) - stands(v, c, home.own)])), home.own)), sense: { ...last, by: Object.fromEntries(pushed.map(([c, n]) => [c, -n])) } };
  const moved = place(v, Object.fromEntries(pushed.map(([c, n]) => {
    const now = stands(v, c, home.own), step = n * much, least = isFeel(c) ? 5 : 1, to = now + Math.sign(step) * Math.max(least, Math.abs(step));
    // Quieter and quieter never becomes off.
    return [c, isOne(c) && step < 0 && now ? Math.max(to, Math.min(now, QUIETEST)) : to];
  })), home.own), sense = { ...last, by: Object.fromEntries(pushed.map(([c, n]) => [c, n * Math.abs(much)])) };
  return { version: way === 'less' ? unmade(moved) : what.sounds.reduce((w, p) => give(w, home, p, nextSound(w, home, p)), roll(moved, what.rolls)), sense };
}

/** What a change is called in the middle of a sentence. A track keeps its own name. */
export const low = (text: string): string => (/^H-/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1));
/** Several changes in one sentence. */
export const listed = (texts: readonly string[]): string => texts.map((t, i) => (i ? low(t) : t)).join(', ');

/** One change a visitor can read and take back on its own. */
export interface Change { text: string; from: Version; to: Version }
export interface Done {
  version: Version; changes: Change[];
  /** What is more than a fader, and is left to the page. */
  acts: Extract<Action, 'break' | 'drop' | 'new' | 'undo'>[];
  /** Players asked for that this track does not have. */
  missing: AskedVoice[];
  /** Players whose part is to be kept. */
  keeps: Player[];
}
export const who = (v: AskedVoice): string => (v === 'beat' ? 'Drums' : v === 'yours' ? 'Your notes' : v === 'hands' ? 'Hand drums' : NAMES[v]);
const voices = (v: AskedVoice): readonly Voice[] => (v === 'beat' ? DRUMS : [v]);
const partOf = (p: string): string => (p === 'all' ? 'New parts for everyone' : p === 'beat' ? 'New drum parts' : `New ${p === 'hands' ? 'hand drum' : p === 'chords' ? 'chord' : p} part`);
export const ACTED: Record<Exclude<Action, 'more' | 'less' | 'flip' | 'scene'>, string> = { break: 'To the break', drop: 'To the drop', new: 'New track', undo: 'Taken back', reset: 'Everything put back' };

/** What a move is called before it is made, for a guess or a label. */
export function nameOf(m: Move, v: Version, home: Home): string {
  const { target, way } = m;
  if (isDial(target)) return way === 'to' ? `${Math.max(rangeOf('tempo')[0], Math.min(rangeOf('tempo')[1], m.to ?? home.own))} BPM` : FELT[target][way === 'down' ? 0 : 1];
  if (isVoice(target)) return way === 'only' ? `Only ${who(target).toLowerCase()}` : `${who(target)} ${{ up: 'up', down: 'down', off: 'off', on: target === 'hands' && !plays(v, home, 'hands') ? 'join in' : 'back' }[way as 'up']}`;
  if (isSound(target)) { const p = target.slice(0, -5) as Changer; return SOUND_NAMES[asked(m, v, home) as 'round'] + (p === 'tune' ? ' on the tune' : ''); }
  if (isRoll(target)) { const p = target.slice(0, -4); return way === 'keep' ? `${p === 'all' ? 'All parts' : who(p as AskedVoice)} kept` : partOf(p); }
  return target === 'more' ? 'More of that' : target === 'less' ? 'Less of that' : target === 'flip' ? 'The other way' : ACTED[target as 'new'];
}
/** The instrument a move asks for. "Another one" is the next in the list. */
function asked({ target, way }: Move, v: Version, home: Home): string {
  const p = target.slice(0, -5) as Changer;
  return way === 'other' ? nextSound(v, home, p) : SOUNDS[p][(SOUND_WAYS as readonly string[]).indexOf(way) - 1]!;
}

/** Where the controls go for a move on a dial or a voice. */
function places(m: Move, v: Version, home: Home, back: (voice: Voice) => number): Partial<Record<Control, number>> {
  const { target, way, size } = m, at = (c: Control) => stands(v, c, home.own);
  if (way === 'to') return { tempo: m.to! };
  if (isDial(target)) { const step = STEPS[target === 'tempo' ? 'tempo' : 'feel'][size]; return { [target]: at(target) + (way === 'up' ? step : -step) }; }
  return Object.fromEntries(voices(target as AskedVoice).filter((w) => plays(v, home, w)).map((w) => {
    const now = at(w);
    return [w, way === 'off' ? 0 : way === 'on' ? now || back(w) : way === 'up' ? (now || MIXED - 10) + STEPS.up[size] : now && Math.max(QUIETEST, now - STEPS.down[size])];
  }));
}

/** The tempo is a number people know, so it is said. */
function told(text: string, from: Version, to: Version, home: Home): string {
  const d = diff(from, to, home);
  return isSame(d) ? `${text}: it already is, as far as it goes` : d.controls.length === 1 && d.controls[0] === 'tempo' ? `${/^\d/.test(text) ? 'Tempo' : text}, ${stands(from, 'tempo', home.own)} to ${stands(to, 'tempo', home.own)} BPM` : text;
}
/** Makes moves, in the order given. `pinned` are the parts that a roll for everybody passes over, and `back` is the volume a voice comes back at. */
export function make(moves: readonly Move[], start: Version, home: Home, pinned: ReadonlySet<Player> = new Set(), back: (voice: Voice) => number = () => MIXED): Done {
  const done: Done = { version: start, changes: [], acts: [], missing: [], keeps: [] };
  const change = (text: string, to: Version) => { done.changes.push({ text: told(text, done.version, to, home), from: done.version, to }); done.version = to; };
  const kept = moves.filter((m) => m.way === 'keep').flatMap((m) => { const p = m.target.slice(0, -4); return p === 'all' ? PLAYERS : p === 'beat' ? DRUMS : [p as Player]; });
  const alone = moves.filter((m) => m.way === 'only' && isVoice(m.target)).map((m) => m.target as AskedVoice), only = alone.flatMap(voices).filter((w) => plays(start, home, w));
  done.keeps = kept;
  if (only.length) change(`Only ${alone.map((v) => who(v).toLowerCase()).join(' and ')}`, place(start, Object.fromEntries(VOICES.map((v) => [v, only.includes(v) ? stands(start, v, home.own) || back(v) : 0])), home.own));
  for (const m of moves) {
    const { target, way } = m, now = done.version, text = nameOf(m, now, home);
    if (isVoice(target)) {
      const joins = target === 'hands' && !plays(now, home, 'hands') && (way === 'on' || way === 'up');
      if (joins) change(nameOf({ ...m, way: 'on' }, now, home), place({ ...now, lineup: { ...now.lineup, hands: true } }, stands(now, 'hands', home.own) ? {} : { hands: back('hands') }, home.own));
      else if (!voices(target).some((w) => plays(now, home, w))) done.missing.push(target);
      else if (way !== 'only') change(text, place(now, places(m, now, home, back), home.own));
    } else if (isDial(target)) change(text, place(now, places(m, now, home, back), home.own));
    else if (isSound(target)) change(text, give(now, home, target.slice(0, -5) as Changer, asked(m, now, home)));
    else if (isRoll(target)) {
      if (way === 'keep') continue;
      const p = target.slice(0, -4), here = (p === 'all' ? PLAYERS : p === 'beat' ? DRUMS : [p as Player]).filter((x) => plays(now, home, x) && (p === x || (!pinned.has(x) && !kept.includes(x))));
      if (here.length) change(text, roll(now, here)); else done.missing.push(p as AskedVoice);
    } else if (target === 'reset') change(text, { ...asWritten(now.number), card: now.card });
    else if (target === 'break' || target === 'drop' || target === 'new' || target === 'undo') done.acts.push(target);
  }
  return done;
}

/** What changed, in the same words, for a change that was not asked for move by move. */
export function describe(from: Version, to: Version, home: Home): string[] {
  const d = diff(from, to, home), way = (c: Control) => (stands(to, c, home.own) > stands(from, c, home.own) ? 1 : 0), all = d.controls.filter((c) => (DRUMS as readonly string[]).includes(c));
  // The drums are one thing when they all went the same way.
  const kit = all.length >= 3 && all.every((c) => way(c) === way(all[0]!)), rolled = PLAYERS.filter((p) => d.rolls.includes(p)), everyone = rolled.length >= 6, beat = !everyone && (['kick', 'clap', 'hats'] as const).every((p) => rolled.includes(p));
  if (d.track) return [ACTED.new];
  return [
    ...d.controls.filter((c) => !kit || !all.includes(c)).map((c) => (isOne(c) ? `${who(c)} ${!stands(to, c, home.own) ? 'off' : way(c) ? 'up' : 'down'}` : FELT[c as 'tempo'][way(c)]!)),
    ...(kit ? [`Drums ${all.every((c) => !stands(to, c, home.own)) ? 'off' : way(all[0]!) ? 'up' : 'down'}`] : []),
    ...d.sounds.map((p) => SOUND_NAMES[soundOf(to, home, p) as 'round']), ...(d.hands ? [to.lineup.hands ? 'Hand drums join in' : 'Hand drums leave'] : []),
    ...(everyone ? [partOf('all')] : [...(beat ? [partOf('beat')] : []), ...rolled.filter((p) => !beat || !DRUMS.includes(p)).map((p) => (to.lineup.rolls[p] ? partOf(p) : `${who(p)} as written`))]),
    ...(d.card ? ['Your notes'] : []),
  ];
}
