/**
 * Opens the site in a real browser at its real address after a deploy: every page on a laptop and a phone, and every
 * app that runs. Stops on a script error, a file that does not arrive, or an app that shows nothing. CHROME sets the browser.
 */
import { existsSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { listed } from '../src/lib/listing.ts';
import { loadAll } from '../src/lib/load.ts';

const data = loadAll(), problems: string[] = [];
const chrome = [process.env.CHROME, '/opt/pw-browsers/chromium', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
const browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const sizes = { laptop: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } };

async function visit(what: string, size: keyof typeof sizes, path: string, see?: (p: Page) => Promise<unknown>) {
  const context = await browser.newContext({ baseURL: data.address, ...sizes[size] }), page = await context.newPage(), wrong = new Set<string>();
  page.setDefaultTimeout(25_000);
  page.on('pageerror', (e) => wrong.add(e.message));
  page.on('response', (r) => {
    if (r.status() < 400) return;
    // An app may ask for something that need not be there, such as today's forecast before the first one is stored. It is written down and not counted.
    if (r.status() < 500 && r.request().resourceType() === 'fetch' && r.frame() !== page.mainFrame()) console.log(`note  ${what} asked for ${r.url()}, which answered ${r.status()}`);
    else wrong.add(`${r.url()} answered ${r.status()}`);
  });
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') wrong.add(`${r.url()} did not arrive`); });
  try {
    await page.goto(path);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) wrong.add(`the page is ${wide} px wider than the screen`);
    await see?.(page);
  } catch (e) { wrong.add((e as Error).message.split('\n')[0]!); }
  for (const w of wrong) problems.push(`${what} on a ${size}: ${w}`);
  console.log(`${wrong.size ? 'FAIL' : 'pass'}  ${what} on a ${size}`);
  await context.close();
}
const open = async (p: Page) => { await p.locator('[data-power]').click(); return p.frameLocator('iframe'); };

const jobs = (['laptop', 'phone'] as const).flatMap((size) => [
  // The glass on Home writes a word by itself, and the network has to read it back.
  () => visit('The glass that reads handwriting', size, '/', async (page) => {
    await page.locator('[data-gadget=ink]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.ans')?.textContent === 'hello', undefined, { timeout: 40_000 });
  }),
  ...listed(data).map((path) => () => visit(path, size, path)),
  ...data.projects.filter((p) => p.status === 'live').map((p) => () => visit(`${p.title}, running,`, size, `/p/${p.id}`, async (page) => {
    const app = await open(page);
    await app.locator('canvas:visible, button:visible, a:visible').first().waitFor();
    await page.waitForTimeout(4000);
    // The game keeps a guest's seat in a cookie, which some addresses would lose inside the site's window.
    if (p.id === 'rangrez' && size === 'laptop') {
      await app.locator('#uname').fill('Visitor');
      await app.locator('#guest').click();
      await app.getByRole('button', { name: /create a room/i }).waitFor();
      await page.reload();
      await (await open(page)).getByRole('button', { name: /create a room/i }).waitFor();
    }
  })),
]);
await Promise.all(Array.from({ length: 3 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); }));
await browser.close();
if (problems.length) { console.error(`\n${problems.join('\n')}`); process.exit(1); }
