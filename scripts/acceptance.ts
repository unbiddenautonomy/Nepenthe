/**
 * Drives the built site in a real browser. It builds with Rangrez's own Worker running on this machine,
 * so nothing here touches Cloudflare. Needs a Chromium: set CHROME to its path.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';

const SITE = 'http://localhost:4310', GAME = 'http://localhost:4311';
const running: ChildProcess[] = [];
const state = mkdtempSync(join(tmpdir(), 'acceptance-'));
const serve = async (args: string[], url: string) => {
  running.push(spawn('npx', ['wrangler', 'dev', ...args, '--persist-to', join(state, new URL(url).port)], { stdio: 'ignore', detached: true }));
  for (let i = 0; i < 80; i++) { if (await fetch(url).then((r) => r.ok, () => false)) return; await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`${url} did not start`);
};
// A ninth project: one file and one poster, in a folder of their own.
const extra = join(state, 'rooms');
mkdirSync(extra);
copyFileSync('posters/topgun.webp', join(extra, 'ninth.webp'));
copyFileSync('loops/mausam.mp4', join(extra, 'ninth.mp4'));
writeFileSync(join(extra, 'ninth.yaml'), 'id: ninth\ntitle: Ninth Thing\nplain: A test project\nroom: Test\nfloor: office\nsize: s\nstatus: live\nlevel: 0\nway: frame\nentry: https://example.com/\nposter: ninth.webp\nloop: ninth.mp4\nfeatured: 4\ntry: Nothing.\nwhy: To test.\n');
writeFileSync(join(extra, 'old.yaml'), 'id: old\ntitle: Old Thing\nplain: A retired project\nroom: Test\nfloor: office\nsize: s\nstatus: retired\nlevel: 0\nway: frame\nentry: https://example.com/\nposter: ninth.webp\ntry: Nothing.\nwhy: To test.\n');
writeFileSync(join(extra, 'soon.yaml'), 'id: soon\ntitle: Soon Thing\nplain: A planned project\nroom: Test\nfloor: office\nsize: s\nstatus: planned\nlevel: 0\nway: frame\nposter: ninth.webp\ntry: Nothing.\nwhy: To test.\n');

const chrome = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
let browser: Browser | undefined;
const failed: string[] = [];
const check = async (name: string, options: BrowserContextOptions, fn: (p: Page) => Promise<unknown>) => {
  const context = await browser!.newContext({ baseURL: SITE, viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(20_000);
  try { await fn(page); assert.deepEqual(errors, []); console.log(`pass  ${name}`); }
  catch (e) { failed.push(name); console.log(`FAIL  ${name}\n      ${(e as Error).message.split('\n').slice(0, 6).join('\n      ')}`); }
  await context.close();
};
const phone = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true };

try {
  if (!existsSync('.scratch/rangrez/node_modules')) execFileSync('node', ['scripts/deploy-demos.ts', '--prepare'], { stdio: 'inherit' });
  if (!existsSync('public/play/slipstream')) execFileSync('node', ['scripts/copy-static.ts'], { stdio: 'inherit' });
  execFileSync('npm', ['run', '-s', 'rooms'], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('npm', ['run', '-s', 'build'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, COPY_RANGREZ: `${GAME}/`, EXTRA_ROOMS: extra } });
  await Promise.all([
    serve(['--port', '4310', '--inspector-port', '9510', '--var', 'DESK_KEY:acceptance'], `${SITE}/`),
    serve(['--config', '.scratch/rangrez/wrangler.jsonc', '--port', '4311', '--inspector-port', '9511'], `${GAME}/`),
  ]);
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  await Promise.all([
    check('name, trade line and "Start a brief" show on a 360 by 640 screen', phone, async (p) => {
      await p.goto('/');
      for (const l of [p.locator('.top .name'), p.locator('h1'), p.locator('.mast .btn')]) {
        const b = (await l.boundingBox())!;
        assert.ok(b.y >= 0 && b.y + b.height <= 640);
      }
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360);
    }),
    check('no project code and one loop at most before a tap', {}, async (p) => {
      const asked: string[] = [];
      p.on('request', (r) => asked.push(r.url()));
      await p.goto('/');
      await p.waitForTimeout(1500);
      assert.equal(asked.filter((u) => u.startsWith(GAME) || u.includes('/play/')).length, 0);
      assert.ok(new Set(asked.filter((u) => u.endsWith('.mp4'))).size <= 1);
      assert.equal(asked.filter((u) => !u.startsWith(SITE)).length, 0);
    }),
    check('the tuner turns by keyboard, knob and station, and the page takes the colours', {}, async (p) => {
      await p.goto('/');
      const paint = () => p.evaluate(() => document.body.dataset.paint);
      await p.locator('[data-strip]').focus();
      await p.keyboard.press('Home'); await p.waitForTimeout(900);
      assert.equal(await paint(), 'rangrez');
      await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
      assert.equal(await paint(), 'slipstream');
      await p.locator('[data-knob]').click(); await p.waitForTimeout(900);
      assert.equal(await paint(), 'ninth');
      await p.locator('[data-station]').first().click(); await p.waitForTimeout(900);
      assert.equal(await paint(), 'rangrez');
    }),
    check('a ninth file reaches the tuner, the index, search and its own page', {}, async (p) => {
      await p.goto('/work');
      await p.fill('[name=q]', 'ninth');
      assert.deepEqual(await p.locator('[data-item]:visible').allInnerTexts().then((t) => t.length), 1);
      await p.click('[data-item]:visible a');
      await p.waitForURL('**/p/ninth');
      assert.equal(await p.locator('h1').innerText(), 'Ninth Thing');
      await p.goto('/');
      assert.equal(await p.locator('[data-station]').count(), 3);
    }),
    check('building, planned and retired show their state and offer no broken button', {}, async (p) => {
      await p.goto('/p/mixit');
      assert.equal(await p.locator('[data-power]').count(), 0);
      await p.getByText('Still being built').waitFor();
      await p.goto('/p/old');
      await p.getByText('Retired, still open').waitFor();
      assert.equal(await p.locator('[data-power]').count(), 1);
      await p.goto('/work');
      await p.locator('#archive').getByText('Old Thing').waitFor();
      assert.equal(await p.getByRole('link', { name: 'Soon Thing' }).count(), 0);
      assert.equal((await p.request.get('/p/soon')).status(), 404);
    }),
    check('SlipStream plays from the site\'s own address and closes again', {}, async (p) => {
      await p.goto('/p/slipstream');
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe');
      await f.locator('canvas').first().waitFor();
      assert.match((await p.locator('iframe').getAttribute('src'))!, new RegExp(`^${SITE}/play/slipstream/`));
      await f.getByText('km/h').first().waitFor();
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Swarm school opens untaught, learns after Play, tells the site how it goes, does what the site asks, and closes', {}, async (p) => {
      await p.goto('/p/swarm-school');
      await p.evaluate(() => { const told: Record<string, unknown[]> = {}; Object.assign(window, { told }); document.addEventListener('project', (e) => { const m = (e as CustomEvent).detail; (told[m.name ?? m.type] ??= []).push(m.value); }); });
      await p.locator('[data-power]').click();
      const f = p.frameLocator('iframe'), told = () => p.evaluate(() => (window as unknown as { told: Record<string, number[]> }).told);
      const ask = (m: object) => p.evaluate((message) => document.querySelector('iframe')!.contentWindow!.postMessage({ v: 1, ...message }, location.origin), m);
      await f.getByRole('button', { name: 'Play', exact: true }).waitFor();
      assert.equal(await f.locator('#dress').isVisible(), false, 'the site has its own switch for day and night');
      await ask({ type: 'control', name: 'creature', value: 'tent' }); await f.getByText('The tent, untaught.').waitFor();
      await p.waitForTimeout(1500); assert.deepEqual(Object.keys(await told()), ['ready'], 'nothing learns before Play');
      await f.getByRole('button', { name: 'Play', exact: true }).click();
      await p.waitForFunction(() => { const { told: t } = window as unknown as { told: Record<string, number[]> }; return (t.generation?.at(-1) ?? 0) > 3 && t.champion?.length && t.walking?.length; }, undefined, { timeout: 60_000 });
      await ask({ type: 'pause' }); await p.waitForTimeout(1200); const before = (await told()).generation!.length; await p.waitForTimeout(2500); assert.equal((await told()).generation!.length, before, 'it rests while the site asks for it');
      await ask({ type: 'resume' }); await p.waitForFunction((n) => (window as unknown as { told: Record<string, number[]> }).told.generation!.length > n, before, { timeout: 30_000 });
      await p.locator('[data-power]').click();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('Rangrez: a guest joins inside the frame, reloads, and still holds the seat', {}, async (p) => {
      const open = async () => { await p.goto('/p/rangrez'); await p.locator('[data-power]').focus(); await p.keyboard.press('Enter'); return p.frameLocator('iframe'); };
      let f = await open();
      await f.locator('#uname').fill('Asha');
      await f.locator('#guest').click();
      await f.getByRole('button', { name: /create a room/i }).click();
      const code = (await f.locator('.code').first().innerText()).trim();
      assert.match(code, /^[A-Z]{4}$/);
      f = await open();
      await f.getByText(code).first().waitFor();
      assert.equal(await f.locator('#guest').count(), 0);
    }),
    check('on a phone the Stage fills the screen and Close brings the page back', phone, async (p) => {
      await p.goto('/p/rangrez');
      await p.locator('[data-power]').tap();
      const b = (await p.locator('iframe').boundingBox())!;
      assert.ok(b.width === 360 && b.height > 560, JSON.stringify(b));
      await p.getByRole('button', { name: 'Close Rangrez' }).tap();
      assert.equal(await p.locator('iframe').count(), 0);
    }),
    check('a brief from a project page arrives with that project named', {}, async (p) => {
      await p.goto('/p/slipstream');
      await p.getByRole('link', { name: 'Something like this for you?' }).click();
      await p.fill('[name=name]', 'Test <b>One</b>');
      await p.fill('[name=reply]', 'one@example.com');
      await p.waitForTimeout(1600);
      await p.getByRole('button', { name: 'Send the brief' }).click();
      await p.getByText('Sent. I run').waitFor();
      const desk = await p.request.get('/desk', { headers: { authorization: `Basic ${btoa('nachi:acceptance')}` } });
      const html = await desk.text();
      assert.match(html, /something like SlipStream/);
      assert.ok(!html.includes('<b>One</b>'), 'the desk escapes what visitors type');
      assert.equal((await p.request.get('/desk')).status(), 401);
    }),
    check('with scripting off, pages read, link and send a brief', { javaScriptEnabled: false }, async (p) => {
      await p.goto('/');
      for (const id of ['rangrez', 'slipstream', 'mausam']) assert.ok(await p.locator(`a[href="/p/${id}"]`).count());
      await p.goto('/p/rangrez');
      assert.equal(await p.locator('[data-power]').getAttribute('href'), `${GAME}/`);
      await p.locator('label[for=back]').click();
      await p.getByText('Each game is its own small server').waitFor();
      await p.goto('/with-me');
      await p.fill('[name=name]', 'No Script');
      await p.fill('[name=reply]', 'two@example.com');
      await p.getByRole('button', { name: 'Send the brief' }).click();
      await p.waitForURL('**/sent');
    }),
    check('the test page passes every frame message both ways', {}, async (p) => {
      await p.goto('/test/messages');
      await p.waitForFunction(() => document.querySelectorAll('#heard li').length >= 3);
      const types = async (l: string[]) => l.map((t) => JSON.parse(t).type);
      assert.deepEqual(await types(await p.locator('#heard li').allInnerTexts()), ['ready', 'signal', 'score']);
      assert.deepEqual(await types(await p.frameLocator('#child').locator('#heard li').allInnerTexts()), ['hello', 'control', 'pause', 'resume']);
    }),
    check('no page shows the House switch while its flag is off', {}, async (p) => {
      for (const u of ['/', '/work', '/p/rangrez', '/with-me']) { await p.goto(u); assert.equal(await p.locator('a[href^="/house"]').count(), 0); }
    }),
  ]);
} finally {
  await browser?.close();
  for (const c of running) try { process.kill(-c.pid!); } catch { /* already gone */ }
}
console.log(failed.length ? `${failed.length} failed` : 'All acceptance checks pass.');
process.exit(failed.length ? 1 : 0);
