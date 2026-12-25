import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const root = join(import.meta.dirname, '../dist'), kinds: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
/** Serves the built pages to a browser on this machine. */
export function serve(): { url: string; close: () => void } {
  const server = createServer((q, r) => {
    const file = join(root, normalize(q.url!.split('?')[0]!));
    if (!file.startsWith(root) || !existsSync(file)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': kinds[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  }).listen(0);
  return { url: `http://localhost:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}
