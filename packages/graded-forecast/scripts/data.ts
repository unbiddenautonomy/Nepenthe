/**
 * Puts the last snapshot of the page's files into the site: `node scripts/data.ts TO [FROM]`.
 * The daily job leaves one a week on the branch `forecast-site`. FROM is a folder to copy instead. While the branch is not
 * there, or is older than this page and lacks a file, the page gets the few files that the tests use, and it says so.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { Today } from '../core/pack.ts';
import places from '../places.json' with { type: 'json' };

const BRANCH = 'forecast-site', root = join(import.meta.dirname, '../../..');
const [to, given] = process.argv.slice(2);
if (!to) throw new Error('Say where the files go.');
const git = (...words: string[]) => execFileSync('git', ['-C', root, ...words], { maxBuffer: 1 << 28 });

const spare = mkdtempSync(join(tmpdir(), 'forecast-'));
try {
  if (given) cpSync(given, spare, { recursive: true });
  else if (git('ls-remote', '--heads', 'origin', BRANCH).length) {
    git('fetch', '-q', '--depth', '1', 'origin', BRANCH);
    execFileSync('tar', ['-x', '-C', spare], { input: git('archive', '--format=tar', 'FETCH_HEAD') });
  }
  const lacks = ['today.json', 'league.json', 'league-rain.json', 'failures.json', 'status.json', 'columns.json', 'others.json', 'trees.json', 'models.json', 'grove.json', 'workshop.json', 'workshop.bin', 'forecast.json', ...['ai', 'physics'].flatMap((model) => ['temperature', 'east', 'north', 'rain'].map((layer) => `map/${model}-${layer}.bin`)), ...places.flatMap((p) => [`city/${p.id}.bin`, `others/${p.id}.bin`])].filter((name) => !existsSync(join(spare, name)));
  if (lacks.length && given) throw new Error(`${given} lacks ${lacks.join(', ')}.`);
  if (lacks.length) {
    // The line that GitHub shows above a build.
    console.log(`::warning::The branch ${BRANCH} lacks ${lacks.length} of the page's files, such as ${lacks[0]}. The page gets the sample that its tests use.`);
    rmSync(spare, { recursive: true, force: true });
    cpSync(join(import.meta.dirname, '../tests/fixture'), spare, { recursive: true });
    const today = join(spare, 'today.json');
    writeFileSync(today, JSON.stringify({ ...(JSON.parse(readFileSync(today, 'utf8')) as Today), sample: true } satisfies Today));
  }
  // All of it is there, so the old copy can go.
  rmSync(to, { recursive: true, force: true });
  mkdirSync(dirname(resolve(to)), { recursive: true });
  cpSync(spare, to, { recursive: true });
  const { run, made_at } = JSON.parse(readFileSync(join(to, 'today.json'), 'utf8')) as Today;
  console.log(`The page's files are in ${to}: the run of ${run}, packed at ${made_at}.`);
} finally {
  rmSync(spare, { recursive: true, force: true });
}
