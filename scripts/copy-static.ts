/**
 * Builds each project shown as a copy, from its pinned commit, into public/play/<id>/.
 * The project's repository is only read. Its source stays in .scratch and is never committed.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAll } from '../src/lib/load.ts';
import { fetchPinned, run } from './pinned.ts';

for (const p of loadAll().projects.filter((p) => p.way === 'copy' && p.status === 'live')) {
  const out = join('public/play', p.id);
  const stamp = join(out, '.commit');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === p.pin!.commit) { console.log(`${p.id}: already built from ${p.pin!.commit.slice(0, 7)}`); continue; }
  const dir = fetchPinned(p.id, p.pin!);
  run('npm', ['ci', '--no-audit', '--no-fund'], dir);
  run('npm', ['run', 'build'], dir);
  if (!existsSync(join(dir, 'dist/index.html'))) throw new Error(`${p.id}: the build made no dist/index.html`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(dir, 'dist'), out, { recursive: true });
  writeFileSync(stamp, p.pin!.commit);
  console.log(`${p.id}: built from ${p.pin!.commit.slice(0, 7)}`);
}
