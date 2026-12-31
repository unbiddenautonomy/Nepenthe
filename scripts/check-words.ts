/**
 * Reads everything the build made and stops when words from outside the chosen words file reached it:
 * a personal name while the site says "we", a page that is switched off, a project called by a word the file does not use,
 * a name spelled in other capitals, or a gap that was never filled in.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadAll } from '../src/lib/load.ts';
import { OWNER, PERSONAL, withoutAddressName } from '../src/lib/words.ts';

const { words, site, projects } = loadAll();
const problems: string[] = [];
const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
if (words.voice === 'we')
  for (const file of [...files, ...readdirSync('worker').filter((f) => f.endsWith('.ts')).map((f) => join('worker', f)), 'wrangler.jsonc']) {
    const never = file.startsWith(join('dist', 'play')) ? OWNER : PERSONAL;
    const found = file.match(never) ?? withoutAddressName(readFileSync(file, 'latin1'), site.address_shows).match(never);
    if (found) problems.push(`${file} has "${found[0]}" in it, and the words are "${site.words}"`);
  }

const withMe = words.settings.pages.with_me;
if (existsSync('dist/with-me.html') !== withMe) problems.push(`dist/with-me.html is ${withMe ? 'missing' : 'there'}, and with_me is ${withMe}`);
const plain = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** A project's own file may use any word it likes. */
const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const theirs = projects.flatMap(strings).filter((s) => /\bprojects?\b/i.test(s));
const spelled = new RegExp(words.name.replace(/[^\w]/g, '\\$&'), 'gi');
for (const file of files.filter((f) => f.endsWith('.html') && !/^dist.(play|test)/.test(f))) {
  const html = readFileSync(file, 'utf8');
  if (!withMe && /href="\/with-me/.test(html)) problems.push(`${file} links to /with-me, which is switched off`);
  // What a visitor can read, hear or see in a preview.
  const labels = [...html.matchAll(/\s(?:content|aria-label|placeholder|alt|title|value|data-(?:words|sent|one|many))="([^"]*)"/g)].map((m) => m[1]!).filter((t) => !t.startsWith('http'));
  const seen = plain([html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<\/?b>/g, '').replace(/<[^>]*>/g, ' '), ...labels].join('\n'));
  for (const [name] of seen.matchAll(spelled)) if (name !== words.name) problems.push(`${file} spells the name "${name}"`);
  if (words.thing.one !== 'project' && /\bprojects?\b/i.test(theirs.reduce((s, line) => s.replaceAll(line, ''), seen))) problems.push(`${file} says "project", and the words call it "${words.thing.one}"`);
  const gap = seen.match(/\{(?:things?|name|project)\}/i);
  if (gap) problems.push(`${file} still has ${gap[0]} in it`);
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`The site speaks as ${words.name}, from words/${site.words}.yaml. ${files.length} files hold nothing else.`);
