/** Serves the built room on this machine and opens it in a browser without a window. After Swarm school's helper. */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit, type Browser } from 'playwright-core';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.rsw': 'application/octet-stream', '.webp': 'image/webp' };
export const BUILT = fileURLToPath(new URL('../../public/play/robot-school', import.meta.url));
export const PLACE = '/play/robot-school/';
export type BrowserName = 'chromium' | 'firefox' | 'webkit';

/** Runs `use` with a browser and the address of the room. `extra` answers for paths that the build does not hold. ROOM_AT opens the room at a real address, and serves nothing here. */
export async function withRoom<T>(use: (browser: Browser, address: string) => Promise<T>, { name = 'chromium' as BrowserName, extra = (_path: string): string | null => null } = {}): Promise<T> {
  const local = '/opt/pw-browsers/chromium', kind = { chromium, firefox, webkit }[name], away = process.env['ROOM_AT'];
  const launch = () => kind.launch(name === 'chromium' ? (existsSync(local) ? { executablePath: local } : { channel: 'chromium' }) : {});
  if (away) { const browser = await launch(); try { return await use(browser, new URL(PLACE, away).href); } finally { await browser.close(); } }
  if (!existsSync(join(BUILT, 'index.html'))) throw new Error('Build the room first: npm run build -w @nepenthe/robot-school');
  const server = createServer((asked, answer) => {
    const path = new URL(asked.url ?? '/', 'http://localhost').pathname, more = extra(path), inside = normalize(path.slice(PLACE.length) || 'index.html'), file = join(BUILT, inside);
    if (more !== null) { answer.setHeader('content-type', TYPES[extname(path)] ?? TYPES['.html']!); answer.end(more); return; }
    if (!path.startsWith(PLACE) || inside.startsWith('..') || !existsSync(file)) { answer.statusCode = 404; answer.end(); return; }
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream'); answer.end(readFileSync(file));
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const browser = await launch();
  try { return await use(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}${PLACE}`); } finally { await browser.close(); server.close(); }
}
