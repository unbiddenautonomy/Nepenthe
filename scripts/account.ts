/**
 * Stops a deploy when the key does not belong to the site's own Cloudflare account. While site.yaml names no account,
 * it says which one the key opens and nothing is deployed. In a workflow it sets the output `deploy`.
 */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAll } from '../src/lib/load.ts';

const API = 'https://api.cloudflare.com/client/v4';
/** Asks Cloudflare what is wrong with the two secrets. It never repeats a value, a name or an address, because this log is public. */
export async function whatIsWrong(id: string, token: string, get: typeof fetch = fetch): Promise<string[]> {
  const found: string[] = [];
  const ok = async (path: string) => { const r = await get(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } }); return ((await r.json().catch(() => ({}))) as { success?: boolean }).success === true; };
  const isId = (s: string) => /^[0-9a-f]{32}$/.test(s);
  if (!isId(id)) found.push(isId(token) ? 'The two secrets are swapped: the token holds an account ID.' : 'CLOUDFLARE_ACCOUNT_ID is not an account ID. It should be 32 characters, digits and the letters a to f.');
  if (/^[0-9a-f]{37}$/.test(token)) found.push('CLOUDFLARE_API_TOKEN holds a Global API Key. It should be an API token.');
  if (/\s/.test(token)) found.push('CLOUDFLARE_API_TOKEN has a space or a line break inside it.');
  if (found.length) return found;
  if (!(await ok('/user/tokens/verify')) && !(await ok(`/accounts/${id}/tokens/verify`))) return ['Cloudflare does not know this token for this account. It was copied incompletely, deleted, or belongs to another account.'];
  const may = await Promise.all((
    [['Account Settings (read)', ''], ['Workers Scripts (edit)', '/workers/scripts'], ['Workers KV Storage (edit)', '/storage/kv/namespaces'], ['D1 (edit)', '/d1/database']] as const
  ).map(async ([name, path]) => ({ name, yes: await ok(`/accounts/${id}${path}`) })));
  if (may.every((m) => !m.yes)) return ['The token works, and opens nothing in this account. The account ID belongs to another account, or the token has none of the permissions.'];
  const missing = may.filter((m) => !m.yes).map((m) => m.name);
  return missing.length ? [`The token works, and it is missing: ${missing.join(', ')}.`] : ['The token works and can read everything it needs. The account may not have a workers.dev name yet: open Workers & Pages once.'];
}
/** The mark on every Worker that this repository puts online. */
export const MADE_BY = 'nepenthe';
export const demoName = (id: string) => `plaiground-${id}`;
/** The dashboard's empty "Hello World" that held the site's name. The owner agreed on 30 December 2026 that the site takes its place, as long as nobody has touched it since. */
const STARTER = { name: 'plaiground', changed: '2026-12-28T12:58:12.935312Z' };
/** The stores that the first deploy makes, by the names wrangler gives them. */
const STORES = [['KV store', 'plaiground-forecast', '/storage/kv/namespaces?per_page=1000'], ['D1 database', 'plaiground-notes', '/d1/database?per_page=1000&name=plaiground-notes']] as const;
/** When a Worker was made and what it holds, so that its owner can recognise it. Its code and the names of its settings stay out of this public log. */
async function history(name: string, bindings: { type?: string }[], ask: (path: string) => Promise<Response>) {
  const result = async <T>(path: string) => ((await (await ask(path)).json().catch(() => ({}))) as { result?: T }).result;
  const all = await result<{ id: string; created_on?: string; modified_on?: string; last_deployed_from?: string; has_assets?: boolean }[]>('/workers/scripts');
  const w = Array.isArray(all) ? all.find((s) => s.id === name) : undefined, domains = await result<unknown[]>(`/workers/domains?service=${name}`);
  const code = await (await ask(`/workers/scripts/${name}/content/v2`)).text();
  return [`Made ${w?.created_on ?? 'on an unknown day'}, last changed ${w?.modified_on ?? 'on an unknown day'} from ${w?.last_deployed_from ?? 'an unknown place'}.`,
    `Files: ${w?.has_assets ? 'yes' : 'no'}. Connected to: ${[...new Set(bindings.map((b) => b.type))].join(', ') || 'nothing'}. Domains of its own: ${Array.isArray(domains) ? domains.length : 'unknown'}.`,
    `Code: ${code.length} characters, ${/hello world/i.test(code) ? 'with' : 'without'} the starter's "Hello World".`].join('\n');
}
/** Stops a deploy that would replace a Worker, or use a store, that somebody else put in the account. */
export async function checkNames(names: string[], env = process.env, get: typeof fetch = fetch) {
  const ask = (path: string) => get(`${API}/accounts/${env.CLOUDFLARE_ACCOUNT_ID?.trim()}${path}`, { headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN?.trim()}` } });
  const taken: string[] = [];
  let online = false;
  for (const name of names) {
    const r = await ask(`/workers/scripts/${name}/settings`);
    if (r.status === 404) continue;
    const { result } = (await r.json()) as { result?: { bindings?: { name: string; type?: string; text?: string }[] } };
    if (!result) throw new Error(`Could not tell whether the account already has a Worker named "${name}" (status ${r.status}). Nothing was deployed.`);
    const ours = !!result.bindings?.some((b) => b.name === 'MADE_BY' && b.text === MADE_BY);
    if (name === 'plaiground') online = ours;
    if (!ours && name === STARTER.name) {
      const all = ((await (await ask('/workers/scripts')).json()) as { result?: { id: string; modified_on?: string }[] }).result;
      if (Array.isArray(all) && all.find((s) => s.id === name)?.modified_on === STARTER.changed) continue;
    }
    if (!ours) taken.push(`a Worker named "${name}"\n${await history(name, result.bindings ?? [], ask)}`);
  }
  // Once the site is online the stores are its own.
  if (!online) for (const [kind, name, path] of STORES) {
    const r = await ask(path), { result } = (await r.json()) as { result?: { title?: string; name?: string }[] };
    if (!Array.isArray(result)) throw new Error(`Could not tell whether the account already has a ${kind} named "${name}" (status ${r.status}). Nothing was deployed.`);
    if (result.some((s) => (s.title ?? s.name) === name)) taken.push(`a ${kind} named "${name}"`);
  }
  if (taken.length) throw new Error(`This repository did not make these, and the account already has them. Nothing was deployed.\n${taken.join('\n')}`);
}
/** The workers.dev name of the account a key opens. */
export async function accountName(env = process.env, get: typeof fetch = fetch) {
  const id = env.CLOUDFLARE_ACCOUNT_ID?.trim(), token = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!id || !token) throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are missing.');
  const r = await get(`${API}/accounts/${id}/workers/subdomain`, { headers: { authorization: `Bearer ${token}` } });
  const body = (await r.json()) as { result?: { subdomain?: string }; errors?: { code?: number; message?: string }[] };
  if (!body.result?.subdomain) throw new Error(`Cloudflare gave no workers.dev name for this account: ${body.errors?.map((e) => `${e.message} (${e.code})`).join(', ') || `status ${r.status}`}.\n${(await whatIsWrong(id, token, get)).join('\n')}`);
  return body.result.subdomain;
}
export async function checkAccount(expected: string, env = process.env, get: typeof fetch = fetch) {
  if (!expected) throw new Error('Set workers_dev in site.yaml to the new account\'s workers.dev name before a deploy.');
  const found = await accountName(env, get);
  if (found !== expected) throw new Error(`This key opens the account "${found}", and site.yaml names "${expected}". Nothing was deployed.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expected = loadAll().site.workers_dev;
  const names = ['plaiground', ...loadAll().projects.filter((p) => p.way === 'demo' && p.status === 'live').map((p) => demoName(p.id))];
  if (expected) await checkAccount(expected);
  console.log(expected ? 'The key belongs to the site\'s account.' : `The key opens the account "${await accountName()}". Set workers_dev in site.yaml to that name to go online. Nothing was deployed.`);
  await checkNames(names);
  console.log(`Free, or already ours: ${[...names, ...STORES.map(([, name]) => name)].join(', ')}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${!!expected}\n`);
}
