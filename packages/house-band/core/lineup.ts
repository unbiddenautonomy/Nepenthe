/**
 * Who plays, on what, and which part each of them has been handed. As the band wrote it, every choice is left to the
 * track. A visitor can change an instrument, bring in the hand drums, or roll the dice for a new part.
 */
import { PLAYERS, type Flavour, type Player, type Style } from './style.ts';
import type { Track } from './track.ts';

/** The players who can change their instrument. */
export const SOUNDS = {
  bass: ['round', 'gliding', 'rolling'], chords: ['electric piano', 'wide saws', 'reeds'], tune: ['voice', 'soft square', 'plucked string'],
} as const satisfies { [P in 'bass' | 'chords' | 'tune']: readonly Flavour[P][] };
export type Changer = keyof typeof SOUNDS;
export const CHANGERS = Object.keys(SOUNDS) as Changer[];
export interface Lineup {
  /** The instrument each was asked to take. One left out keeps what the track gave it. */
  sounds: { readonly [P in Changer]?: Flavour[P] };
  /** Hand drums join a track that was written without them. */
  hands: boolean;
  /** How often each player's dice has been rolled. 0, or left out, is the part as written. */
  rolls: Rolls;
}
export type Rolls = { readonly [P in Player]?: number };
export const AS_CAST: Lineup = { sounds: {}, hands: false, rolls: {} };
/** After this many the dice starts again from the first. */
export const MOST_ROLLS = 127;
export const rolledOnce = (rolls: Rolls, player: Player): Rolls => ({ ...rolls, [player]: ((rolls[player] ?? 0) % MOST_ROLLS) + 1 });

/** What belongs to an instrument and goes with it: how long a chord rings on it, and how low a bass goes. */
const owner = <P extends Changer>({ flavours }: Style, player: P, sound: Flavour[P]): Flavour => flavours.find((f) => f[player] === sound)!;
/** The track with these players on it. Its key, its chords and its tempo stay what the number made them. */
export function dress(track: Track, { sounds, hands, rolls }: Lineup): Track {
  const { flavour, style } = track, { bass = flavour.bass, chords = flavour.chords, tune = flavour.tune } = sounds;
  const changed = bass !== flavour.bass || chords !== flavour.chords || tune !== flavour.tune || (hands && !flavour.hands);
  if (!changed && !PLAYERS.some((p) => rolls[p])) return track;
  return { ...track, rolls, flavour: !changed ? flavour : { ...flavour, bass, chords, tune, hands: hands || flavour.hands, floor: owner(style, 'bass', bass).floor, rings: owner(style, 'chords', chords).rings } };
}
