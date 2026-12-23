/** Stops a deploy when the key does not belong to the site's own Cloudflare account. */
import { fileURLToPath } from 'node:url';
import { loadAll } from '../src/lib/load.ts';
export async function checkAccount(expected: string, env = process.env, get: typeof fetch = fetch) {
  if (!expected) throw new Error('Set workers_dev in site.yaml to the new account\'s workers.dev name before a deploy.');
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token } = env;
  if (!id || !token) throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are missing.');
  const r = await get(`https://api.cloudflare.com/client/v4/accounts/${id}/workers/subdomain`, { headers: { authorization: `Bearer ${token}` } });
  const found = ((await r.json()) as { result?: { subdomain?: string } }).result?.subdomain;
  if (found !== expected) throw new Error(`This key opens the account "${found ?? 'unknown'}", and site.yaml names "${expected}". Nothing was deployed.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await checkAccount(loadAll().site.workers_dev);
  console.log('The key belongs to the site\'s account.');
}
