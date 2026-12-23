/** Draws a stand-in poster in a project's own colours, until its app is recorded. Usage: node scripts/blank-poster.ts <id> */
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import sharp from 'sharp';
import { resolvePair } from '../src/lib/paint.ts';
for (const id of process.argv.slice(2)) {
  const room = parse(readFileSync(`rooms/${id}.yaml`, 'utf8'));
  const c = resolvePair(parse(readFileSync('paint.yaml', 'utf8')), room.paint, id);
  const lines = Array.from({ length: 9 }, (_, i) => `<path d="M${-200 + i * 190} 960 L${280 + i * 190} 0" stroke="${c.onWall}" stroke-opacity=".16" stroke-width="3"/>`).join('');
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960"><rect width="100%" height="100%" fill="${c.wall}"/>${lines}<rect x="560" y="400" width="160" height="160" fill="${c.accent}" stroke="${c.onWall}" stroke-width="6"/></svg>`)).webp({ quality: 88 }).toFile(`posters/${id}.webp`);
}
