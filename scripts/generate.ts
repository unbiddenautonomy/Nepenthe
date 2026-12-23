/** Checks every data file, then writes what the pages need: tokens, posters, loops and fonts. */
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { DataError, loadAll } from '../src/lib/load.ts';

let d: ReturnType<typeof loadAll>;
try {
  d = loadAll();
} catch (e) {
  if (!(e instanceof DataError)) throw e;
  console.error(`\nThe build stopped on a data file.\n${e.message}\n`);
  process.exit(1);
}
const { plaster, ink, brass } = d.chart.structure;
writeFileSync('src/styles/tokens.css', `/* Written by scripts/generate.ts from paint.yaml. Do not edit. Both modes read it. */
:root { --plaster: ${plaster}; --ink: ${ink}; --brass: ${brass}; --fixed-plaster: ${plaster}; --fixed-ink: ${ink}; }
@media (prefers-color-scheme: dark) { :root { --plaster: ${ink}; --ink: ${plaster}; } }
${d.projects.map((p) => `[data-paint='${p.id}'] { --wall: ${p.colours.wall}; --accent: ${p.colours.accent}; --on-wall: ${p.colours.onWall}; --on-accent: ${p.colours.onAccent}; --face-width: ${p.face?.[0] ?? 100}%; --face-weight: ${p.face?.[1] ?? 700}; }`).join('\n')}
`);

const find = (folder: string, file: string) => [join(folder, file), join(process.env.EXTRA_ROOMS ?? folder, file)].find(existsSync)!;
rmSync('public/media', { recursive: true, force: true });
mkdirSync('public/media', { recursive: true });
await Promise.all(d.projects.flatMap((p) => {
  const poster = find('posters', p.poster);
  const jobs: Promise<unknown>[] = [480, 800, 1280].map((w) => sharp(poster).resize({ width: w, height: Math.round(w * 0.75), fit: 'cover' }).webp({ quality: 78 }).toFile(`public/media/${p.id}-${w}.webp`));
  if (p.loop) cpSync(find('loops', p.loop), `public/media/${p.id}${p.loop.slice(p.loop.lastIndexOf('.'))}`);
  return jobs;
}));
mkdirSync('public/fonts', { recursive: true });
for (const [pkg, file, name] of [
  ['bricolage-grotesque', 'bricolage-grotesque-latin-wdth-normal', 'bricolage'],
  ['atkinson-hyperlegible-next', 'atkinson-hyperlegible-next-latin-wght-normal', 'atkinson'],
  ['atkinson-hyperlegible-mono', 'atkinson-hyperlegible-mono-latin-wght-normal', 'atkinson-mono'],
]) cpSync(`node_modules/@fontsource-variable/${pkg}/files/${file}.woff2`, `public/fonts/${name}.woff2`);
console.log(`${d.projects.length} project files checked. ${d.projects.filter((p) => p.status === 'live').length} live, ${d.tuner.length} on the first screen.`);
