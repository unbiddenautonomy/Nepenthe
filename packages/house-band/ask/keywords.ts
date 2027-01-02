/**
 * What the model has to beat: a plain list of words, the way this is usually done without a model. It takes a request
 * apart at commas and joining words, and looks for a player or a feel in each part and a word that says which way.
 */
import { ASKED_VOICES, tempoIn, wordsOf, type Action, type Answer, type AskedRoll, type AskedSound, type AskedVoice, type Dial, type Move, type Target, type Way } from './moves.ts';

const list = (words: string): string[] => words.split(' ');
const PLAYERS: Record<AskedVoice, string[]> = {
  kick: list('kick kicks'), clap: list('clap claps clapping snare'), hats: list('hat hats hihat hihats cymbal cymbals shaker'), hands: list('conga congas bongo bongos hands'), bass: list('bass bassline sub'),
  chords: list('chord chords piano keys synth synths pad pads organ'), tune: list('tune melody lead vocal vocals voice singing singer'), yours: list('my mine'), beat: list('drum drums beat percussion rhythm drummer'),
};
const FEELS: Record<Exclude<Dial, `${string}Busy`>, [down: string[], up: string[]]> = {
  tempo: [list('slow slower slowly'), list('fast faster quick quicker speed')],
  bright: [list('dark darker dull muffled mellow soft softer smooth muddy'), list('bright brighter crisp crisper sharp sharper clear treble')],
  space: [list('dry drier tight tighter close closer'), list('reverb echo spacious space deep deeper dreamy dreamier wet wetter big huge')],
  drums: [list('calm calmer simple simpler minimal sparse chill relaxed'), list('busy busier complex energy energetic')],
  mood: [list('sad sadder gloomy moody melancholy melancholic depressing'), list('happy happier warm warmer cheerful uplifting')],
  pump: [[], list('pump pumping sidechain ducking')],
};
const WAYS: [Way, string[]][] = [
  ['only', list('only just solo')], ['on', list('back unmute again add')], ['off', list('no mute off remove kill cut lose without rid out stop')],
  ['down', list('down less quieter softer lower reduce')], ['up', list('up more louder boost raise increase')],
];
const BUTTONS: Record<Exclude<Action, 'more' | 'less' | 'flip' | 'scene'>, string[]> = { break: list('break breakdown'), drop: list('drop'), new: list('next skip another different new'), undo: list('undo revert'), reset: list('reset original normal') };
const TURNS = list('too less not no stop'), APART = new Set(list('and but then , . + ; & plus'));
/** A new part, and a part to keep. */
const DICE = list('another new different change rewrite'), KEEP = list('keep same');
const SOUNDS: [AskedSound, Way, string[]][] = [
  ['chordsSound', 'three', list('organ accordion harmonium')], ['chordsSound', 'two', list('supersaw supersaws')], ['chordsSound', 'one', list('rhodes')],
  ['tuneSound', 'three', list('plucked pluck guitar harp')], ['bassSound', 'two', list('sliding gliding')], ['bassSound', 'three', list('rolling')], ['bassSound', 'one', list('round rounder')],
];
/** A request that is nothing but one of these is about the last change. */
const AFTER: [Action, string[]][] = [['more', ['more', 'again', 'even more', 'a bit more', 'more please', 'do it again', 'once more']], ['less', ['less', 'too much', 'a bit less', 'too far', 'thats too much']], ['flip', ['opposite', 'the opposite', 'the other way', 'other way', 'reverse']]];
const PLACES: [string[], [Dial, Way][]][] = [
  [list('rain rainy storm fog foggy winter'), [['mood', 'down'], ['bright', 'down'], ['space', 'up']]], [list('night midnight'), [['bright', 'down'], ['space', 'up']]], [list('summer sun sunny beach holiday'), [['mood', 'up'], ['bright', 'up']]],
  [list('party club festival carnival'), [['drums', 'up'], ['pump', 'up']]], [list('sunday morning sunrise'), [['mood', 'up'], ['drums', 'down']]], [list('drive driving journey'), [['space', 'up'], ['drums', 'down']]],
];

/** The player a request names, if it names one. */
export function playerIn(text: string): AskedVoice | null {
  if (/\bmy (own )?(notes?|tune|melody|part|riff|loop|pattern)\b/i.test(text)) return 'yours';
  const words = wordsOf(text);
  return ASKED_VOICES.find((v) => v !== 'yours' && PLAYERS[v].some((n) => words.includes(n))) ?? null;
}

export function readKeywords(text: string): Answer {
  const parts: string[][] = [[]], found = new Map<Target, Move>(), to = tempoIn(text), all = wordsOf(text);
  const move = (target: Target, way: Way, rest: Partial<Move> = {}) => { if (!found.has(target)) found.set(target, { target, way, size: 'plain', sure: 1, ...rest }); };
  const answer = (scene = false): Answer => ({ moves: [...found.values()], guesses: [], outside: !found.size, scene, seen: [] }), after = AFTER.find(([, says]) => says.includes(all.join(' ')));
  if (after) { move(after[0], 'do'); return answer(); }
  for (const w of all) if (APART.has(w)) parts.push([]); else parts.at(-1)!.push(w);
  if (to !== undefined) move('tempo', 'to', { to });
  let last: Way | null = null;
  for (const part of parts) {
    const has = (words: readonly string[]) => words.some((w) => part.includes(w)), way: Way | null = part.includes('too') && has(['loud', 'much']) ? 'down' : WAYS.find(([, words]) => has(words))?.[0] ?? last;
    const named = ASKED_VOICES.filter((v) => has(PLAYERS[v])), dice = named.length > 0 && !has(['sound']) && has(DICE), keep = named.length > 0 && has(KEEP), sound = !way && SOUNDS.find(([, , words]) => has(words));
    if (sound) { move(sound[0], sound[1]); continue; }
    if (dice || keep) { for (const v of named) if (v !== 'yours') move(`${v}Roll` as AskedRoll, dice ? 'do' : 'keep'); continue; }
    const [calm, busy] = FEELS.drums, much = has(busy) !== has(TURNS) ? 'up' : 'down', melodic = named.filter((v) => v === 'bass' || v === 'chords' || v === 'tune');
    if (melodic.length && (has(calm) || has(busy))) { for (const v of melodic) move(`${v}Busy`, has(calm) ? 'down' : much); continue; }
    if (way) for (const voice of named) move(voice, way);
    const player = named.length > 0 && !!way;
    if (player) last = way;
    if (part.includes('tempo') && !player && to === undefined) move('tempo', has(list('down lower')) ? 'down' : 'up');
    for (const [dial, [down, up]] of Object.entries(FEELS)) { const turn = has(TURNS) || (dial === 'space' && has(['dry'])); if (has(down)) move(dial as Dial, has(TURNS) ? 'up' : 'down'); else if (has(up)) move(dial as Dial, turn ? 'down' : 'up'); }
    if (!player) for (const [action, words] of Object.entries(BUTTONS)) if (has(words)) move(action as Action, 'do');
  }
  if (!found.size) for (const [words, moves] of PLACES) if (words.some((w) => all.includes(w))) { for (const [dial, way] of moves) move(dial, way); return answer(true); }
  return answer();
}
