/**
 * Catalogue numbers, and the links that carry them. A link names a track and holds what the visitor did to it, and it
 * is everything needed to play that again anywhere. `h1-7k3f` is a track as written. What follows is there only when
 * it was changed, always in this order, and each part starts with its own letter:
 *   s3        the side            c2a0b7k1  the visitor's notes   t110  the tempo
 *   f3a       the faders          mk9       the volumes           i1    the instruments    p41  the parts rolled
 */
import { AS_WRITTEN, FEELS, type Feel } from './feel.ts';
import { CHANGERS, MOST_ROLLS, SOUNDS, type Lineup } from './lineup.ts';
import { PLAYERS, VOICES } from './style.ts';
import { FASTEST, FULL, MIXED, SLOWEST, type Version } from './version.ts';

/** Raise this when a change to the composer would alter tracks people have already shared. */
export const EDITION = 1;
/** The digits, and the letters without I, L, O and U, so a number can be read aloud and typed without mistakes. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const TRACKS = 32 ** 4;
export const LANES = 14;
export const STEPS = 16;
export const MOST_HOLES = 64;
export const CARD_BARS = [1, 2, 4, 8] as const;

export type StyleLetter = 'h';
/** A hole the visitor punched. Steps and lengths count sixteenth notes, and a lane is a note of the track's scale. */
export interface Hole { step: number; lane: number; length: number }
export interface Card { bars: (typeof CARD_BARS)[number]; holes: readonly Hole[] }
export interface Link extends Version { style: StyleLetter; side: number }

function encode(value: number, digits: number): string {
  let text = '';
  for (let i = 0; i < digits; i++, value = Math.floor(value / 32)) text = ALPHABET[value % 32]! + text;
  return text;
}
const decode = (text: string): number => [...text].reduce((n, c) => n * 32 + ALPHABET.indexOf(c), 0);

/** The name printed on a ticket, such as H-7K3F. */
export const trackName = (style: StyleLetter, number: number): string => `${style}-${encode(number, 4)}`.toUpperCase();

/** Numbers from here up, the ones that begin with Z, are kept back for the House's own use and are never dealt. */
export const DEALT = 31 * 32 ** 3;
/** The number New track moves to. Going on from any number passes through every other one before it comes round again. */
export function nextNumber(number: number): number {
  let n = number;
  do n = (n * 55797 + 221595) % TRACKS; while (n >= DEALT);
  return n;
}
/** Reads a track's name as people type it: H-7K3F, h7k3f or just 7k3f. */
export function readNumber(text: string): number | null {
  const plain = text.trim().toLowerCase().replace(/^h(?=[\s-]|[0-9a-z]{4}$)/, '').replaceAll(/[\s-]/g, '').replaceAll('o', '0').replaceAll(/[il]/g, '1');
  return /^[0-9a-hjkmnp-tv-z]{4}$/.test(plain) ? decode(plain) : null;
}

const LONGEST = STEPS;
/** The faders move in steps of a twentieth, from -1 to 1. */
const NOTCHES = 20, DIAL = 2 * NOTCHES + 1, VOLUME = FULL + 1, ROLL = MOST_ROLLS + 1;
/** Every instrument that can be asked for, and the hand drums after them. */
const KINDS = CHANGERS.flatMap((p) => SOUNDS[p].map((sound) => [p, sound] as const)), HANDS = KINDS.length;
/** Which of a list each number belongs to, and the number, as two digits. Anything left at its usual number is left out. */
const pairs = (list: readonly string[], size: number, usual: number, of: (name: string) => number): string => list.map((name, i) => { const n = of(name); return n === usual ? '' : encode(i * size + n, 2); }).join('');
function unpair(text: string, list: readonly string[], size: number, usual: number): Record<string, number> | null {
  const found: Record<string, number> = {};
  if (text.length % 2) return null;
  for (const pair of text.match(/../g) ?? []) {
    const value = decode(pair), name = list[Math.floor(value / size)];
    if (!name || name in found || value % size === usual) return null;
    found[name] = value % size;
  }
  return found;
}

export function writeLink({ style, number, side, card, tempo, feel, volumes, lineup: { sounds, hands, rolls } }: Link): string {
  const holes = card ? [...card.holes].sort((a, b) => a.step - b.step || a.lane - b.lane) : [];
  const part = (letter: string, text: string) => (text ? `-${letter}${text}` : '');
  return [
    `${style}${EDITION}-${encode(number, 4)}`, part('s', side > 1 ? String(side) : ''),
    card && holes.length ? part('c', card.bars + holes.map((h) => encode((h.step * LANES + h.lane) * LONGEST + h.length - 1, 3)).join('')) : '',
    part('t', tempo === null ? '' : String(tempo)),
    part('f', pairs(FEELS, DIAL, NOTCHES, (f) => Math.round(feel[f as keyof Feel] * NOTCHES) + NOTCHES)),
    part('m', pairs(VOICES, VOLUME, MIXED, (v) => volumes[v as 'bass'] ?? MIXED)),
    part('i', KINDS.map(([p, sound], i) => (sounds[p] === sound ? encode(i, 1) : '')).join('') + (hands ? encode(HANDS, 1) : '')),
    part('p', pairs(PLAYERS, ROLL, 0, (p) => rolls[p as 'bass'] ?? 0)),
  ].join('');
}

function readCard(text: string): Card | null {
  const m = /^([1248])((?:...)+)$/.exec(text);
  if (!m) return null;
  const bars = Number(m[1]) as Card['bars'], seen = new Set<number>(), holes: Hole[] = [];
  for (const cell of m[2]!.match(/.../g)!) {
    const value = decode(cell), place = Math.floor(value / LONGEST), step = Math.floor(place / LANES);
    if (step >= bars * STEPS || seen.has(place)) return null;
    seen.add(place);
    holes.push({ step, lane: place % LANES, length: (value % LONGEST) + 1 });
  }
  return holes.length > MOST_HOLES ? null : { bars, holes };
}
function readSounds(text: string): Pick<Lineup, 'sounds' | 'hands'> | null {
  const sounds: Record<string, string> = {}, at = [...text].map(decode);
  for (const i of at) { const kind = KINDS[i]; if (i > HANDS || (kind && kind[0] in sounds)) return null; if (kind) sounds[kind[0]] = kind[1]; }
  return new Set(at).size === at.length ? { sounds: sounds as Lineup['sounds'], hands: at.includes(HANDS) } : null;
}
/** Reads a link, or returns nothing when it was cut short, mistyped or made by another edition. */
export function readLink(text: string): Link | null {
  const plain = text.trim().replace(/^#/, '').toLowerCase(), m = /^h(\d+)-([0-9a-tv-z]{4})((?:-[sctfmip][0-9a-hjkmnp-tv-z]+)*)$/.exec(plain);
  if (!m || Number(m[1]) !== EDITION) return null;
  const rest = m[3]!.split('-').slice(1), letters = rest.map((r) => r[0]).join(''), part = (letter: string) => rest.find((r) => r[0] === letter)?.slice(1);
  if (!/^s?c?t?f?m?i?p?$/.test(letters)) return null;
  // People type an O for a zero, and an I or an L for a one.
  const number = decode(m[2]!.replaceAll('o', '0').replaceAll(/[il]/g, '1')), [side, tempo] = [part('s') ?? '1', part('t')];
  const cells = part('c'), card = cells === undefined ? null : readCard(cells);
  const dials = unpair(part('f') ?? '', FEELS, DIAL, NOTCHES), volumes = unpair(part('m') ?? '', VOICES, VOLUME, MIXED), rolls = unpair(part('p') ?? '', PLAYERS, ROLL, 0), sounds = readSounds(part('i') ?? '');
  if (!/^[1-9]\d{0,2}$/.test(side) || (cells !== undefined && !card) || !dials || !volumes || !rolls || !sounds) return null;
  if (tempo !== undefined && !(/^\d{2,3}$/.test(tempo) && Number(tempo) >= SLOWEST && Number(tempo) <= FASTEST)) return null;
  const feel = Object.fromEntries(Object.entries(dials).map(([f, n]) => [f, (n - NOTCHES) / NOTCHES]));
  return { style: 'h', number, side: Number(side), card, tempo: tempo === undefined ? null : Number(tempo), feel: { ...AS_WRITTEN, ...feel }, volumes, lineup: { ...sounds, rolls } };
}
