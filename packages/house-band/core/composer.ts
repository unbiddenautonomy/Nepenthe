/**
 * The composer. A track and a bar number go in, and that bar's notes come out. It keeps no memory and reads no
 * clock, so bar 300 can be asked for before bar 2, and the same question always gets the same answer.
 */
import { chance, hash, pick } from './dice.ts';
import { above, belongs, chordAt, isMajorFifth, modulo, noteName, OCTAVE, SEVEN, voicings, type Chord } from './harmony.ts';
import { STEPS } from './link.ts';
import type { Loop, Part, Player, Range, SectionName } from './style.ts';
import { across, placeOf, type Place, type Track } from './track.ts';
import { FIVE, hits, phrase } from './tune.ts';

export type Sound = 'kick' | 'clap' | 'rim' | 'closed' | 'open' | 'shaker' | 'crash' | 'rise' | 'low' | 'high' | 'slap' | 'touch' | 'bass' | 'stab' | 'pad' | 'tune';
/** Why a note is there. `explain` turns it into the sentence a visitor reads. */
export type Reason = 'beat' | 'backbeat' | 'offbeat' | 'spread' | 'motion' | 'pickup' | 'arrival' | 'lift' | 'hands' | 'root' | 'octave' | 'fifth' | 'seventh' | 'step'
  | 'stab' | 'held' | 'call' | 'answer' | 'turn' | 'rise' | 'roll';
export interface Note {
  player: Player;
  sound: Sound;
  /** The sixteenth it starts on, from 0 to 15, and how many it lasts. */
  step: number;
  length: number;
  /** Its key on the piano, where 60 is middle C. Drums have none and say 0. */
  key: number;
  /** From 1 to 127. */
  loud: number;
  why: Reason;
}
export interface Bar {
  bar: number;
  side: number;
  section: SectionName;
  energy: number;
  chord: Chord;
  next: Chord;
  /** How far the chords' filter stands open as the bar starts and as it ends. */
  filter: Range;
  space: number;
  notes: Note[];
}

const LOOP = 4, BEAT = 4;
/** Spreads a number of hits as evenly as they will go over sixteen steps, then turns the ring. */
export const spread = (count: number, turn: number): boolean[] => Array.from({ length: STEPS }, (_, i) => ((i + turn) * count) % STEPS < count);

function loops({ number, key }: Track, side: number): { home: Loop; away: Loop } {
  const list = key.scale.loops, home = hash(number, 'loop') % list.length;
  return { home: list[home]!, away: list[(home + 1 + (hash(number, 'second loop', side) % (list.length - 1))) % list.length]! };
}

/** The bar in hand, and one way to add a note to it. */
interface Desk {
  track: Track; bar: number; place: Place; chord: Chord; next: Chord; stack: readonly number[];
  plays: (part: Part) => boolean;
  /** Chance and loudness that belong to this bar alone. */
  luck: (...what: (number | string)[]) => number;
  add: (player: Player, sound: Sound, step: number, length: number, loud: number, why: Reason, key?: number) => void;
}

const EMPTY_FROM = 8;
function drums({ track: { number, style }, place, plays, luck, add }: Desk): void {
  const { section, at, last, side } = place, emptied = (step: number) => !!section.builds && last && step >= EMPTY_FROM;
  const fill = last && !section.builds ? (luck('fill') < 0.5 ? 'drops a kick' : 'claps') : null;

  if (plays('kick')) for (const s of hits(style.kick)) if (!emptied(s) && !(fill === 'drops a kick' && s >= 12)) add('kick', 'kick', s, 2, 1, 'beat');
  if (plays('clap')) {
    if (section.builds) {
      const every = at <= 4 ? 4 : at <= 6 ? 2 : 1;
      for (let s = 0; s < STEPS; s += every) if (!emptied(s)) add('clap', 'clap', s, 1, 0.3 + (0.45 * ((at - 1) * STEPS + s)) / 128, 'lift');
    } else {
      for (const s of hits(style.clap)) add('clap', 'clap', s, 1, 0.92 + 0.08 * luck('clap', s), 'backbeat');
      if (fill === 'claps') for (const s of [13, 14, 15]) if (luck('pickup', s) < 0.65) add('clap', 'clap', s, 1, 0.3 + 0.12 * (s - 13), 'pickup');
    }
  }
  if (plays('rim')) {
    const ring = spread(pick(style.rim, number, style.name, 'rims', side), hash(number, style.name, 'rim turn', side, at > 4 ? 1 : 0) % STEPS);
    ring.forEach((hit, s) => { if (hit && s % BEAT && luck('rim', s) < 0.8) add('clap', 'rim', s, 1, 0.35 + 0.3 * luck('rim loud', s), 'spread'); });
  }
  const offbeats = hits(style.open);
  if (plays('open')) for (const s of offbeats) if (!emptied(s)) add('hats', 'open', s, 2, 0.75 + 0.15 * luck('open', s), 'offbeat');
  if (plays('closed')) {
    // The busiest sections take the fullest ring.
    const busy = section.energy[0] > 0.75, ring = spread(busy ? Math.max(...style.closed) : pick(style.closed, number, style.name, 'hats', side, place.name), hash(number, style.name, 'hat turn', side) % STEPS);
    ring.forEach((hit, s) => { if (hit && !offbeats.includes(s) && luck('closed', s) < 0.94) add('hats', 'closed', s, 1, 0.4 + 0.35 * luck('closed loud', s), 'spread'); });
  }
  if (plays('shaker')) {
    const level = section.energy[0] < 0.5 ? 0.4 : section.energy[0] > 0.75 ? 0.75 : 0.55;
    for (let s = 0; s < STEPS; s++) if (luck('shaker', s) < 0.97) add('hats', 'shaker', s, 1, level * style.shaker[s % BEAT]! * (0.85 + 0.3 * luck('shaker loud', s)), 'motion');
  }
  if (section.crash && at === 1) add('hats', 'crash', 0, STEPS, section.crash, 'arrival');
  if (section.builds && at === 5) add('hats', 'rise', 0, 4 * STEPS, 0.9, 'lift');
}

const HANDS: Record<string, [Sound, number]> = { l: ['low', 0.8], h: ['high', 0.75], s: ['slap', 0.85], t: ['touch', 0.45] };
function hands({ track: { number, style }, bar, place: { side, last }, plays, luck, add }: Desk): void {
  if (!plays('hands')) return;
  // Two rhythms take turns, one a bar, so the pair says something over two bars.
  const first = hash(number, style.name, 'hands', side) % style.hands.length, turn = 1 + (hash(number, style.name, 'other hand', side) % (style.hands.length - 1));
  const rhythm = style.hands[bar % 2 ? (first + turn) % style.hands.length : first]!;
  [...rhythm].forEach((c, s) => {
    const rolled = last && s >= 12, hit = HANDS[rolled ? 'hlhs'[s - 12]! : c];
    if (hit) add('hands', hit[0], s, 1, hit[1] * (rolled ? 0.7 + 0.1 * (s - 12) : 0.8 + 0.25 * luck('hands', s)), rolled ? 'pickup' : 'hands');
  });
}

const bassKey = ({ key, flavour }: Track, semitones: number): number => flavour.floor + modulo(key.root + semitones - flavour.floor, OCTAVE);
/** The note beside the next chord's root, on the side the bass comes from. Home is reached from a semitone below where the fifth chord is major. */
function stepInto(track: Track, from: number, next: Chord): number {
  const { key } = track, goal = bassKey(track, next.root), beside = (n: number) => goal + above(key, next.degree + n) - above(key, next.degree);
  return goal > from ? (key.major && next.degree === 0 ? goal - 1 : beside(-1)) : beside(1);
}
function bass({ track, bar, place: { side }, chord, next, plays, luck, add }: Desk): void {
  if (!plays('bass')) return;
  const { number, style, flavour } = track, root = bassKey(track, chord.root), fifth = chord.keys[1]! - chord.root, seventh = chord.keys[2]! - chord.root;
  const beats = hits(style.kick), written = hits(pick(style.bass, number, style.name, 'bass', side));
  const steps = flavour.bass === 'rolling' ? Array.from({ length: STEPS }, (_, s) => s).filter((s) => !beats.includes(s))
    : flavour.bass === 'gliding' ? written.filter((s, i) => i === 0 || s - written[0]! >= 6).slice(0, 3)
      : written.filter((s, i) => !(bar % 2) || i === 0 || luck('bass rest', s) < 0.88);
  steps.forEach((s, i) => {
    const end = i === steps.length - 1, until = (steps[i + 1] ?? STEPS) - s, dice = chance(number, style.name, 'bass note', side, bar % 2, i);
    const [up, why]: [number, Reason] = flavour.bass === 'rolling' ? (s % BEAT === 3 && dice < 0.16 ? [OCTAVE, 'octave'] : [0, 'root'])
      : i === 0 || dice < 0.55 ? [0, 'root'] : dice < 0.76 ? [OCTAVE, 'octave'] : dice < 0.92 ? [fifth, 'fifth'] : [seventh, 'seventh'];
    const stepping = end && s >= 12 && next.degree !== chord.degree;
    const length = flavour.bass === 'gliding' ? until : flavour.bass === 'rolling' ? 1 : Math.min(until, chance(number, style.name, 'bass length', side, i) < 0.35 ? 3 : 2);
    const loud = flavour.bass === 'rolling' ? [0, 0.78, 0.7, 0.88][s % BEAT]! + 0.05 * luck('bass', s) : 0.82 + 0.13 * luck('bass', s);
    add('bass', 'bass', s, length, loud, stepping ? 'step' : why, stepping ? stepInto(track, root, next) : root + up);
  });
}

function chords({ track: { number, style, flavour }, bar, place: { side, section, last }, stack, plays, luck, add }: Desk): void {
  if (plays('pad')) for (const key of stack) add('chords', 'pad', 0, STEPS, section.pad, 'held', key);
  if (!plays('stabs')) return;
  const first = hash(number, style.name, 'stabs', side) % style.chords.length, turn = hash(number, style.name, 'other stabs', side) % style.chords.length;
  const steps = hits(style.chords[bar % 2 ? (first + turn) % style.chords.length : first]!).filter((s, i) => !(section.builds && last && s >= EMPTY_FROM) && (i === 0 || luck('stab', s) < 0.92));
  steps.forEach((s, i) => {
    const length = Math.min(flavour.rings, (steps[i + 1] ?? STEPS) - s), loud = 0.72 + 0.2 * luck('stab loud', s);
    for (const key of stack) add('chords', 'stab', s, length, loud, 'stab', key);
  });
}

const TUNE_FLOOR = 55, LONG = 3;
/** A lane's key on the piano. The lanes are the track's seven-note scale over two octaves. */
export const laneKey = ({ key }: Track, lane: number): number => TUNE_FLOOR + modulo(key.root - TUNE_FLOOR, OCTAVE) + above(key, lane);
/** The seventh step rises a semitone over a major fifth chord, where the plain one would clash with its third. */
const raised = ({ key }: Track, lane: number, chord: Chord): number => (isMajorFifth(key, chord.degree) && lane % SEVEN === SEVEN - 1 ? 1 : 0);
function tune({ track, bar, place: { side, at }, chord, plays, luck, add }: Desk): void {
  if (!plays('tune')) return;
  const pass = Math.ceil(at / 2), key = (rung: number) => laneKey(track, FIVE[rung]!) + raised(track, FIVE[rung]!, chord);
  for (const n of phrase(track, side, pass)) {
    if (Math.floor(n.step / STEPS) !== bar % 2) continue;
    let rung = n.rung;
    // A note that lasts, or that opens a bar, is pulled onto the chord.
    if (n.length >= LONG || n.step % STEPS === 0) rung += [0, 1, -1, 2, -2].find((d) => FIVE[rung + d] !== undefined && belongs(track.key, chord, key(rung + d))) ?? 0;
    const step = n.step % STEPS, why = n.part === 'answer' ? 'answer' : pass === 3 ? 'turn' : pass === 4 ? 'rise' : 'call', loud = 0.72 + 0.2 * luck('tune', step);
    const rolls = track.flavour.tune === 'plucked string' && n.length >= 4 && chance(track.number, 'tune roll', side, pass, n.step) < 0.45, length = Math.min(n.length, STEPS - step);
    add('tune', 'tune', step, rolls ? 2 : length, loud, why, key(rung));
    // A plucked string cannot hold a note, so a long one is sometimes kept alive by picking it again.
    if (rolls) for (let i = 2; i < length; i++) add('tune', 'tune', step + i, 1, loud * (0.45 + 0.06 * i), 'roll', key(rung));
  }
}

const ORDER: readonly Player[] = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune'];
export function compose(track: Track, bar: number): Bar {
  const { number, style, key, flavour } = track, place = placeOf(track, bar), { side, section, at } = place;
  const loopOf = (p: Place) => { const l = loops(track, p.side); return p.section.away ? l.away : l.home; };
  const loop = loopOf(place), after = placeOf(track, bar + 1), spot = bar % LOOP;
  const chord = chordAt(key, loop[spot]!), next = chordAt(key, loopOf(after)[(spot + 1) % LOOP]!);
  const notes: Note[] = [];
  const desk: Desk = {
    track, bar, place, chord, next, stack: voicings(key, loop)[spot]!,
    plays: (part) => at >= (section.enters[part] ?? Infinity) && (part !== 'hands' || flavour.hands),
    luck: (...what) => chance(number, style.name, 'bar', bar, ...what),
    add: (player, sound, step, length, loud, why, pitch = 0) => notes.push({ player, sound, step, length, key: pitch, loud: Math.max(1, Math.min(127, Math.round(loud * 127))), why }),
  };
  drums(desk); hands(desk); bass(desk); chords(desk); tune(desk);
  notes.sort((a, b) => a.step - b.step || ORDER.indexOf(a.player) - ORDER.indexOf(b.player) || a.key - b.key);
  return { bar, side, section: place.name, energy: across(section.energy, at)[0], chord, next, filter: across(section.filter, at), space: section.space, notes };
}

const NAMES: Record<Player, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune' };
/** The sentence a visitor reads when they tap a hole. */
export function explain({ key }: Track, { chord, next }: Bar, { player, sound, why }: Note): string {
  const words: Record<Reason, string> = {
    beat: 'On the beat, as every house kick is.', backbeat: 'On beats two and four.', offbeat: 'Open, halfway between two kicks.',
    spread: `${sound === 'rim' ? 'A rim click' : 'A closed hat'}, one of a number spread as evenly as they go over the bar.`, motion: 'A shaker, to keep the sixteenths moving.',
    pickup: 'A pickup into the next section.', arrival: 'A crash to mark a new section.', lift: 'Rising towards the drop.', hands: `Hand drums, ${{ low: 'the low drum', high: 'the high drum', slap: 'a slap' }[sound as string] ?? 'a light touch'}.`,
    root: `Root of ${chord.spoken}, placed between the kicks.`, octave: `Root of ${chord.spoken}, an octave up.`, fifth: `Fifth of ${chord.spoken}.`, seventh: `Seventh of ${chord.spoken}.`,
    step: `A step into the next chord, ${next.spoken}.`, stab: `${chord.spoken}, played short.`, held: `${chord.spoken}, held.`,
    call: 'The call that opens the tune.', answer: 'The answer to the call.', turn: 'The tune changes on its third time round.', rise: 'The tune climbs on its fourth time round.', roll: 'The same note picked again to keep it ringing.',
  };
  return `${NAMES[player]}. ${words[why]}${key.major && chord.degree === 4 && player === 'chords' ? ` Its major third, ${noteName(key, 6, 1)}, pulls back home.` : ''}`;
}
