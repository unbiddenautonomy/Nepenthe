/**
 * Draws the icon a phone keeps on its home screen: three candles in a lit window of the wall. Run it after changing the drawing,
 * and keep what it makes. Usage: node scripts/icon.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const OUT = join(import.meta.dirname, '../public');
/** Everything that matters is inside the middle four fifths, because some phones cut the corners round. */
const candle = (x: number, top: number, bottom: number, from: number, to: number, fill: string, wick = fill) => `<path d="M${x} ${top}V${bottom}" stroke="${wick}" stroke-width="9" stroke-linecap="round"/><rect x="${x - 27}" y="${from}" width="54" height="${to - from}" rx="9" fill="${fill}"/>`;
const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
  <linearGradient id="wall" x2="0" y2="1"><stop stop-color="#1b2a45"/><stop offset="1" stop-color="#080e19"/></linearGradient>
  <linearGradient id="lit" x2="0" y2="1"><stop stop-color="#e4f2ff"/><stop offset="1" stop-color="#4aa8ff"/></linearGradient>
  <radialGradient id="glow"><stop stop-color="#2f9bff" stop-opacity=".55"/><stop offset="1" stop-color="#2f9bff" stop-opacity="0"/></radialGradient></defs>
  <rect width="512" height="512" fill="url(#wall)"/><circle cx="256" cy="270" r="236" fill="url(#glow)"/>
  ${candle(156, 236, 398, 272, 366, '#5d7396')}${candle(256, 176, 344, 214, 312, '#a9bdd9')}${candle(356, 108, 292, 144, 256, 'url(#lit)', '#8cc8ff')}
</svg>`;

mkdirSync(OUT, { recursive: true });
const path = process.env['CHROMIUM_PATH'], browser = await chromium.launch(path ? { executablePath: path } : {});
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${drawing}`);
  writeFileSync(join(OUT, `icon-${size}.png`), await page.screenshot());
}
await browser.close();
