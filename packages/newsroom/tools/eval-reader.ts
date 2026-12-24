/**
 * Scores both readers on the held-back headlines and writes their numbers for the bench plate. Usage: node tools/eval-reader.ts
 * The held-back sets are only ever read here. Nothing is chosen by them.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chances, judge, labelOf, openHead, type HeadFile } from '../reader/head.ts';
import { MODEL } from '../reader/model.ts';
import { unnamed } from '../reader/rooms.ts';
import type { Label, Verdict } from '../reader/verdict.ts';
import { readWords } from '../reader/words.ts';
import { readSet, training, type Example } from './data.ts';
import { embedder } from './embed.ts';

const head = openHead(JSON.parse(readFileSync(new URL('../reader/head.json', import.meta.url), 'utf8')) as HeadFile), embed = await embedder();
/** The label a verdict amounts to. The model calls a line neutral when neutral is likeliest, which its score alone does not show. */
type Read = { verdict: Verdict; label: Label };

async function score(set: Example[]) {
  const vectors = await embed(set.map((e) => unnamed(e.text)));
  const model: Read[] = set.map((e, i) => ({ verdict: judge(e.text, vectors[i]!, head), label: labelOf(chances(vectors[i]!, head.weights)) }));
  const words: Read[] = set.map((e) => { const verdict = readWords(e.text); return { verdict, label: verdict.score > 0 ? 'good' : verdict.score < 0 ? 'bad' : 'neutral' }; });
  const share = (n: number) => Math.round(1000 * n / set.length) / 10;
  const summary = (reads: Read[]) => ({
    right: share(reads.filter((r, i) => r.label === set[i]!.label).length),
    /** Good read as bad, or bad as good. */
    backwards: share(reads.filter((r, i) => r.label !== 'neutral' && set[i]!.label !== 'neutral' && r.label !== set[i]!.label).length),
    room: share(reads.filter((r, i) => r.verdict.ticker === set[i]!.ticker).length),
  });
  return { headlines: set.length, model: summary(model), words: summary(words), reads: model };
}

const plain = readSet('plain'), hard = readSet('hard'), [p, h] = [await score(plain), await score(hard)];
const wrong = [...plain.map((e, i) => ({ e, r: p.reads[i]! })), ...hard.map((e, i) => ({ e, r: h.reads[i]! }))].filter(({ e, r }) => e.label !== 'neutral' && r.verdict.score * (e.label === 'good' ? 1 : -1) < 0);
const misread = wrong.sort((a, b) => Math.abs(b.r.verdict.score) - Math.abs(a.r.verdict.score)).slice(0, 10).map(({ e, r }) => ({ text: e.text, truth: e.label, set: e.set, score: r.verdict.score }));
const { reads: _p, ...plainRow } = p, { reads: _h, ...hardRow } = h;
const bench = { model: MODEL.name, revision: MODEL.revision, licence: MODEL.licence, trained_on: training().length, written_by: 'one author, for this room', labels_checked: false, plain: plainRow, hard: hardRow, misread };
writeFileSync(new URL('../reader/bench.json', import.meta.url), `${JSON.stringify(bench, null, 1)}\n`);
console.log(JSON.stringify(bench, null, 1));
