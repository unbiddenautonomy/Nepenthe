/** Drives the chart proof in a real browser. Build first. Frame rates are printed and never fail the run, because a shared machine cannot promise them. Usage: node proofs/chart-test.ts [folder for pictures] */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright-core';

const root = join(import.meta.dirname, '../dist'), pictures = process.argv[2], kinds: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  const file = join(root, normalize(q.url!.split('?')[0]!));
  if (!file.startsWith(root) || !existsSync(file)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': kinds[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0);
const path = process.env['CHROMIUM_PATH'], browser = await chromium.launch(path ? { executablePath: path } : {}), page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const wrong: string[] = [];
page.on('pageerror', (e) => wrong.push(e.message));
await page.goto(`http://localhost:${(server.address() as AddressInfo).port}/proofs/chart.html`);
await page.waitForTimeout(500);

type Proof = { proof: { price(): number; bars(): number; corners(): { x: number; y: number }[]; ends(): { time: number; price: number }[]; y(): number; showAll(): void } };
const ask = <T>(f: (p: Proof['proof']) => T): Promise<T> => page.evaluate(`(${f.toString()})(globalThis.proof)`) as Promise<T>;
const want = (name: string, ok: boolean, text: string) => { console.log(`${ok ? 'ok    ' : 'MISSED'} ${name}: ${text}`); if (!ok) wrong.push(name); };
const pick = async (name: string) => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(250); };
const picture = async (name: string) => { if (pictures) await page.screenshot({ path: join(pictures, `${name}.png`) }); };

/** Counts frames while the mouse moves, one move to each frame. */
async function drag(from: [number, number], step: (i: number) => [number, number], moves = 120): Promise<{ fps: number; slow: number }> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.evaluate(() => { const g = globalThis as unknown as { gaps: number[]; counting: boolean }; g.gaps = []; g.counting = true; let last = performance.now(); const next = (t: number) => { g.gaps.push(t - last); last = t; if (g.counting) requestAnimationFrame(next); }; requestAnimationFrame(next); });
  for (let i = 1; i <= moves; i++) await page.mouse.move(...step(i));
  const gaps = await page.evaluate(() => { const g = globalThis as unknown as { gaps: number[]; counting: boolean }; g.counting = false; return g.gaps.slice(3); });
  await page.mouse.up();
  const inOrder = [...gaps].sort((a, b) => a - b);
  return { fps: 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length), slow: inOrder[Math.floor(inOrder.length * 0.95)]! };
}

const box = (await page.locator('#chart').boundingBox())!;
await picture('candles');
// The order drags by its line, far from its tag, and by nothing else.
const before = await ask((p) => p.price()), y = await ask((p) => p.y()), was = await ask((p) => p.corners());
const order = await drag([box.x + 700, box.y + y], (i) => [box.x + 700, box.y + y - 90 * Math.sin(i / 120 * Math.PI / 2)]);
const after = await ask((p) => p.price()), now = await ask((p) => p.corners());
want('An order drags by its line', after > before && Math.abs(Math.round(after * 10) - after * 10) < 1e-6, `${before.toFixed(2)} to ${after.toFixed(2)}, ${order.fps.toFixed(0)} frames a second, slowest in twenty ${order.slow.toFixed(0)} ms`);
want('The chart stands still under it', Math.abs(now[0]!.x - was[0]!.x) < 1, `the drawing moved ${Math.abs(now[0]!.x - was[0]!.x).toFixed(1)} px`);
await page.locator('.tag').focus();
await page.keyboard.press('ArrowUp');
want('An arrow key moves it one tick', Math.abs(await ask((p) => p.price()) - after - 0.1) < 1e-6, `${(await ask((p) => p.price())).toFixed(2)}`);

// A drawn line keeps its moments and prices, and lands on the same place on every interval.
const ends = JSON.stringify(await ask((p) => p.ends()));
for (const name of ['1m', '15m', '1h', '5m']) await pick(name);
const back = await ask((p) => p.corners());
want('A drawn line survives a change of interval', JSON.stringify(await ask((p) => p.ends())) === ends && Math.abs(back[1]!.x - back[0]!.x - (now[1]!.x - now[0]!.x)) < 1, `${(back[1]!.x - back[0]!.x).toFixed(1)} px long before and after`);

await pick('1m');
await ask((p) => p.showAll());
const pan = await drag([box.x + 300, box.y + 120], (i) => [box.x + 300 + i * 5, box.y + 120]);
want('Thirty sessions of minutes pan with five studies', await ask((p) => p.bars()) === 11_250, `11,250 bars at ${pan.fps.toFixed(0)} frames a second, slowest in twenty ${pan.slow.toFixed(0)} ms`);
await pick('Footprint');
await picture('footprint');
await pick('Renko');
await picture('renko');
want('Nothing went wrong', wrong.length === 0, wrong.join('; ') || 'no errors');
await browser.close();
server.close();
if (wrong.length) process.exit(1);
