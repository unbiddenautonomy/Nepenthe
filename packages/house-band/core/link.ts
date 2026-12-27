/**
 * Catalogue numbers, and the links that carry them. A link names a track and holds the visitor's card, and it is
 * everything needed to play the track again anywhere: `h1-7k3f-s3-c2a0b7k1`.
 */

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
export interface Link { style: StyleLetter; number: number; side: number; card: Card | null }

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
export function writeLink({ style, number, side, card }: Link): string {
  const holes = card ? [...card.holes].sort((a, b) => a.step - b.step || a.lane - b.lane) : [];
  const cells = holes.map((h) => encode((h.step * LANES + h.lane) * LONGEST + h.length - 1, 3)).join('');
  return `${style}${EDITION}-${encode(number, 4)}${side > 1 ? `-s${side}` : ''}${card && cells ? `-c${card.bars}${cells}` : ''}`;
}

/** Reads a link, or returns nothing when it was cut short, mistyped or made by another edition. */
export function readLink(text: string): Link | null {
  const plain = text.trim().replace(/^#/, '').toLowerCase();
  const m = /^(h)(\d+)-([0-9a-z]{4})(?:-s([1-9]\d{0,2}))?(?:-c([1248])((?:[0-9a-z]{3})+))?$/.exec(plain);
  if (!m || Number(m[2]) !== EDITION) return null;
  // People type an O for a zero, and an I or an L for a one.
  const number = decode(m[3]!.replaceAll('o', '0').replaceAll(/[il]/g, '1'));
  if (m[3]!.includes('u') || /[ilou]/.test(m[6] ?? '')) return null;
  const link: Link = { style: 'h', number, side: Number(m[4] ?? 1), card: null };
  if (!m[6]) return link;
  const bars = Number(m[5]) as Card['bars'], seen = new Set<number>(), holes: Hole[] = [];
  for (const cell of m[6].match(/.../g)!) {
    const value = decode(cell), place = Math.floor(value / LONGEST), step = Math.floor(place / LANES);
    if (step >= bars * STEPS || seen.has(place)) return null;
    seen.add(place);
    holes.push({ step, lane: place % LANES, length: (value % LONGEST) + 1 });
  }
  return holes.length > MOST_HOLES ? null : { ...link, card: { bars, holes } };
}
