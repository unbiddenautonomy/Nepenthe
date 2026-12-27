/** The site's only server code: stores a note, shows the stored ones at /desk, hands out the forecast's files and keeps bets on it. Pages are static files. */
import { bets } from './crowd.ts';
import { forecast } from './forecast.ts';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  CONTACT_LIMIT?: RateLimit;
  BET_LIMIT?: RateLimit;
  /** The graded forecast's files. While it is missing, that page uses the copy built into the site. */
  FORECAST?: KVNamespace;
  /** Password for /desk. While it is missing, /desk does not exist. */
  DESK_KEY?: string;
}
const LIMITS = { name: 120, reply: 200, sentence: 600, note: 4000, project: 60 } as const;
type Note = Record<keyof typeof LIMITS, string>;
const SAYS: Note = { name: 'name', reply: 'email address', sentence: 'subject', note: 'message', project: 'project' };

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

/** Turns a submitted form into a note, or says what is missing. A filled trap returns "spam". */
export function readNote(f: Record<string, unknown>): Note | string {
  if (f.website) return 'spam';
  // The page's script reports how long the form was open. Without scripts there is nothing to report.
  if (f.open_ms !== undefined && f.open_ms !== '' && Number(f.open_ms) < 1500) return 'spam';
  const text = (k: string) => (typeof f[k] === 'string' ? (f[k] as string).trim() : '');
  // `subject` and `message` come from the site's form. `sentence`, `reply` and `note` are the names the stored table uses.
  const note: Note = { name: text('name'), reply: text('email') || text('reply'), sentence: text('subject') || text('sentence'), note: text('message') || text('note'), project: text('like') };
  if (!note.name) return 'Please add your name.';
  if (!note.reply) return 'Please add an email address, so an answer can reach you.';
  if (!note.note && !note.sentence) return 'Please write a few words about what you need.';
  for (const k of Object.keys(LIMITS) as (keyof Note)[]) if (note[k].length > LIMITS[k]) return `The ${SAYS[k]} is too long.`;
  return note;
}

async function contact(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Send a form here.' }, 405);
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return json({ error: 'This form belongs to another site.' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 20_000) return json({ error: 'That is too long.' }, 413);
  const plain = !request.headers.get('content-type')?.includes('json');
  let fields: Record<string, unknown>;
  try {
    fields = plain ? Object.fromEntries(await request.formData()) : await request.json();
  } catch {
    return json({ error: 'That form could not be read.' }, 400);
  }
  const done = () => (plain ? Response.redirect(`${url.origin}/sent`, 303) : json({ ok: true }));
  const fail = (error: string, status: number) =>
    plain ? new Response(`${error} Go back and try again.`, { status, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } }) : json({ error }, status);
  const note = readNote(fields ?? {});
  if (note === 'spam') return done();
  if (typeof note === 'string') return fail(note, 400);
  const who = request.headers.get('cf-connecting-ip') ?? 'local';
  if (env.CONTACT_LIMIT && !(await env.CONTACT_LIMIT.limit({ key: who })).success) return fail('Too many notes in a row. Wait a minute.', 429);
  await table(env);
  await env.DB.prepare('INSERT INTO notes (sent_at, name, reply, sentence, note, project) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), note.name, note.reply, note.sentence, note.note, note.project).run();
  return done();
}
const table = (env: Env) =>
  env.DB.prepare('CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, sent_at TEXT NOT NULL, name TEXT NOT NULL, reply TEXT NOT NULL, sentence TEXT NOT NULL, note TEXT NOT NULL, project TEXT NOT NULL)').run();

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function same(a: string, b: string) {
  const h = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [x, y] = (await Promise.all([h(a), h(b)])).map((v) => new Uint8Array(v)) as [Uint8Array, Uint8Array];
  return x.reduce((n, v, i) => n | (v ^ y[i]!), 0) === 0;
}
async function desk(request: Request, env: Env): Promise<Response> {
  if (!env.DESK_KEY) return new Response('Not found', { status: 404, headers });
  let given = '';
  try { given = atob(request.headers.get('authorization')?.replace(/^Basic /, '') ?? '').split(':').slice(1).join(':'); } catch { /* not a password */ }
  if (!(await same(given, env.DESK_KEY))) {
    const who = request.headers.get('cf-connecting-ip') ?? 'local';
    if (given && env.CONTACT_LIMIT && !(await env.CONTACT_LIMIT.limit({ key: `desk ${who}` })).success) return new Response('Wait a minute.', { status: 429, headers });
    return new Response('The desk is locked.', { status: 401, headers: { ...headers, 'www-authenticate': 'Basic realm="Desk", charset="UTF-8"' } });
  }
  await table(env);
  const { results } = await env.DB.prepare('SELECT * FROM notes ORDER BY id DESC LIMIT 200').all();
  const body = results.map((n) => `<article><h2>${esc(n.name)}</h2><p><b>${esc(n.sentence || 'No subject')}</b>${n.project ? ` (from ${esc(n.project)})` : ''}</p>${n.note ? `<p>${esc(n.note)}</p>` : ''}<p>Reply to: <b>${esc(n.reply)}</b><br><small>${esc(n.sent_at)}</small></p></article>`).join('<hr>') || '<p>No notes yet.</p>';
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Desk</title><style>body{font:17px/1.5 sans-serif;max-width:65ch;margin:24px auto;padding:0 16px;overflow-wrap:anywhere}</style><h1>Notes</h1>${body}</html>`, {
    headers: { ...headers, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/contact') return contact(request, env);
    if (pathname === '/desk') return desk(request, env);
    if (pathname.startsWith('/api/forecast/file/')) return forecast(request, env.FORECAST);
    if (pathname === '/api/forecast/bet' || pathname === '/api/forecast/crowd') return bets(request, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};
