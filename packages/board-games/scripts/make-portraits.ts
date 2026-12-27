/**
 * Draws the pieces for the flat board, from the same models, stones and light as the 3D one.
 *
 *   node scripts/make-portraits.ts [theme]
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { build } from 'vite';
import { openSite } from '../checks/open.ts';
import type { Theme } from '../themes/types.ts';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), only = process.argv[2], out = mkdtempSync(join(tmpdir(), 'portraits-'));
await build({ configFile: false, root: at('portraits'), base: './', logLevel: 'error', build: { outDir: out, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 } });
const site = await openSite(out);
const jobs: { id: string; stone?: string; side: 0 | 1; name: string }[] = [];
for (const id of ['marble', 'wooden', 'precious-stones']) {
  if (only && only !== id) continue;
  const t = ((await import(`../themes/${id}/theme.ts`)) as { default: Theme }).default;
  mkdirSync(at(`../themes/${id}/flat`), { recursive: true });
  jobs.push({ id, side: 0, name: t.flat.lightSheet }, ...(t.stones ? t.stones.map((s) => ({ id, stone: s.id, side: 1 as const, name: s.sheet })) : [{ id, side: 1 as const, name: t.flat.darkSheet }]));
}
await Promise.all([0, 1, 2].map(async () => {
  const page = await site.blank();
  page.on('pageerror', (e) => console.error(e.message));
  await page.goto(site.root);
  await page.waitForFunction(() => 'sheet' in window);
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const url = await page.evaluate((x) => (window as never as { sheet(a: string, b: string | undefined, c: number, d: number): Promise<string> }).sheet(x.id, x.stone, x.side, 384), j), full = Buffer.from(url.split(',')[1]!, 'base64'), { width } = await sharp(full).metadata(), said: string[] = [];
    // Drawn at twice the size and more, then made smaller, so the edges are clean.
    for (const [end, square, quality] of [['', 192, 84], ['.small', 128, 78]] as const) { const f = await sharp(full).resize(Math.round((width! * square) / 384)).webp({ quality, alphaQuality: 90, effort: 6 }).toFile(at(`../themes/${j.id}/flat/${j.name}${end}.webp`)); said.push(`${Math.round(f.size / 1024)} KB`); }
    console.log(`${j.id}/${j.name}: ${said.join(', small ')}`);
  }
}));
await site.close();
rmSync(out, { recursive: true });
