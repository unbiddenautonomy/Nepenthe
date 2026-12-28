/** Visits the site at its real address after a deploy: every file that was built, every listed page, every app that runs, the note form and the desk. */
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { listed } from '../src/lib/listing.ts';
import { loadAll } from '../src/lib/load.ts';

const data = loadAll(), { address, words, projects } = data;
if (!address) throw new Error('The site has no address yet.');
const problems: string[] = [];
/** A new address can take a few minutes to answer everywhere. */
async function visit(path: string, options: RequestInit = {}, want = 200, tries = 1) {
  const url = new URL(path, `${address}/`).href;
  for (let i = 1; ; i++) {
    const r = await fetch(url, { redirect: 'manual', ...options }).catch((e: Error) => new Response(e.message, { status: 599 }));
    if (r.status === want) return r;
    if (i >= tries) { problems.push(`${url} answered ${r.status}, not ${want}`); return null; }
    await new Promise((done) => setTimeout(done, 10_000));
  }
}
if (await visit('/', {}, 200, 30)) {
  await Promise.all([
    ...listed(data).map(async (path) => { const html = await (await visit(path, {}, 200, 3))?.text(); if (html && !html.includes(`<link rel="canonical" href="${address}${path}"`)) problems.push(`${path} does not name itself`); }),
    ...['/robots.txt', '/sitemap.xml', '/media/cards/home.jpg'].map((path) => visit(path)),
    visit('/not-a-page', {}, 404),
    visit('/with-me', {}, words.settings.pages.with_me ? 200 : 404),
    ...projects.filter((p) => p.status === 'live').map(async (p) => {
      if (!p.src) { problems.push(`${p.id} is live and has no address`); return; }
      const r = await visit(p.src, {}, 200, 12), rule = r?.headers.get('content-security-policy')?.match(/frame-ancestors[^;]*/)?.[0];
      if (new URL(p.src, address).origin !== address && (r?.headers.get('x-frame-options') || rule)) problems.push(`${p.id} refuses to open inside the site`);
    }),
    // The hidden field is filled in, so this note is answered and not stored.
    visit('/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x', email: 'x', message: 'x', website: 'x' }) }),
    visit('/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, 400),
    // Asks the database a question that keeps nothing, and answers for a day long closed.
    visit('/api/forecast/crowd?day=2026-01-01', {}, 200, 6),
    // With the password the desk reads the stored notes.
    process.env.DESK_KEY ? visit('/desk', { headers: { authorization: `Basic ${btoa(`desk:${process.env.DESK_KEY}`)}` } }, 200, 6) : visit('/desk', {}, 404),
  ]);
}
// Everything a page or an app may ask for later has to be there too: models, recordings, boards, fonts.
const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/^[._]/.test(f.name)).map((f) => relative('dist', join(f.parentPath, f.name)));
const queue = files.map((f) => `/${f.split('/').map(encodeURIComponent).join('/')}`.replace(/(?:(?<=\/)index)?\.html$/, ''));
await Promise.all(Array.from({ length: 8 }, async () => { for (let path = queue.pop(); path; path = queue.pop()) await visit(path, { method: 'HEAD' }, 200, 3); }));
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`${address} is online. ${listed(data).length} pages, ${projects.filter((p) => p.status === 'live').length} apps and all ${files.length} files answer.`);
