/** Builds one of the room's scripts into a page and opens it in headless Chromium, which brings a software GPU. */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { build } from 'vite';

/** The script and everything it imports, as one piece of text. */
export async function bundle(entry: URL): Promise<string> {
  const made = await build({ configFile: false, logLevel: 'warn', root: fileURLToPath(new URL('../../packages/swarm-school', import.meta.url)), build: { write: false, minify: false, target: 'es2022', lib: { entry: fileURLToPath(entry), formats: ['iife'], name: 'swarm' } } });
  const output = (Array.isArray(made) ? made : [made]).flatMap((m) => ('output' in m ? m.output : [])).find((o) => o.type === 'chunk');
  if (!output || output.type !== 'chunk') throw new Error(`${entry.pathname} built nothing.`);
  return output.code;
}

/** Runs `use` with a page that holds this HTML. WebGPU is only offered to a page from a safe place, and localhost is one. */
export async function withPage<T>(html: string, use: (page: Page) => Promise<T>, gpu = true): Promise<T> {
  const server = createServer((_, answer) => { answer.setHeader('content-type', 'text/html; charset=utf-8'); answer.end(html); });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const local = '/opt/pw-browsers/chromium', browser = await chromium.launch({ args: gpu ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'] : ['--disable-features=WebGPU'], ...(existsSync(local) ? { executablePath: local } : { channel: 'chromium' }) });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error(`The page failed: ${e.message}`));
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    return await use(page);
  } finally { await browser.close(); server.close(); }
}
export const pageOf = (script: string): string => `<!doctype html><meta charset="utf-8"><title>Swarm school check</title><script>${script.replaceAll('</script', '<\\/script')}</script>`;
