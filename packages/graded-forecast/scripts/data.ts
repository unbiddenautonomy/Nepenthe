/**
 * Puts the last snapshot of the page's files into the site: `node scripts/data.ts TO [FROM]`.
 * The daily job leaves one a week on the branch `forecast-site`. FROM is a folder to copy instead.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { Today } from '../core/pack.ts';

const BRANCH = 'forecast-site', root = join(import.meta.dirname, '../../..');
const [to, given] = process.argv.slice(2);
if (!to) throw new Error('Say where the files go.');
const git = (...words: string[]) => execFileSync('git', ['-C', root, ...words], { maxBuffer: 1 << 28 });

const spare = mkdtempSync(join(tmpdir(), 'forecast-'));
try {
  if (given) cpSync(given, spare, { recursive: true });
  else {
    git('fetch', '-q', '--depth', '1', 'origin', BRANCH);
    execFileSync('tar', ['-x', '-C', spare], { input: git('archive', '--format=tar', 'FETCH_HEAD') });
  }
  for (const name of ['today.json', 'league.json', 'failures.json', 'status.json', 'columns.json', 'trees.json', 'models.json', 'forecast.json', 'map/ai-temperature.bin', 'city/delhi.bin']) {
    if (!existsSync(join(spare, name))) throw new Error(`${name} is not in the snapshot.`);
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
