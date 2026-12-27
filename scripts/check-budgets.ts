/** Fails the build when Home or a project page outgrows its budget, or reaches for something early. A room of our own keeps its own budget when it is built, and here it has to be in its place. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadAll } from '../src/lib/load.ts';
const LIMIT = 60 * 1024;
const problems: string[] = [];
const seen = (file: string, done = new Set<string>()): Set<string> => {
  if (done.has(file)) return done;
  done.add(file);
  for (const m of readFileSync(join('dist', file), 'utf8').matchAll(/(?:from|import)\s*["']\.\/([\w.-]+\.js)["']/g)) seen(join(file, '..', m[1]!), done);
  return done;
};
const pages = ['index.html', 'work.html', 'with-me.html', ...readdirSync('dist/p').map((f) => `p/${f}`)].filter((f) => existsSync(join('dist', f)));
let most = 0;
for (const page of pages) {
  const html = readFileSync(join('dist', page), 'utf8');
  const scripts = new Set<string>();
  for (const m of html.matchAll(/<script[^>]+src="\/([^"]+)"/g)) seen(m[1]!, scripts);
  const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('');
  const size = [...scripts].reduce((n, s) => n + gzipSync(readFileSync(join('dist', s))).length, gzipSync(inline).length);
  most = Math.max(most, size);
  if (size > LIMIT) problems.push(`${page} loads ${(size / 1024).toFixed(1)} KB of script; the limit is 60 KB`);
  if (/<iframe/.test(html)) problems.push(`${page} opens a project before a tap`);
  if (/<video[^>]*\ssrc=/.test(html)) problems.push(`${page} loads a loop before it is needed`);
  if (/<(?:script|link|img)[^>]+(?:src|href)="https?:/.test(html)) problems.push(`${page} loads something from another site`);
  if (/github\.com/i.test(html)) problems.push(`${page} links to source code`);
  for (const m of html.matchAll(/<img[^>]*>/g)) if (!/\swidth=/.test(m[0]) || !/\salt/.test(m[0])) problems.push(`${page} has an image without a size or a description`);
}
const rooms = loadAll().projects.filter((p) => p.way === 'native' && p.status === 'live');
for (const { id, entry } of rooms) {
  const page = join('dist', entry!.split('?')[0]!, 'index.html');
  if (!existsSync(page)) { problems.push(`${id} is live, and ${page} is not there. Run "npm run rooms" before the build`); continue; }
  const html = readFileSync(page, 'utf8');
  if (/<(?:script|link|img)[^>]+(?:src|href)="(?:https?:)?\/\//.test(html)) problems.push(`${id} loads something from another site`);
  if (/github\.com/i.test(html)) problems.push(`${id} links to source code`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Budgets hold on ${pages.length} pages and ${rooms.length} of our own rooms. The heaviest loads ${(most / 1024).toFixed(1)} KB of script.`);
