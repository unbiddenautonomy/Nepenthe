/**
 * Deploys each demo edition from its pinned commit into the site's own Cloudflare account.
 * An overlay may change settings only: overlays/<id>/wrangler.json is merged over the project's file.
 * `--prepare` stops before the deploy, so the result can be run locally with `wrangler dev`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { loadAll } from '../src/lib/load.ts';
import { fetchPinned, run } from './pinned.ts';
import { checkAccount, checkNames, demoName, MADE_BY } from './account.ts';

const prepare = process.argv.includes('--prepare');
const { site, projects } = loadAll();
const demos = projects.filter((p) => p.way === 'demo' && p.status === 'live');
if (!prepare) { await checkAccount(site.workers_dev); await checkNames(['plaiground', ...demos.map((p) => demoName(p.id))]); }
for (const p of demos) {
  const dir = fetchPinned(p.id, p.pin!);
  const file = ['wrangler.jsonc', 'wrangler.json'].map((f) => join(dir, f)).find(existsSync);
  if (!file) throw new Error(`${p.id}: no wrangler file to lay settings over`);
  // YAML reads JSON with trailing commas; whole-line comments are dropped first.
  const config = parse(readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  const overlay = join('overlays', p.id, 'wrangler.json');
  if (existsSync(overlay)) Object.assign(config, JSON.parse(readFileSync(overlay, 'utf8')));
  // A name of its own, so that it can never land on the project's own Worker.
  config.name = demoName(p.id);
  config.vars = { ...config.vars, MADE_BY };
  delete config.account_id;
  delete config.routes;
  delete config.route;
  writeFileSync(file, JSON.stringify(config, null, 2));
  run('npm', ['ci', '--no-audit', '--no-fund'], dir);
  if (prepare) { console.log(`${p.id}: ready in ${dir}`); continue; }
  // The site's own wrangler, run from here, so the project's packages never see the key.
  execFileSync('npx', ['wrangler', 'deploy', '--config', file], { stdio: 'inherit' });
}
