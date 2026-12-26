/** Builds a page and folds it into one HTML file, with its styles, scripts and fonts inside, so it can be opened or shared anywhere. Usage: node proofs/one-file.ts [page] [out] */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { build } from 'vite';

const here = join(import.meta.dirname, '..'), root = join(here, 'dist/one'), [page = 'proofs/trade.html', out = join(here, 'dist/one-file.html')] = process.argv.slice(2);
process.env['PAGE'] = page;
process.env['OUT_DIR'] = root;
await build({ configFile: join(here, 'vite.config.ts'), root: here, logLevel: 'warn' });
const read = (from: string, to: string) => readFileSync(resolve(root, dirname(from), to), 'utf8');
let html = readFileSync(join(root, page), 'utf8'), scripts = '';
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href: string) => {
  const css = read(page, href).replace(/url\(([^)]+\.woff2)\)/g, (_all, file: string) => `url(data:font/woff2;base64,${readFileSync(resolve(root, dirname(page), dirname(href), file.replace(/^["']|["']$/g, ''))).toString('base64')})`);
  return `<style>${css}</style>`;
}).replace(/<link rel="modulepreload"[^>]*>/g, '').replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src: string) => {
  const code = read(page, src);
  if (/^import\b|\bfrom ?["']\.\//m.test(code.slice(0, 2000))) throw new Error(`${src} loads other files, and one page cannot hold them`);
  scripts += `<script type="module">${code.replaceAll('</script', '<\\/script')}</script>`;
  return '';
}).replace('</body>', () => `${scripts}</body>`);
mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(out, html);
console.log(`Written to ${resolve(out)}, ${(html.length / 1024).toFixed(0)} kB`);
