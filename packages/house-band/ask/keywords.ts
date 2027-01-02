/**
 * What the model has to beat: a plain list of words, the way this is usually done without a model. It takes a request
 * apart at commas and joining words, and looks for a player or a feel in each part and a word that says which way.
 */
import { tempoIn, wordsOf, type Action, type Answer, type AskedVoice, type Dial, type Move, type Way } from './moves.ts';

const list = (words: string): string[] => words.split(' ');
const PLAYERS: Record<AskedVoice, string[]> = {
  kick: list('kick kicks'), clap: list('clap claps clapping snare'), hats: list('hat hats hihat hihats cymbal cymbals shaker'), hands: list('conga congas bongo bongos hands'), bass: list('bass bassline sub'),
  chords: list('chord chords piano keys synth synths pad pads'), tune: list('tune melody lead vocal vocals voice singing singer'), yours: list('my mine'), beat: list('drum drums beat percussion rhythm'),
};
const FEELS: Record<Dial, [down: string[], up: string[]]> = {
  tempo: [list('slow slower slowly'), list('fast faster quick quicker speed')],
  bright: [list('dark darker dull muffled mellow soft softer smooth muddy'), list('bright brighter crisp crisper sharp sharper clear treble')],
  space: [list('dry drier tight tighter close closer'), list('reverb echo spacious space deep deeper dreamy dreamier wet wetter big huge')],
  drums: [list('calm calmer simple simpler minimal sparse chill relaxed'), list('busy busier complex energy energetic')],
  mood: [list('sad sadder gloomy moody melancholy melancholic depressing'), list('happy happier warm warmer cheerful uplifting')],
};
const WAYS: [Way, string[]][] = [
  ['only', list('only just solo')], ['on', list('back unmute again')], ['off', list('no mute off remove kill cut lose without rid out stop')],
  ['down', list('down less quieter softer lower reduce')], ['up', list('up more louder boost raise increase')],
];
const BUTTONS: Record<Action, string[]> = { break: list('break breakdown'), drop: list('drop'), new: list('next skip another different new'), undo: list('undo revert'), reset: list('reset original normal') };
const TURNS = list('too less not'), APART = new Set(list('and but then , . + ; & plus'));

/** The player a request names, if it names one. */
export function playerIn(text: string): AskedVoice | null {
  if (/\bmy (own )?(notes?|tune|melody|part|riff|loop|pattern)\b/i.test(text)) return 'yours';
  const words = wordsOf(text);
  return (Object.entries(PLAYERS) as [AskedVoice, string[]][]).find(([v, names]) => v !== 'yours' && names.some((n) => words.includes(n)))?.[0] ?? null;
}

export function readKeywords(text: string): Answer {
  const parts: string[][] = [[]], found = new Map<string, Move>(), to = tempoIn(text);
  for (const w of wordsOf(text)) if (APART.has(w)) parts.push([]); else parts.at(-1)!.push(w);
  const move = (target: Move['target'], way: Way, rest: Partial<Move> = {}) => { if (!found.has(target)) found.set(target, { target, way, size: 'plain', sure: 1, ...rest }); };
  if (to !== undefined) move('tempo', 'to', { to });
  let last: Way | null = null;
  for (const part of parts) {
    const has = (words: readonly string[]) => words.some((w) => part.includes(w)), way: Way | null = part.includes('too') && has(['loud', 'much']) ? 'down' : WAYS.find(([, words]) => has(words))?.[0] ?? last;
    let player = false;
    for (const [voice, words] of Object.entries(PLAYERS)) if (has(words) && way) { move(voice as AskedVoice, way); player = true; }
    if (player) last = way;
    if (part.includes('tempo') && !player && to === undefined) move('tempo', has(list('down lower')) ? 'down' : 'up');
    for (const [dial, [down, up]] of Object.entries(FEELS)) { const turn = has(TURNS) || (dial === 'space' && has(list('no dry'))); if (has(down)) move(dial as Dial, has(TURNS) ? 'up' : 'down'); else if (has(up)) move(dial as Dial, turn ? 'down' : 'up'); }
    if (!player) for (const [action, words] of Object.entries(BUTTONS)) if (has(words)) move(action as Action, 'do');
  }
  return { moves: [...found.values()], guesses: [], outside: !found.size, seen: [] };
}
