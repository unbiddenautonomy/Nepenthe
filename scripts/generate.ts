/** Checks every data file, then writes what the pages need: posters, loops, fonts and the pictures for shared links. */
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { DataError, loadAll } from '../src/lib/load.ts';
import { drawCards } from './cards.ts';

let d: ReturnType<typeof loadAll>;
try {
  d = loadAll();
} catch (e) {
  if (!(e instanceof DataError)) throw e;
  console.error(`\nThe build stopped on a data file.\n${e.message}\n`);
  process.exit(1);
}
const find = (folder: string, file: string) => [join(folder, file), join(process.env.EXTRA_ROOMS ?? folder, file)].find(existsSync)!;
rmSync('public/media', { recursive: true, force: true });
mkdirSync('public/media', { recursive: true });
await Promise.all(d.projects.flatMap((p) => {
  const poster = find('posters', p.poster);
  const jobs: Promise<unknown>[] = [480, 800, 1280].map((w) => sharp(poster).resize({ width: w, height: Math.round(w * 0.625), fit: 'cover' }).webp({ quality: 78 }).toFile(`public/media/${p.id}-${w}.webp`));
  if (p.loop) cpSync(find('loops', p.loop), `public/media/${p.id}${p.loop.slice(p.loop.lastIndexOf('.'))}`);
  return jobs;
}));
mkdirSync('public/fonts', { recursive: true });
for (const name of ['inter', 'jetbrains-mono']) cpSync(`node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, `public/fonts/${name}.woff2`);
cpSync('fonts/mark.woff2', 'public/fonts/mark.woff2');
await drawCards(d, (p) => find('posters', p.poster));
console.log(`${d.projects.length} project files checked. ${d.projects.filter((p) => p.status === 'live').length} live, ${d.slider.length} in the slider.`);
