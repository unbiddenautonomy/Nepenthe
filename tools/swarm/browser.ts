/** Builds one of the room's scripts into a page and opens it in headless Chromium, which brings a software GPU. */
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';

/** The script and everything it imports, as one piece of text. */
export async function bundle(entry: URL): Promise<string> {
  const made = await build({ configFile: false, logLevel: 'warn', root: fileURLToPath(new URL('../../packages/swarm-school', import.meta.url)), build: { write: false, minify: false, target: 'es2022', lib: { entry: fileURLToPath(entry), formats: ['iife'], name: 'swarm' } } });
  const output = (Array.isArray(made) ? made : [made]).flatMap((m) => ('output' in m ? m.output : [])).find((o) => o.type === 'chunk');
  if (!output || output.type !== 'chunk') throw new Error(`${entry.pathname} built nothing.`);
  return output.code;
}

/** What the server answers with for a path, or nothing. */
export type Serve = (path: string) => { type: string; body: string | Buffer } | null;
/** A software GPU that can also draw on a canvas. Without the Vulkan flags the GPU process dies at the first picture. */
const SOFTWARE_GPU = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'];

/** Opens headless Chromium on a small server of our own. WebGPU is only offered to a page from a safe place, and localhost is one. */
export async function withBrowser<T>(serve: Serve, use: (browser: Browser, address: string) => Promise<T>, gpu = true): Promise<T> {
  const server = createServer((asked, answer) => {
    const found = serve(new URL(asked.url ?? '/', 'http://localhost').pathname);
    answer.statusCode = found ? 200 : 404; if (found) answer.setHeader('content-type', found.type);
    answer.end(found?.body);
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const local = '/opt/pw-browsers/chromium', browser = await chromium.launch({ args: gpu ? SOFTWARE_GPU : ['--disable-features=WebGPU'], ...(existsSync(local) ? { executablePath: local } : { channel: 'chromium' }) });
  try { return await use(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { await browser.close(); server.close(); }
}

/** Runs `use` with a page that holds this HTML. */
export const withPage = <T>(html: string, use: (page: Page) => Promise<T>): Promise<T> => withBrowser(() => ({ type: 'text/html; charset=utf-8', body: html }), async (browser, address) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(`The page failed: ${e.message}`));
  await page.goto(address);
  return use(page);
});
export const pageOf = (script: string): string => `<!doctype html><meta charset="utf-8"><title>Swarm school check</title><script>${script.replaceAll('</script', '<\\/script')}</script>`;
