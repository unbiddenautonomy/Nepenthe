/**
 * Asks the model about a thousand plain requests: every player by every name, every usual way to say one thing of it.
 * A visitor's first line is most often one of these. None of them comes from a person, so this is a floor and not a score.
 *   node scripts/plain.ts [--model file] [--all]
 */
import type { Reader } from '../ask/read.ts';
import { loadReader } from './ask.ts';

const PLAYERS: [target: string, names: string][] = [['kick', 'kick, bass drum, kick drum'], ['clap', 'clap, claps, snare'], ['hats', 'hats, hi hats, hi-hats, cymbals'], ['hands', 'hand drums, congas, bongos'], ['beat', 'drums, beat, percussion'], ['bass', 'bass, bassline'], ['chords', 'chords, piano, keys'], ['tune', 'tune, melody, voice, vocals, singer']];
const SAID: [way: string, forms: string][] = [
  ['down', 'the X is too loud, X too loud, too much X, X a bit quieter, make the X a bit quieter, turn down the X, less X, quieter X, X down a little'],
  ['up', 'the X is too quiet, X a bit louder, turn the X up, turn up the X, more X, i can’t hear the X, louder X'],
  ['off', 'no X, mute the X, X off, remove the X, take the X out, drop the X'], ['on', 'X back on, bring back the X'], ['only', 'only the X, solo the X, just X'],
];
const ROLLS: typeof PLAYERS = [['bassRoll', 'bass, bassline'], ['chordsRoll', 'chords, chord part'], ['tuneRoll', 'tune, melody'], ['beatRoll', 'drums, drum pattern, beat'], ['handsRoll', 'congas, hand drums'], ['kickRoll', 'kick']];
const NOTES: typeof PLAYERS = [['bassBusy', 'bass, bassline'], ['chordsBusy', 'chords'], ['tuneBusy', 'tune, melody'], ['drums', 'drums, beat']];
const list = (text: string) => text.split(', '), many = (name: string) => /s$/.test(name) && name !== 'bass';
const put = (form: string, name: string) => form.replace('X is', many(name) ? `${name} are` : `${name} is`).replace('X', name);

export const PLAIN: [text: string, target: string, way: string][] = [
  ...PLAYERS.flatMap(([target, names]) => list(names).flatMap((n) => SAID.flatMap(([way, forms]) => list(forms).map((f) => [put(f, n), target, way] as [string, string, string])))),
  ...ROLLS.flatMap(([target, names]) => list(names).flatMap((n) => list('another X, a new X, different X, change the X, roll the X, try another X, give me a different X, new X please, i want a different X').map((f) => [put(f, n), target, 'do'] as [string, string, string]))),
  ...NOTES.flatMap(([target, names]) => list(names).flatMap((n) => ([['down', 'simpler X, make the X simpler, the X is too busy, fewer notes in the X, a calmer X'], ['up', 'busier X, make the X busier, more notes in the X']] as const).flatMap(([way, forms]) => list(forms).map((f) => [put(f, n), target, way] as [string, string, string])))),
  ...[90, 100, 118, 128, 130, 140].flatMap((n) => list('X bpm, make it X, make it X bpm, set it to X, tempo X, at X, go to X, X beats per minute, change the tempo to X, can you do X').map((f) => [put(f, String(n)), 'tempo', 'to'] as [string, string, string])),
];
/** Turning all the drums down is the same wish as calmer drums, give or take, and so is the other way round. */
const same = (wanted: string, got: string, way: string) => wanted === got || (wanted === 'beat' && got === 'drums' && (way === 'up' || way === 'down'));

/** The ones that were not read as the one move they ask for. */
export function misread(reader: Reader): string[] {
  return PLAIN.flatMap(([text, target, way]) => { const { moves } = reader.read(text), [m] = moves; return moves.length === 1 && m!.way === way && same(target, m!.target, way) ? [] : [`${text}: ${moves.map((x) => `${x.target} ${x.way}`).join(', ') || 'nothing'}`]; });
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const wrong = misread(loadReader()); console.log(`${PLAIN.length - wrong.length} of ${PLAIN.length} plain requests are read right.${process.argv.includes('--all') ? wrong.map((w) => `\n${w}`).join('') : ''}`); }
