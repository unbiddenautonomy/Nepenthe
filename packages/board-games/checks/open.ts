/** Serves the built page on this machine and opens a browser on it, or on the page at `address`. BROWSER picks chromium, firefox or webkit. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit, type BrowserContextOptions, type Page } from 'playwright-core';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
export const NAME = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';

export async function openSite(built = fileURLToPath(new URL('../../../public/play/board-games', import.meta.url)), address = '') {
  if (!address && !existsSync(join(built, 'index.html'))) throw new Error('Build the page first: npm run build -w packages/board-games');
  const server = createServer(async (q, r) => {
    const path = new URL(q.url!, 'http://x').pathname.replace(/^\/play\/board-games\//, '') || 'index.html';
    try {
      const body = await readFile(join(built, path)), type = TYPES[extname(path)] ?? 'application/octet-stream', packed = /html|javascript|css/.test(type);
      r.writeHead(200, { 'content-type': type, ...(packed ? { 'content-encoding': 'gzip' } : {}) }).end(packed ? gzipSync(body) : body);
    } catch { r.writeHead(404).end(); }
  });
  await new Promise<void>((ok) => server.listen(0, ok));
  const root = `${address || `http://localhost:${(server.address() as { port: number }).port}`}/play/board-games/`;
  const own = [process.env.CHROME, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  const browser = NAME === 'chromium' ? await chromium.launch({ ...(own ? { executablePath: own } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }) 
    // Firefox draws 3D in software only when told to, and only with a screen, which `xvfb-run` supplies in CI.
    : NAME === 'firefox' ? await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true } }) : await webkit.launch();
  return {
    root,
    /** Opens the page and collects its errors. */
    async page(query: string, options: BrowserContextOptions = {}): Promise<Page & { errors: string[] }> {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options }), page = await context.newPage(), errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(30_000);
      await page.goto(root + query);
      await page.waitForSelector('.board .place');
      return Object.assign(page, { errors });
    },
    async blank(options: BrowserContextOptions = {}) { return (await browser.newContext(options)).newPage(); },
    async close() { await browser.close(); server.close(); },
  };
}
export type Site = Awaited<ReturnType<typeof openSite>>;
