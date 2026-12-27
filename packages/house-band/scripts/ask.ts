/**
 * Scores what reads the visitors' requests, on requests it never saw in training.
 *   node scripts/ask.ts                     the model on the page against the keyword list, on the held-back requests
 *   node scripts/ask.ts --misses            the same, with every one the model gets wrong
 *   node scripts/ask.ts --file tuning       on the requests used while the model was made
 *   node scripts/ask.ts --write             also writes the score down for the page, in ask/model/facts.json
 *   node scripts/ask.ts --try "slow it"     what it makes of one request
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { readKeywords } from '../ask/keywords.ts';
import { written, type Answer } from '../ask/moves.ts';
import { Reader } from '../ask/read.ts';

const at = (path: string) => new URL(path, import.meta.url), args = process.argv.slice(2), after = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
export interface Request { text: string; right: string[] }
const tidy = (moves: string) => moves.trim().split(/\s+/).sort().join(' ');
export const requests = (name: string): Request[] => readFileSync(at(`../ask/data/${name}.txt`), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [text, right] = l.split(' | ') as [string, string]; return { text, right: right.split(' / ').map(tidy) }; });
export const loadReader = (file = after('--model') ?? at('../ask/model/band.bin')): Reader => { const b = readFileSync(file); return new Reader(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
/** What the page says about the model: its size, its score on the held-back requests, and some that it gets wrong. */
export function facts(reader: Reader): object {
  const tests = requests('held-back'), model = scoreOf((t) => reader.read(t), tests), list = scoreOf(readKeywords, tests), count = (right: number) => Math.round(right * tests.length);
  return { size: statSync(at('../ask/model/band.bin')).size, requests: tests.length, right: count(model.right), list: count(list.right), misses: model.misses.slice(0, 3).map((m) => m.slice(0, 64).trim()) };
}
export function scoreOf(read: (text: string) => Answer, tests: readonly Request[]): { right: number; misses: string[] } {
  const misses = tests.flatMap(({ text, right }) => { const got = written(read(text).moves); return right.includes(got) ? [] : [`${text.padEnd(64)} ${got.padEnd(24)} wanted ${right.join(' / ')}`]; });
  return { right: (tests.length - misses.length) / tests.length, misses };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const reader = loadReader(), one = after('--try');
  if (one) console.log(JSON.stringify(reader.read(one), null, 1));
  else {
    const tests = requests(after('--file') ?? 'held-back'), model = scoreOf((t) => reader.read(t), tests), list = scoreOf(readKeywords, tests), began = performance.now();
    for (const { text } of tests) reader.read(text);
    console.log(`${tests.length} requests. The model gets ${(model.right * 100).toFixed(1)}% right and the keyword list ${(list.right * 100).toFixed(1)}%. Reading one takes ${((performance.now() - began) / tests.length).toFixed(1)} ms.`);
    if (args.includes('--write')) writeFileSync(at('../ask/model/facts.json'), `${JSON.stringify(facts(loadReader(at('../ask/model/band.bin'))), null, 2)}\n`);
    if (args.includes('--misses')) console.log(model.misses.join('\n'));
    if (args.includes('--list-misses')) console.log(list.misses.join('\n'));
  }
}
