/**
 * Stops a deploy when the key does not belong to the site's own Cloudflare account. While site.yaml names no account,
 * it says which one the key opens and nothing is deployed. In a workflow it sets the output `deploy`.
 */
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadAll } from '../src/lib/load.ts';

/** The workers.dev name of the account a key opens. */
export async function accountName(env = process.env, get: typeof fetch = fetch) {
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: token } = env;
  if (!id || !token) throw new Error('CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are missing.');
  const r = await get(`https://api.cloudflare.com/client/v4/accounts/${id.trim()}/workers/subdomain`, { headers: { authorization: `Bearer ${token.trim()}` } });
  const body = (await r.json()) as { result?: { subdomain?: string }; errors?: { code?: number; message?: string }[] };
  if (!body.result?.subdomain) throw new Error(`Cloudflare gave no workers.dev name for this account: ${body.errors?.map((e) => `${e.message} (${e.code})`).join(', ') || `status ${r.status}`}. Either the key or the account ID is wrong, or the account has not opened Workers & Pages yet.`);
  return body.result.subdomain;
}
export async function checkAccount(expected: string, env = process.env, get: typeof fetch = fetch) {
  if (!expected) throw new Error('Set workers_dev in site.yaml to the new account\'s workers.dev name before a deploy.');
  const found = await accountName(env, get);
  if (found !== expected) throw new Error(`This key opens the account "${found}", and site.yaml names "${expected}". Nothing was deployed.`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const expected = loadAll().site.workers_dev;
  if (expected) await checkAccount(expected);
  console.log(expected ? 'The key belongs to the site\'s account.' : `The key opens the account "${await accountName()}". Set workers_dev in site.yaml to that name to go online. Nothing was deployed.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `deploy=${!!expected}\n`);
}
