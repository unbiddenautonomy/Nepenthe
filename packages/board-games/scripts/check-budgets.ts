/** Fails the build when the page, the 3D board or a theme outgrows its budget, or a theme folder breaks a rule. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { houseProblems, themeFolders, themeProblems } from './theme-rules.ts';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), out = process.env.OUT_DIR ?? at('../../../public/play/board-games'), problems: string[] = [], kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
const html = readFileSync(join(out, 'index.html'), 'utf8'), files = readdirSync(join(out, 'assets'));
const text = (f: string) => readFileSync(join(out, 'assets', f), 'utf8'), size = (list: Iterable<string>) => [...list].reduce((n, f) => n + gzipSync(text(f)).length, 0);
/** A script and everything it needs before it can start. */
const needs = (f: string, done = new Set<string>()) => { if (done.has(f)) return done; done.add(f); for (const m of text(f).matchAll(/(?:from|import)\s*["']\.\/([\w.-]+\.js)["']/g)) needs(m[1]!, done); return done; };
const first = new Set([...html.matchAll(/(?:src|href)="[^"]*\/assets\/([\w.-]+\.js)"/g)].flatMap((m) => [...needs(m[1]!)]));
const solid = new Set(files.filter((f) => /^(room|GLTFLoader|meshopt_decoder[\w.]*)-.*\.js$/.test(f)).flatMap((f) => [...needs(f)]).filter((f) => !first.has(f)));
const limit = (what: string, n: number, most: number) => { if (!n || n > most) problems.push(`${what} is ${kb(n)}; the limit is ${kb(most)}`); return `${what} ${kb(n)} of ${kb(most)}`; };
const told = [limit('Script before the first move', size(first), 90 * 1024), limit('3D script', size(solid), 230 * 1024)];
if (/(?:src|href)="https?:/.test(html)) problems.push('the page loads something from another site');
if (files.some((f) => f.endsWith('.map'))) problems.push('source maps are in the build');
const themes = process.env.THEMES_DIR ?? at('../themes');
problems.push(...houseProblems(join(themes, 'house-set')));
for (const dir of themeFolders(themes)) {
  const t = await themeProblems(dir);
  problems.push(...t.problems);
  told.push(`${t.theme.name} ${kb(t.weight.phone)} on a phone and ${kb(t.weight.laptop)} on a laptop`);
}
if (!existsSync(join(out, 'index.html'))) problems.push('nothing was built');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Board games: budgets hold. ${told.join('. ')}.`);
