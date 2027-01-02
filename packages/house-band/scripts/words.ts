/**
 * Holds the words the model points at against the ones a person would underline, in ask/data/words.txt.
 *   node scripts/words.ts [--model file]
 */
import { readFileSync } from 'node:fs';
import { wordsOf } from '../ask/moves.ts';
import type { Reader } from '../ask/read.ts';
import { loadReader } from './ask.ts';

export function pointed(reader: Reader): { all: number; wrong: string[] } {
  const lines = readFileSync(new URL('../ask/data/words.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  return { all: lines.length, wrong: lines.flatMap((line) => {
    const [text, says] = line.split(' | ') as [string, string], may = new Map(says.split(';').map((s) => { const [target, ...words] = s.trim().split(' ') as [string, ...string[]]; return [target, words]; })), { moves } = reader.read(text), words = wordsOf(text);
    const off = moves.filter((m) => !may.get(m.target)?.includes(words[m.at ?? -1] ?? ''));
    return off.length || !moves.length ? [`${text}: ${moves.length ? off.map((m) => `${m.target} from ${m.word}`).join(', ') : 'nothing underlined'}`] : [];
  }) };
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const { all, wrong } = pointed(loadReader()); console.log(`${all - wrong.length} of ${all} requests have the right words underlined.${wrong.map((w) => `\n${w}`).join('')}`); }
