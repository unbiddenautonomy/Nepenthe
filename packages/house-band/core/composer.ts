/**
 * The composer. A track, a bar number, the visitor's card and the feel they asked for go in, and that bar's notes come out. It keeps
 * no memory and reads no clock, so bar 300 can be asked for before bar 2, and the same question always gets the same answer.
 */
import { chance, hash, pick, rolled } from './dice.ts';
import { AS_WRITTEN, lean, type Feel } from './feel.ts';
import { harmonyOf, holesIn } from './fit.ts';
import { above, belongs, modulo, noteName, OCTAVE, SEVEN, type Chord } from './harmony.ts';
import { STEPS, type Card, type Hole } from './link.ts';
import type { Loop, Part, Player, Range, SectionName } from './style.ts';
import { across, placeOf, type Place, type Track } from './track.ts';
import { FIVE, hits, laneKey, phrase } from './tune.ts';

export type Sound = 'kick' | 'clap' | 'rim' | 'closed' | 'open' | 'shaker' | 'crash' | 'rise' | 'low' | 'high' | 'slap' | 'touch' | 'bass' | 'stab' | 'pad' | 'tune';
/** Why a note is there. `explain` turns it into the sentence a visitor reads. */
export type Reason = 'beat' | 'backbeat' | 'offbeat' | 'spread' | 'motion' | 'pickup' | 'arrival' | 'lift' | 'hands' | 'root' | 'octave' | 'fifth' | 'seventh' | 'step'
  | 'stab' | 'held' | 'call' | 'answer' | 'turn' | 'rise' | 'roll' | 'yours' | 'reply' | 'asked' | 'dice';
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
  /** Whether the chord is there for the visitor's notes, and not the one the track plays on its own. */
  fitted: boolean;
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
  /** The visitor's own notes in this bar, and the card they come from. */
  holes: readonly Hole[]; card: Card | null;
  /** What the visitor asked for, and whether a note is left out because they want its part calmer. */
  feel: Feel; calmed: (busy: number, what: string, step: number, most: number) => boolean;
  /** How often this player's dice has been rolled, and the steps the kick has taken in this bar. */
  roll: (player: Player) => number; kicks: () => ReadonlySet<number>;
  plays: (part: Part) => boolean;
  /** Chance and loudness that belong to this bar alone. */
  luck: (...what: (number | string)[]) => number;
  add: (player: Player, sound: Sound, step: number, length: number, loud: number, why: Reason, key?: number) => void;
}

const EMPTY_FROM = 8;
/** What a roll of the dice adds to a question. A part as written asks it the way it always has. */
const again = (roll: number): (number | string)[] => (roll ? ['roll', roll] : []);
/** How many more of each the busiest part plays, as a share of the steps left empty. */
const MORE = { closed: 0.8, rim: 0.4, clap: 0.22, hands: 0.55, bass: 0.45, stab: 0.5, tune: 0.75 };
function drums({ track: { number, style }, place, plays, luck, add, feel: { drums: busy }, calmed, roll }: Desk): void {
  const { section, at, last, side } = place, emptied = (step: number) => !!section.builds && last && step >= EMPTY_FROM;
  const fill = last && !section.builds && busy > -0.5 ? (luck('fill') < 0.5 ? 'drops a kick' : 'claps') : null;
  const more = (what: keyof typeof MORE, s: number) => busy > 0 && luck('more', what, s) < busy * MORE[what];
  const ghosts = (p: 'kick' | 'clap') => { const list = style.ghosts[p]; return roll(p) ? hits(list[rolled(hash(number, style.name, p, 'ghosts', side) % list.length, list.length, roll(p), number, p)]!) : []; };
  const turned = (player: Player, ...what: (number | string)[]) => rolled(hash(number, style.name, ...what) % STEPS, STEPS, roll(player), number, what[0]!);

  if (plays('kick')) {
    const out = (s: number) => emptied(s) || (fill === 'drops a kick' && s >= 12);
    for (const s of hits(style.kick)) if (!out(s)) add('kick', 'kick', s, 2, 1, 'beat');
    for (const s of ghosts('kick')) if (!out(s)) add('kick', 'kick', s, 1, 0.5, 'dice');
  }
  if (plays('clap')) {
    if (section.builds) {
      const every = at <= 4 ? 4 : at <= 6 ? 2 : 1;
      for (let s = 0; s < STEPS; s += every) if (!emptied(s)) add('clap', 'clap', s, 1, 0.3 + (0.45 * ((at - 1) * STEPS + s)) / 128, 'lift');
    } else {
      const soft = ghosts('clap').filter((s) => !(fill === 'claps' && s >= 13));
      for (const s of hits(style.clap)) add('clap', 'clap', s, 1, 0.92 + 0.08 * luck('clap', s), 'backbeat');
      for (const s of soft) add('clap', 'clap', s, 1, 0.34 + 0.1 * luck('ghost clap', s), 'dice');
      if (fill === 'claps') { for (const s of [13, 14, 15]) if (luck('pickup', s) < 0.65) add('clap', 'clap', s, 1, 0.3 + 0.12 * (s - 13), 'pickup'); }
      else for (const s of [3, 7, 9, 15]) if (!soft.includes(s) && more('clap', s)) add('clap', 'clap', s, 1, 0.2 + 0.12 * luck('soft clap', s), 'asked');
    }
  }
  if (plays('rim')) {
    const ring = spread(pick(style.rim, number, style.name, 'rims', side, ...again(roll('clap'))), turned('clap', 'rim turn', side, at > 4 ? 1 : 0));
    ring.forEach((hit, s) => {
      if (hit && s % BEAT && luck('rim', s) < 0.8) { if (!calmed(busy, 'rim', s, 1.4)) add('clap', 'rim', s, 1, 0.35 + 0.3 * luck('rim loud', s), 'spread'); }
      else if (s % BEAT && more('rim', s)) add('clap', 'rim', s, 1, 0.3 + 0.25 * luck('rim loud', s), 'asked');
    });
  }
  const offbeats = hits(style.open);
  if (plays('open')) for (const s of offbeats) if (!emptied(s)) add('hats', 'open', s, 2, 0.75 + 0.15 * luck('open', s), 'offbeat');
  if (plays('closed')) {
    // The busiest sections take the fullest ring.
    const ring = spread(section.energy[0] > 0.75 ? Math.max(...style.closed) : pick(style.closed, number, style.name, 'hats', side, place.name, ...again(roll('hats'))), turned('hats', 'hat turn', side));
    ring.forEach((hit, s) => {
      if (offbeats.includes(s)) return;
      if (hit && luck('closed', s) < 0.94) { if (!calmed(busy, 'closed', s, 0.85)) add('hats', 'closed', s, 1, 0.4 + 0.35 * luck('closed loud', s), 'spread'); }
      else if (more('closed', s)) add('hats', 'closed', s, 1, 0.35 + 0.35 * luck('closed loud', s), 'asked');
    });
  }
  if (plays('shaker')) {
    const level = section.energy[0] < 0.5 ? 0.4 : section.energy[0] > 0.75 ? 0.75 : 0.55, { shakers } = style, shaken = roll('hats') ? shakers[rolled(hash(number, 'shaken', side) % shakers.length, shakers.length, roll('hats'), number, 'shaken')]! : style.shaker;
    for (let s = 0; s < STEPS; s++) if (luck('shaker', s) < 0.97 && !calmed(busy, 'shaker', s, 1.3)) add('hats', 'shaker', s, 1, level * shaken[s % BEAT]! * (0.85 + 0.3 * luck('shaker loud', s)), 'motion');
  }
  if (section.crash && at === 1) add('hats', 'crash', 0, STEPS, section.crash, 'arrival');
  if (section.builds && at === 5) add('hats', 'rise', 0, 4 * STEPS, 0.9, 'lift');
}

const HANDS: Record<string, [Sound, number]> = { l: ['low', 0.8], h: ['high', 0.75], s: ['slap', 0.85], t: ['touch', 0.45] };
function hands({ track: { number, style }, bar, place: { side, last }, plays, luck, add, feel: { drums: busy }, calmed, roll }: Desk): void {
  if (!plays('hands')) return;
  // Two rhythms take turns, one a bar, so the pair says something over two bars.
  const first = rolled(hash(number, style.name, 'hands', side) % style.hands.length, style.hands.length, roll('hands'), number, 'hands'), turn = 1 + (hash(number, style.name, 'other hand', side, ...again(roll('hands'))) % (style.hands.length - 1));
  const rhythm = style.hands[bar % 2 ? (first + turn) % style.hands.length : first]!;
  [...rhythm].forEach((c, s) => {
    const rolled = last && s >= 12, hit = HANDS[rolled ? 'hlhs'[s - 12]! : c];
    if (!hit) { if (busy > 0 && luck('more', 'hands', s) < busy * MORE.hands) add('hands', luck('more hands', s) < 0.6 ? 'touch' : 'high', s, 1, 0.35 + 0.3 * luck('hands', s), 'asked'); }
    else if (!calmed(busy, 'hands', s, 0.75)) add('hands', hit[0], s, 1, hit[1] * (rolled ? 0.7 + 0.1 * (s - 12) : 0.8 + 0.25 * luck('hands', s)), rolled ? 'pickup' : 'hands');
  });
}

const bassKey = ({ key, flavour }: Track, semitones: number): number => flavour.floor + modulo(key.root + semitones - flavour.floor, OCTAVE);
/** The note beside the next chord's root, on the side the bass comes from. Home is reached from a semitone below where the fifth chord is major. */
function stepInto(track: Track, from: number, next: Chord, holes: readonly Hole[]): number {
  const { key } = track, goal = bassKey(track, next.root), beside = (n: number) => goal + above(key, next.degree + n) - above(key, next.degree);
  const lifted = key.major && next.degree === 0 && !holes.some((h) => h.lane % SEVEN === SEVEN - 1);
  return goal > from ? (lifted ? goal - 1 : beside(-1)) : beside(1);
}
/** The steps of the longest stretch between two of the visitor's notes, from its middle outwards. */
function widest(taken: ReadonlySet<number>): number[] {
  const starts = [...taken].sort((a, b) => a - b);
  let from = 0, size = 0;
  starts.forEach((s, i) => { const gap = (starts[i + 1] ?? starts[0]! + STEPS) - s; if (gap > size) { from = s; size = gap; } });
  return Array.from({ length: Math.max(0, size - 1) }, (_, i) => i + 1).sort((a, b) => Math.abs(a - size / 2) - Math.abs(b - size / 2) || a - b).map((n) => (from + n) % STEPS);
}
/** A part's own steps, and the ones added because the visitor wants it busier. `i` counts the part's own, so that its notes stay the same. */
interface Beat { s: number; i: number }
const added = (own: readonly Beat[], more: readonly number[]): Beat[] => [...own, ...more.map((s) => ({ s, i: -1 }))].sort((a, b) => a.s - b.s);
function bass({ track, bar, place: { side }, chord, next, holes, plays, luck, add, feel: { bassBusy: busy }, calmed, roll, kicks }: Desk): void {
  if (!plays('bass')) return;
  const { number, style, flavour } = track, dice = roll('bass'), list = flavour.bass === 'rolling' ? style.rolls : style.bass, root = bassKey(track, chord.root), fifth = chord.keys[1]! - chord.root, seventh = chord.keys[2]! - chord.root;
  const written = hits(list[rolled(hash(number, style.name, 'bass', side) % list.length, list.length, dice, number, 'bass')]!);
  const steps = flavour.bass === 'rolling' ? written
    : flavour.bass === 'gliding' ? written.filter((s, i) => i === 0 || s - written[0]! >= 6).slice(0, 3)
      : written.filter((s, i) => !(bar % 2) || i === 0 || luck('bass rest', s) < 0.88);
  // The bass gives up the steps the visitor takes, and answers once where they leave the most room.
  const kicked = kicks(), taken = new Set(holes.map((h) => h.step)), reply = widest(taken).find((s) => s % BEAT && !taken.has(s) && !kicked.has(s) && !steps.includes(s));
  if (reply !== undefined) add('bass', 'bass', reply, 1, 0.8 + 0.1 * luck('reply'), 'reply', root + (luck('reply note') < 0.6 ? OCTAVE : fifth));
  const own = steps.map((s, i) => ({ s, i })).filter(({ s, i }) => !i || !calmed(busy, 'bass', s, 0.7));
  const line = added(own, Array.from({ length: STEPS }, (_, s) => s).filter((s) => s % BEAT && s !== reply && !steps.includes(s) && busy > 0 && luck('more', 'bass', s) < busy * MORE.bass));
  // A bass that rolls already plays on every step there is, so a busier or a rolled one leaps more.
  const leaps = 0.16 + (dice ? 0.14 : 0) + Math.max(0, busy) * 0.3;
  line.forEach(({ s, i }, at) => {
    if (taken.has(s) || kicked.has(s)) return;
    const end = at === line.length - 1, until = (line[at + 1]?.s ?? STEPS) - s, lot = i < 0 ? luck('more bass', s) : chance(number, style.name, 'bass note', side, bar % 2, i, ...again(dice));
    const [up, why]: [number, Reason] = flavour.bass === 'rolling' ? (s % BEAT === 3 && lot < leaps ? [OCTAVE, 'octave'] : dice && lot > 0.86 ? [fifth, 'fifth'] : [0, 'root'])
      : i < 0 ? [lot < 0.6 ? 0 : OCTAVE, 'asked'] : i === 0 || lot < 0.55 ? [0, 'root'] : lot < 0.76 ? [OCTAVE, 'octave'] : lot < 0.92 ? [fifth, 'fifth'] : [seventh, 'seventh'];
    const stepping = end && s >= 12 && next.degree !== chord.degree;
    const length = flavour.bass === 'gliding' ? until : flavour.bass === 'rolling' ? 1 : Math.min(until, chance(number, style.name, 'bass length', side, i, ...again(dice)) < 0.35 ? 3 : 2);
    const loud = flavour.bass === 'rolling' ? [0, 0.78, 0.7, 0.88][s % BEAT]! + 0.05 * luck('bass', s) : 0.82 + 0.13 * luck('bass', s);
    add('bass', 'bass', s, length, loud, stepping ? 'step' : why, stepping ? stepInto(track, root, next, holes) : root + up);
  });
}

function chords({ track: { number, style, flavour }, bar, place: { side, section, last }, stack, holes, plays, luck, add, feel: { chordsBusy: busy }, calmed, roll }: Desk): void {
  if (plays('pad')) for (const key of stack) add('chords', 'pad', 0, STEPS, section.pad, 'held', key);
  if (!plays('stabs')) return;
  const many = style.chords.length, first = rolled(hash(number, style.name, 'stabs', side) % many, many, roll('chords'), number, 'stabs'), turn = hash(number, style.name, 'other stabs', side, ...again(roll('chords'))) % many;
  const empty = (s: number) => !!section.builds && last && s >= EMPTY_FROM, steps = hits(style.chords[bar % 2 ? (first + turn) % many : first]!).filter((s, i) => !empty(s) && (i === 0 || luck('stab', s) < 0.92));
  const own = steps.map((s, i) => ({ s, i })).filter(({ s, i }) => !i || !calmed(busy, 'stab', s, 0.8)), more: number[] = [];
  // Two in a row would smear, so an extra one keeps a sixteenth clear on both sides.
  for (let s = 0; s < STEPS; s++) if (!empty(s) && ![s - 1, s, s + 1].some((n) => steps.includes(n) || more.includes(n)) && busy > 0 && luck('more', 'stab', s) < busy * MORE.stab) more.push(s);
  const line = added(own, more);
  line.forEach(({ s, i }, at) => {
    const length = Math.min(flavour.rings, (line[at + 1]?.s ?? STEPS) - s), under = holes.some((h) => h.step <= s && s < h.step + h.length), loud = (0.72 + 0.2 * luck('stab loud', s)) * (under ? 0.7 : 1);
    for (const key of stack) add('chords', 'stab', s, length, i < 0 ? loud * 0.85 : loud, i < 0 ? 'asked' : 'stab', key);
  });
}

const LONG = 3, PASSING = 2;
/** The seventh step rises a semitone over a major fifth chord, where the plain one would clash with its third. */
const raised = (lane: number, chord: Chord): number => (chord.raised && lane % SEVEN === SEVEN - 1 ? 1 : 0);
/** Which half of its phrase the band plays, the call or the answer. It keeps quiet under the visitor, answers in the first bar they leave empty, and goes on from there. */
function half(card: Card | null, bar: number): { bar: number; reply: boolean } | null {
  if (!card?.holes.length) return { bar: bar % 2, reply: false };
  for (let back = 0; back < card.bars; back++) if (holesIn(card, bar - back + card.bars).length) return back ? { bar: back % 2, reply: back === 1 } : null;
  return null;
}
function tune({ track, bar, place: { side, at }, chord, holes, card, plays, luck, add, feel: { tuneBusy: busy }, calmed }: Desk): void {
  // The visitor's notes sound in every section, exactly where they were punched.
  for (const { step, lane, length } of holes) add('tune', 'tune', step, length, step % BEAT ? 0.92 : 1, 'yours', laneKey(track, lane));
  const part = half(card, bar);
  if (!plays('tune') || !part) return;
  const pass = Math.ceil(at / 2), key = (rung: number) => laneKey(track, FIVE[rung]!) + raised(FIVE[rung]!, chord);
  const whole = phrase(track, side, pass);
  for (const [i, n] of whole.entries()) {
    if (Math.floor(n.step / STEPS) !== part.bar) continue;
    // A calmer tune keeps the note that opens the call and the one that opens the answer.
    if (whole[i - 1]?.part === n.part && calmed(busy, 'tune', n.step, 0.75)) continue;
    let rung = n.rung;
    // A note that lasts, or that opens a bar, is pulled onto the chord.
    if (n.length >= LONG || n.step % STEPS === 0) rung += [0, 1, -1, 2, -2].find((d) => FIVE[rung + d] !== undefined && belongs(track.key, chord, key(rung + d))) ?? 0;
    const step = n.step % STEPS, why = part.reply ? 'reply' : n.part === 'answer' ? 'answer' : pass === 3 ? 'turn' : pass === 4 ? 'rise' : 'call', loud = 0.72 + 0.2 * luck('tune', step);
    // A busier tune fills a long note with a step to its neighbour.
    const fills = busy > 0 && n.length > PASSING && step + PASSING < STEPS && luck('more', 'tune', step) < busy * MORE.tune;
    const rolls = !fills && track.flavour.tune === 'plucked string' && n.length >= 4 && chance(track.number, 'tune roll', side, pass, n.step) < 0.45;
    add('tune', 'tune', step, rolls || fills ? PASSING : n.length, loud, why, key(rung));
    if (fills) add('tune', 'tune', step + PASSING, Math.min(PASSING, n.length - PASSING), loud * 0.85, 'asked', key(rung + (FIVE[rung + 1] === undefined || (rung && luck('passing', step) < 0.5) ? -1 : 1)));
    // A plucked string cannot hold a note, so a long one is sometimes kept alive by picking it again.
    if (rolls) for (let i = 2; i < Math.min(n.length, STEPS - step); i++) add('tune', 'tune', step + i, 1, loud * (0.45 + 0.06 * i), 'roll', key(rung));
  }
}

const ORDER: readonly Player[] = ['kick', 'clap', 'hats', 'hands', 'bass', 'chords', 'tune'];
export function compose(track: Track, bar: number, card: Card | null = null, feel: Feel = AS_WRITTEN): Bar {
  const { number, style, flavour } = track, place = placeOf(track, bar), { side, section, at } = place;
  const loopOf = (p: Place) => { const l = loops(track, p.side); return lean(track.key, p.section.away ? l.away : l.home, feel.mood); };
  const loop = loopOf(place), after = placeOf(track, bar + 1), { chords: own, stacks } = harmonyOf(track, loop, card), coming = harmonyOf(track, loopOf(after), card).chords, spot = bar % own.length;
  const chord = own[spot]!, next = coming[(bar + 1) % coming.length]!;
  const notes: Note[] = [];
  const desk: Desk = {
    track, bar, place, chord, next, stack: stacks[spot]!, holes: holesIn(card, bar), card,
    feel,
    // The same hits go first in every bar of a side, so that a calmer part still has a pattern.
    calmed: (busy, what, step, most) => busy < 0 && chance(number, style.name, 'calm', what, side, step) < -busy * most,
    roll: (player) => track.rolls[player] ?? 0, kicks: () => new Set(notes.filter((n) => n.player === 'kick').map((n) => n.step)),
    plays: (part) => at >= (section.enters[part] ?? Infinity) && (part !== 'hands' || flavour.hands),
    luck: (...what) => chance(number, style.name, 'bar', bar, ...what),
    add: (player, sound, step, length, loud, why, pitch = 0) => notes.push({ player, sound, step, length, key: pitch, loud: Math.max(1, Math.min(127, Math.round(loud * 127))), why }),
  };
  drums(desk); hands(desk); bass(desk); chords(desk); tune(desk);
  notes.sort((a, b) => a.step - b.step || ORDER.indexOf(a.player) - ORDER.indexOf(b.player) || a.key - b.key);
  return { bar, side, section: place.name, energy: across(section.energy, at)[0], chord, next, fitted: chord.degree !== loop[bar % LOOP], filter: across(section.filter, at), space: section.space, notes };
}

const NAMES: Record<Player, string> = { kick: 'Kick', clap: 'Clap', hats: 'Hats', hands: 'Hands', bass: 'Bass', chords: 'Chords', tune: 'Tune' };
/** The sentence a visitor reads when they tap a hole. */
export function explain({ key }: Track, { chord, next, fitted }: Bar, { player, sound, why, key: pitch }: Note): string {
  const role = ['root', 'third', 'fifth', 'seventh', 'ninth'][[chord.root, ...chord.keys].findIndex((k) => modulo(pitch - key.root - k, OCTAVE) === 0)];
  if (why === 'yours') return role ? `Yours. The ${role} of ${chord.spoken}.` : `Yours. A passing note over ${chord.spoken}.`;
  const words: Record<Reason, string> = {
    beat: 'On the beat, as every house kick is.', backbeat: 'On beats two and four.', offbeat: 'Open, halfway between two kicks.',
    spread: `${sound === 'rim' ? 'A rim click' : 'A closed hat'}, one of a number spread as evenly as they go over the bar.`, motion: 'A shaker, to keep the sixteenths moving.',
    pickup: 'A pickup into the next section.', arrival: 'A crash to mark a new section.', lift: 'Rising towards the drop.', hands: `Hand drums, ${{ low: 'the low drum', high: 'the high drum', slap: 'a slap' }[sound as string] ?? 'a light touch'}.`,
    root: `Root of ${chord.spoken}, placed between the kicks.`, octave: `Root of ${chord.spoken}, an octave up.`, fifth: `Fifth of ${chord.spoken}.`, seventh: `Seventh of ${chord.spoken}.`,
    step: `A step into the next chord, ${next.spoken}.`, stab: `${chord.spoken}, played short.`, held: `${chord.spoken}, held.`,
    call: 'The call that opens the tune.', answer: 'The answer to the call.', turn: 'The tune changes on its third time round.', rise: 'The tune climbs on its fourth time round.', roll: 'The same note picked again to keep it ringing.', reply: 'An answer to you, in the space you left.', yours: '', asked: `Extra, because you asked for ${['bass', 'chords', 'tune'].includes(player) ? 'a busier part' : 'busier drums'}.`, dice: 'A light one between the beats, from the part you rolled.',
  };
  return `${NAMES[player]}. ${words[why]}${fitted && player === 'chords' ? ' Chosen to fit your notes.' : ''}${chord.raised && player === 'chords' ? ` Its major third, ${noteName(key, 6, 1)}, pulls back home.` : ''}`;
}
