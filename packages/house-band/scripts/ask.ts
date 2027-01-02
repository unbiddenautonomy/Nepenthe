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
import { written, writtenMove, type Answer, type Move } from '../ask/moves.ts';
import { Reader } from '../ask/read.ts';

const at = (path: string) => new URL(path, import.meta.url), args = process.argv.slice(2), after = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
export interface Request { text: string; right: string[] }
export const requests = (name: string): Request[] => readFileSync(at(`../ask/data/${name}.txt`), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [text, right] = l.split(' | ') as [string, string]; return { text, right: right.split(' / ').map((r) => r.trim()) }; });
/** Whether an answer is one of the right ones. A move written with ~ may be there or not, and `?` is no move at all. */
export function fits(moves: readonly Move[], right: readonly string[]): boolean {
  const got = moves.filter((m) => m.target !== 'scene').map(writtenMove);
  return right.some((r) => { const all = r.split(/\s+/).filter((m) => m !== '?' && m !== '~scene'), must = all.filter((m) => m[0] !== '~'), may = new Set(all.map((m) => m.replace('~', ''))); return must.every((m) => got.includes(m)) && got.every((m) => may.has(m)) && (got.length > 0 || !all.length); });
}
export const loadReader = (file = after('--model') ?? at('../ask/model/band.bin')): Reader => { const b = readFileSync(file); return new Reader(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
/** What the page says about the model: its size, its score on the held-back requests, and some that it gets wrong. */
export function facts(reader: Reader): object {
  const tests = requests('held-back'), model = scoreOf((t) => reader.read(t), tests), list = scoreOf(readKeywords, tests), count = (right: number) => Math.round(right * tests.length);
  return { size: statSync(at('../ask/model/band.bin')).size, requests: tests.length, right: count(model.right), list: count(list.right), misses: model.misses.slice(0, 3).map((m) => m.slice(0, 64).trim()) };
}
export function scoreOf(read: (text: string) => Answer, tests: readonly Request[]): { right: number; misses: string[] } {
  const misses = tests.flatMap(({ text, right }) => { const { moves } = read(text); return fits(moves, right) ? [] : [`${text.padEnd(64)} ${written(moves).padEnd(24)} wanted ${right.join(' / ')}`]; });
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
